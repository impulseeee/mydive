import { endpoint } from '../../server/urls.mjs'
import { check, UserError } from '../../server/errors.mjs'

// A static deployment has no relay. Restrict calls to the selected HTTPS
// origin, with no redirects, ambient cookies or page referrers.
export function clientFor(raw, { token = '' } = {}) {
  const origin = endpoint(raw, false).origin
  return async (input, init = {}) => {
    const url = endpoint(typeof input === 'string' || input instanceof URL ? input : input.url, false, true)
    check(url.origin === origin, '服务尝试跳转到其他站点，已中止请求。')
    const headers = new Headers(init.headers)
    if (token) headers.set('Authorization', 'Bearer ' + token)
    if (origin === 'https://api.anthropic.com' && headers.has('x-api-key'))
      headers.set('anthropic-dangerous-direct-browser-access', 'true')
    try {
      return await fetch(input, {
        ...init,
        headers,
        mode: 'cors',
        cache: 'no-store',
        redirect: 'error',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      })
    } catch (e) {
      if (init.signal?.aborted) throw init.signal.reason
      throw new UserError(
        '浏览器无法连接 ' + url.host + '。请核对网络和服务的跨域许可（CORS），或改用桌面版。',
        502,
      )
    }
  }
}
