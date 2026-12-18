import { clientFor } from './network.mjs'
import { check, providerError } from './errors.mjs'
export function speechConfig(state, recognize) {
  const deepseek = state.profiles.find((p) => p.kind === 'deepseek' && p.key)
  const openai = state.profiles.find(
    (p) => p.kind === 'openai' && p.key && p.base === 'https://api.openai.com/v1',
  )
  const voice = state.voice
  const kind =
    voice.kind === 'auto'
      ? recognize
        ? 'device'
        : deepseek
          ? 'deepseek'
          : openai
            ? 'openai'
            : 'browser'
      : voice.kind
  const key = voice.key || (kind === 'openai' ? openai : kind === 'deepseek' ? deepseek : null)?.key
  const ready = kind === 'device' ? !!recognize : kind === 'browser' || kind === 'custom' || !!key
  return { kind, key, ready }
}
export async function providerTranscript({ state, local = false, signal, wav }) {
  const { kind, key, ready } = speechConfig(state)
  check(ready && kind !== 'device', '请先在语音设置中配置识别服务。')
  let text
  check(kind !== 'browser', '当前使用浏览器语音识别。')
  const voice = state.voice
  const base =
    kind === 'deepseek'
      ? 'https://api.deepseek.com'
      : kind === 'openai'
        ? 'https://api.openai.com/v1'
        : voice.base
  const form = new FormData()
  form.set('file', new Blob([wav], { type: 'audio/wav' }), 'speech.wav')
  if (kind !== 'deepseek') {
    form.set('model', voice.model || 'whisper-1')
    if (voice.language && voice.language !== 'auto') form.set('language', voice.language)
  }
  const request = clientFor(base, { local, token: key })
  const res = await request(base + (kind === 'deepseek' ? '/v1/tools/asr' : '/audio/transcriptions'), {
    method: 'POST',
    body: form,
    signal: AbortSignal.any([signal, AbortSignal.timeout(90_000)]),
  })
  if (!res.ok) await providerError(res, [key])
  text = (await res.json()).text
  check(text?.trim(), '没有识别到语音，请靠近麦克风再试。')
  return text.trim().slice(0, 16_000)
}
