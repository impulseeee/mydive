import { createParser } from 'eventsource-parser'
import { check, UserError, providerError, safeText } from './errors.mjs'
import { clientFor } from './network.mjs'
import { uid } from './profiles.mjs'

export function headersFor(model) {
  return {
    'Content-Type': 'application/json',
    ...(model.kind === 'anthropic'
      ? { 'x-api-key': model.key || '', 'anthropic-version': '2023-06-01' }
      : model.key
        ? { Authorization: 'Bearer ' + model.key }
        : {}),
  }
}
function anthropicBody({ model, messages, stream, max_tokens, tools }) {
  const result = { model, stream, max_tokens, messages: [] }
  if (tools?.length)
    result.tools = tools.map(({ function: f }) => ({
      name: f.name,
      description: f.description,
      input_schema: f.parameters,
    }))
  for (const msg of messages) {
    if (msg.role === 'system') {
      result.system = msg.content
      continue
    }
    let role = msg.role
    let parts = []
    if (role === 'tool') {
      role = 'user'
      parts.push({ type: 'tool_result', tool_use_id: msg.tool_call_id, content: msg.content })
    } else {
      if (typeof msg.content === 'string' && msg.content) parts.push({ type: 'text', text: msg.content })
      else if (Array.isArray(msg.content)) {
        parts = msg.content.map((block) => {
          if (block.type === 'text') return block
          const [prefix, data] = block.image_url.url.split(',')
          return { type: 'image', source: { type: 'base64', media_type: prefix.slice(5, -7), data } }
        })
      }
      for (const call of msg.tool_calls || []) {
        let input
        try {
          input = JSON.parse(call.function.arguments)
        } catch {
          input = {}
        }
        parts.push({ type: 'tool_use', id: call.id, name: call.function.name, input })
      }
    }
    if (!parts.length) continue
    if (result.messages.at(-1)?.role === role) result.messages.at(-1).content.push(...parts)
    else result.messages.push({ role, content: parts })
  }
  return result
}
function ready(profile) {
  check(profile, '找不到所选模型，请重新选择。', 404)
  check(profile.key || !profile.requiresKey, '请先为 ' + profile.name + ' 添加 API Key。', 400, 'no_key')
}
export async function getModelList(profile, local, signal) {
  ready(profile)
  const get = clientFor(profile.base, { local, internal: profile.internal })
  const response = await get(profile.base + '/models', {
    headers: headersFor(profile),
    signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
  })
  if (!response.ok) await providerError(response, [profile.key])
  const list = (await response.json()).data
  check(Array.isArray(list), '该地址未返回模型列表，请手动填写模型 ID。')
  return list
    .map((m) => m?.id)
    .filter((x) => typeof x === 'string')
    .slice(0, 1000)
    .sort()
}
export async function complete({
  profile,
  messages,
  tools = [],
  signal,
  emit = () => {},
  local,
  probe = false,
}) {
  ready(profile)
  const anthropic = profile.kind === 'anthropic'
  const request = clientFor(profile.base, { local, internal: profile.internal })
  const standard = {
    model: profile.model,
    messages,
    stream: !probe,
    max_tokens: probe ? 32 : profile.internal ? 1000 : 4096,
  }
  if (tools.length && profile.tools) standard.tools = tools
  if (profile.kind === 'deepseek')
    standard.thinking = { type: profile.thinking && !probe ? 'enabled' : 'disabled' }
  if (profile.kind === 'openai' && /^(o\d|gpt-5)/i.test(profile.model)) {
    standard.max_completion_tokens = standard.max_tokens
    delete standard.max_tokens
  }
  if (profile.internal) standard.temperature = 0.28
  const data = anthropic ? anthropicBody(standard) : standard
  const url = profile.base + (anthropic ? '/messages' : '/chat/completions')
  const response = await request(url, {
    method: 'POST',
    headers: headersFor(profile),
    body: JSON.stringify(data),
    signal: AbortSignal.any([signal, AbortSignal.timeout(probe ? 35_000 : 180_000)]),
  })
  if (!response.ok) await providerError(response, [profile.key])
  const partial = new Map()
  let text = '',
    reasoning = '',
    thinking = false,
    stopped = false,
    ended = false
  const delta = (part) => {
    if (!part || typeof part !== 'string') return
    check(text.length + part.length < 300_000, '模型回复过长，请缩小请求范围。')
    text += part
    emit({ type: 'text', text: part })
  }
  const tool = (index, id, name, args, extra = {}) => {
    if (!partial.has(index))
      partial.set(index, { id: '', type: 'function', function: { name: '', arguments: '' }, ...extra })
    const message = partial.get(index)
    if (id) message.id = id
    if (name) message.function.name += name
    if (args) message.function.arguments += args
    check(partial.size <= 20 && message.function.arguments.length <= 64_000, '模型返回的工具请求超出限制。')
  }
  const read = (payload) => {
    if (payload.error)
      throw new UserError('模型返回错误。' + safeText(payload.error.message, [profile.key]), 502)
    if (anthropic) {
      if (payload.type === 'content_block_delta') {
        const d = payload.delta
        if (d.type === 'text_delta') delta(d.text)
        if (d.type === 'input_json_delta') tool(payload.index, '', '', d.partial_json)
      } else if (payload.type === 'content_block_start' && payload.content_block.type === 'tool_use') {
        const block = payload.content_block
        tool(payload.index, block.id, block.name, '')
      } else if (payload.type === 'message_stop') ended = true
      else if (payload.type === 'message_delta' && payload.delta?.stop_reason === 'max_tokens')
        stopped = true
      else if (payload.type === 'message') {
        for (const [idx, block] of payload.content.entries()) {
          if (block.type === 'text') delta(block.text)
          if (block.type === 'tool_use') tool(idx, block.id, block.name, JSON.stringify(block.input))
        }
        ended = true
      }
    } else {
      const choice = payload.choices?.[0]
      if (!choice) return
      if (choice.finish_reason != null || choice.message) ended = true
      if (choice.finish_reason === 'length') stopped = true
      const d = choice.delta || choice.message
      if (!d) return
      if (d.reasoning_content) {
        if (!thinking) {
          thinking = true
          emit({ type: 'status', text: '正在思考…' })
        }
        // Some reasoning models require this opaque field back in the same tool round.
        reasoning += d.reasoning_content
      }
      if (Array.isArray(d.content)) d.content.forEach((b) => delta(b.text))
      else delta(d.content)
      for (const [idx, call] of (d.tool_calls || []).entries()) {
        tool(
          call.index ?? idx,
          call.id,
          call.function?.name,
          call.function?.arguments,
          call.extra_content ? { extra_content: call.extra_content } : {},
        )
      }
    }
  }
  if ((response.headers.get('content-type') || '').includes('text/event-stream')) {
    const parser = createParser({
      maxBufferSize: 2_000_000,
      onEvent(evt) {
        if (evt.data.trim() === '[DONE]') {
          ended = true
          return
        }
        if (evt.data.trim()) read(JSON.parse(evt.data))
      },
    })
    const decoder = new TextDecoder()
    for await (const chunk of response.body) parser.feed(decoder.decode(chunk, { stream: true }))
    parser.feed(decoder.decode() + '\n\n')
    check(ended, '模型连接提前关闭，回复可能不完整，请重试。', 502)
  } else {
    let payload
    try {
      payload = await response.json()
    } catch {
      throw new UserError('地址没有返回模型数据，请确认 API 地址和协议。', 502)
    }
    read(payload)
  }
  const calls = Array.from(partial.values())
  for (const call of calls) {
    call.id ||= 'call_' + uid()
    call.function.arguments ||= '{}'
  }
  check(text || calls.length || (probe && ended), '模型没有返回内容，请重试或检查模型 ID。', 502)
  if (stopped && calls.length) throw new UserError('工具参数不完整，已停止执行，请缩短任务。')
  if (stopped && !probe) emit({ type: 'notice', text: '本次回复达到长度上限，可以发送「继续」。' })
  return {
    role: 'assistant',
    content: text || null,
    ...(calls.length ? { tool_calls: calls } : {}),
    ...(reasoning && calls.length ? { reasoning_content: reasoning } : {}),
  }
}
