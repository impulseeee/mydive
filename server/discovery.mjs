import { createHash } from 'node:crypto'
import { openMcp } from './mcp.mjs'
import { check } from './errors.mjs'

// One desktop instance only. Reuse descriptions for one minute, never a
// process, request, secret, result or approval. Calls still use a fresh session.
export function toolDirectory(open = openMcp, clock = Date.now) {
  const entries = new Map()
  const keyOf = ({ id, enabled, ...settings }) =>
    createHash('sha256').update(JSON.stringify(settings)).digest('hex')
  function remember(config, tools) {
    if (config.transport === 'builtin') return
    const key = keyOf(config)
    entries.delete(key)
    if (JSON.stringify(tools).length > 512000) return
    if (entries.size >= 24) entries.delete(entries.keys().next().value)
    entries.set(key, { expires: clock() + 60_000, tools: structuredClone(tools) })
  }
  async function discover(config, options) {
    options.signal.throwIfAborted()
    if (config.transport === 'builtin') return open(config, options)
    const key = keyOf(config)
    const cached = entries.get(key)
    if (!cached || cached.expires <= clock()) {
      entries.delete(key)
      const session = await open(config, options)
      remember(config, session.tools)
      return session
    }
    let session
    return {
      tools: structuredClone(cached.tools),
      async call(name, args) {
        options.signal.throwIfAborted()
        if (!session) {
          session = await open(config, options)
          remember(config, session.tools)
        }
        // Never run an operation if the name, schema or description has
        // changed since the model selected it.
        const prior = cached.tools.find((tool) => tool.name === name)
        const live = session.tools.find((tool) => tool.name === name)
        check(
          prior && live && JSON.stringify(prior) === JSON.stringify(live),
          '工具定义发生变化，已停止本次操作。请重新发出指令。',
        )
        options.signal.throwIfAborted()
        return session.call(name, args)
      },
      async close() {
        await session?.close()
      },
    }
  }
  return { remember, discover, clear: () => entries.clear() }
}
