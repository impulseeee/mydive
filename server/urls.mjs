import ipaddr from 'ipaddr.js'
import { check, UserError } from './errors.mjs'

export function classify(ip) {
  const address = ipaddr.process(ip.replace(/^\[|\]$/g, ''))
  const range = address.range()
  return range === 'unicast'
    ? 'public'
    : range === 'loopback'
      ? 'loopback'
      : range === 'private' || range === 'uniqueLocal'
        ? 'private'
        : 'blocked'
}
export function endpoint(raw, local = false, allowQuery = false) {
  let url
  try {
    url = new URL(raw)
  } catch {
    throw new UserError('请输入完整的服务地址，例如 https://api.deepseek.com。')
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, '')
  const addr = host.replace(/^\[|\]$/g, '')
  const group = ipaddr.isValid(addr)
    ? classify(addr)
    : host === 'localhost' || host.endsWith('.localhost')
      ? 'loopback'
      : 'domain'
  check(
    ['http:', 'https:'].includes(url.protocol) &&
      !url.username &&
      !url.password &&
      !url.hash &&
      (allowQuery || !url.search),
    '地址须使用 HTTP 或 HTTPS，不能包含账号、密码、查询参数或片段。',
  )
  check(group !== 'blocked', '不支持此网络地址。')
  check(
    local || !['loopback', 'private'].includes(group),
    '云端无法访问本机或内网，请改用桌面版连接本地服务。',
  )
  check(
    url.protocol === 'https:' || (local && ['loopback', 'private'].includes(group)),
    '请使用 HTTPS。只有在本地运行时才能连接局域网或本机的 HTTP 服务。',
  )
  return url
}
export function baseURL(raw, local) {
  const url = endpoint(raw, local)
  return url.href
    .replace(/\/+$/, '')
    .replace(/\/(chat\/completions|messages|audio\/transcriptions|models)$/, '')
}
