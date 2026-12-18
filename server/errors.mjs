import { ZodError } from 'zod'
export class UserError extends Error {
  constructor(message, status = 400, code = 'request') {
    super(message)
    this.status = status
    this.code = code
  }
}
export const check = (value, message, status = 400, code) => {
  if (!value) throw new UserError(message, status, code)
}
export function safeText(input, secrets = []) {
  let text = String(input || '')
  for (const key of secrets) if (key) text = text.replaceAll(key, '[已隐藏]')
  return text
    .replace(/(bearer\s+|sk-|[?&](?:access_token|token|key|api_key)=)[^\s"&]+/gi, '$1***')
    .slice(0, 500)
}
export function problem(err) {
  if (err instanceof UserError) return err
  if (err instanceof ZodError)
    return new UserError(
      '请检查输入内容，字段「' + (err.issues[0]?.path.join('.') || '数据') + '」格式不正确。',
    )
  if (err?.type === 'entity.too.large') return new UserError('文件或消息太大，请缩小后重试。', 413)
  if (err?.type === 'entity.parse.failed') return new UserError('请求的 JSON 格式不正确。')
  if (err?.name === 'AbortError') return new UserError('已停止。', 499)
  if (err?.name === 'TimeoutError' || err?.cause?.code === 'UND_ERR_CONNECT_TIMEOUT')
    return new UserError('连接超时，请检查服务地址或网络后重试。', 504)
  if (
    err?.cause?.code === 'ENOTFOUND' ||
    err?.cause?.code === 'ECONNREFUSED' ||
    err?.message === 'fetch failed'
  )
    return new UserError('无法连接服务，请确认地址和网络可用，且本地服务已启动。', 502)
  return new UserError('请求未完成，请检查配置或重新连接后再试。', 500)
}
export async function providerError(response, secrets = []) {
  let reason = ''
  try {
    const payload = await response.json()
    reason = payload.error?.message || payload.message || payload.detail
  } catch {}
  const reasons = {
    400: '请求参数有误，请检查模型 ID、图片和工具支持。',
    401: '密钥无效或缺失，请检查 API Key。',
    402: '账户余额不足，请检查模型服务账户。',
    403: '服务拒绝访问，请检查密钥权限。',
    404: '未找到接口或模型，请检查 API 地址与模型 ID。',
    413: '请求过大，请缩短对话或缩小图片。',
    429: '服务请求过于频繁或额度不足，请稍后再试。',
    503: '服务暂时不可用，请稍后重试。',
  }
  const summary = reasons[response.status] || '服务返回了错误。'
  const detail = reason && ![401, 403].includes(response.status) ? ' ' + safeText(reason, secrets) : ''
  throw new UserError('HTTP ' + response.status + ' · ' + summary + detail, 502, 'provider')
}
