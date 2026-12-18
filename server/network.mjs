import { lookup } from 'node:dns'
import { promisify } from 'node:util'
import { Agent, EnvHttpProxyAgent } from 'undici'
import { check } from './errors.mjs'
import { endpoint, classify } from './urls.mjs'
export { endpoint, baseURL } from './urls.mjs'

const resolveAll = promisify(lookup)
function allowed(address, local) {
  const c = classify(address)
  return c === 'public' || (local && ['loopback', 'private'].includes(c))
}
function dispatcher(local) {
  return new Agent({
    connect: {
      timeout: 18_000,
      lookup(name, opts, cb) {
        lookup(name, { ...opts, all: true }, (error, records) => {
          if (error) return cb(error)
          if (!records.length || records.some((r) => !allowed(r.address, local)))
            return cb(new Error('网络地址不可用'))
          if (opts.all) return cb(null, records)
          cb(null, records[0].address, records[0].family)
        })
      },
    },
  })
}
const direct = dispatcher(false)
const privateNetwork = dispatcher(true)
const proxied = process.env.HTTPS_PROXY || process.env.https_proxy ? new EnvHttpProxyAgent() : null

// Resolve and pin with the dispatcher on direct connections. A configured HTTPS
// proxy resolves again and must enforce its own egress policy as well.
export function clientFor(raw, { local = false, token = '', internal = false } = {}) {
  const base = endpoint(raw, local || internal)
  return async function request(input, init = {}) {
    const href = typeof input === 'string' || input instanceof URL ? input : input.url
    const dest = endpoint(href, local || internal, true)
    check(dest.origin === base.origin, '服务尝试跳转到其他站点，已中止请求。')
    let agent = local || internal ? privateNetwork : direct
    if (proxied && !internal && dest.protocol === 'https:') {
      const records = await resolveAll(dest.hostname.replace(/^\[|\]$/g, ''), { all: true })
      check(records.length && records.every((r) => allowed(r.address, local)), '无法连接此网络地址。')
      if (records.every((r) => classify(r.address) === 'public')) agent = proxied
    }
    const headers = new Headers(init.headers)
    if (token) headers.set('Authorization', 'Bearer ' + token)
    return fetch(input, { ...init, headers, dispatcher: agent, redirect: 'error' })
  }
}
