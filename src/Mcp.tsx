import { useEffect, useState } from 'react'
import {
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  FlaskConical,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Trash2,
  Wrench,
} from 'lucide-react'
import type { ControlProps, Server, Tool, Transport } from './types'
import { api, errorText } from './api'
import {
  Confirm,
  Dialog,
  Field,
  IconButton,
  McpIcon,
  Notice,
  PageTitle,
  Password,
  Select,
  Spinner,
  Toggle,
} from './ui'

type Editing = Partial<Server> & { name: string; transport: Transport }
type ToolResponse = { tools: Tool[] }
const transportName = { builtin: '内置服务', http: 'Streamable HTTP', sse: 'SSE', stdio: 'stdio' }
function parseDict(text: string) {
  const value: unknown = JSON.parse(text || '{}')
  if (!value || Array.isArray(value) || typeof value !== 'object')
    throw new Error('需要 JSON 对象，例如 {}。')
  return value as Record<string, unknown>
}
function ServerEditor({
  initial,
  close,
  sync,
  config,
  notify,
  refresh,
}: ControlProps & { initial: Editing; close: () => void; refresh: () => void }) {
  const [form, set] = useState<Editing>(initial)
  const [args, setArgs] = useState(JSON.stringify(initial.args || [], null, 2))
  const [env, setEnv] = useState('')
  const [token, setToken] = useState('')
  const [clear, setClear] = useState(false)
  const [status, setStatus] = useState<{ error?: boolean; text: string }>()
  const [busy, setBusy] = useState('')
  const [json, setJson] = useState('')
  const [importing, setImporting] = useState(false)
  const stdio = form.transport === 'stdio'
  const invalid =
    !form.name.trim() || (stdio ? !config.desktop || !form.command?.trim() : !form.url?.trim())
  function patch(update: Partial<Editing>) {
    set((p) => ({ ...p, ...update }))
    setStatus(undefined)
  }
  function changeTab(v: Transport) {
    setToken('')
    setEnv('')
    setClear(false)
    patch({ transport: v })
  }
  function fromJSON() {
    try {
      const value = parseDict(json)
      const servers = (value.mcpServers || value) as Record<string, Record<string, unknown>>
      const keys = Object.keys(servers)
      if (keys.length !== 1) throw new Error('每次请导入一个 MCP 服务。')
      const s = servers[keys[0]]
      if (!s || typeof s !== 'object' || (!s.command && !s.url))
        throw new Error('没有找到 url 或 command 字段。')
      const kind = s.command ? 'stdio' : s.type === 'sse' ? 'sse' : 'http'
      if (kind === 'stdio' && !config.desktop) throw new Error('请在桌面版中导入本地命令。')
      const auth = Object.entries((s.headers || {}) as Record<string, string>).find(
        ([k]) => k.toLowerCase() === 'authorization',
      )?.[1]
      if (
        Object.keys((s.headers || {}) as Record<string, string>).length > (auth ? 1 : 0) ||
        (auth && !/^Bearer\s/i.test(auth))
      )
        throw new Error('目前仅支持 Bearer Token 请求头。')
      changeTab(kind)
      set({ name: keys[0], transport: kind, command: String(s.command || ''), url: String(s.url || '') })
      setArgs(JSON.stringify(s.args || [], null, 2))
      setEnv(s.env ? JSON.stringify(s.env, null, 2) : '')
      setToken(auth?.replace(/^Bearer\s+/i, '') || '')
      setImporting(false)
      setJson('')
    } catch (e) {
      setStatus({ error: true, text: '无法导入。' + errorText(e) })
    }
  }
  async function submit(task: 'probe' | 'save') {
    try {
      setStatus(undefined)
      setBusy(task)
      const body = {
        id: form.id,
        name: form.name,
        transport: form.transport,
        enabled: form.enabled ?? true,
        ...(stdio
          ? {
              command: form.command,
              args: JSON.parse(args || '[]'),
              env: env.trim() ? parseDict(env) : undefined,
            }
          : { url: form.url, token: clear ? '' : token.trim() || undefined }),
      }
      if (task === 'probe') {
        const result = await api<ToolResponse>('mcp/probe', body)
        setStatus({
          text:
            '连接成功，发现 ' +
            result.tools.length +
            ' 个工具。' +
            result.tools
              .slice(0, 5)
              .map((t) => t.name)
              .join('、'),
        })
      } else {
        const cfg = await api<ControlProps['config']>('mcp/save', body)
        sync(cfg)
        refresh()
        close()
        notify('已保存 MCP 服务', 'ok')
      }
    } catch (e) {
      setStatus({
        error: true,
        text: e instanceof SyntaxError ? 'JSON 格式有误，请检查参数和环境变量。' : errorText(e),
      })
    } finally {
      setBusy('')
    }
  }
  return (
    <Dialog
      title={initial.id ? '编辑 MCP 服务' : '添加 MCP 服务'}
      wide
      close={close}
      locked={!!busy}
      footer={
        importing ? (
          <>
            <button
              className="btn"
              onClick={() => {
                setImporting(false)
                setStatus(undefined)
              }}
            >
              返回表单
            </button>
            <button className="btn primary" onClick={fromJSON} disabled={!json.trim()}>
              解析配置
            </button>
          </>
        ) : (
          <>
            <button
              className="btn plain push"
              onClick={() => submit('probe')}
              disabled={!!busy || invalid}
            >
              {busy === 'probe' ? <Spinner /> : <FlaskConical />}测试连接
            </button>
            <button className="btn" onClick={close} disabled={!!busy}>
              取消
            </button>
            <button className="btn primary" onClick={() => submit('save')} disabled={!!busy || invalid}>
              {busy === 'save' && <Spinner />}保存服务
            </button>
          </>
        )
      }
    >
      {importing ? (
        <Field
          label="粘贴 mcpServers 配置"
          help="一次导入一个服务。解析后请先核对服务地址、本地命令和参数。"
        >
          <textarea
            aria-label="MCP JSON"
            spellCheck={false}
            rows={11}
            className="code-input"
            placeholder={'{\n  "mcpServers": {\n    "示例": { "url": "https://example.com/mcp" }\n  }\n}'}
            value={json}
            onChange={(e) => setJson(e.target.value)}
          />
        </Field>
      ) : (
        <>
          <div className="tabs">
            {(['http', 'sse', 'stdio'] as const).map((v) => (
              <button
                className={form.transport === v ? 'selected' : ''}
                key={v}
                onClick={() => changeTab(v)}
              >
                {transportName[v]}
              </button>
            ))}
          </div>
          <Field label="服务名称">
            <input
              aria-label="服务名称"
              value={form.name}
              maxLength={70}
              placeholder="例如，团队知识库"
              onChange={(e) => patch({ name: e.target.value })}
            />
          </Field>
          {stdio ? (
            <>
              <div className="inline-notice warning">
                <Terminal size={16} />
                {config.desktop
                  ? 'stdio 会在这台电脑上运行程序。仅添加你信任的命令，服务启动时就可能访问本机数据。'
                  : '本地 stdio 服务需要在桌面版中运行。网页版可连接 HTTP 或 SSE 服务。'}
              </div>
              <Field label="可执行程序">
                <input
                  spellCheck={false}
                  aria-label="可执行程序"
                  placeholder="例如 npx 或可执行文件的绝对路径"
                  value={form.command || ''}
                  onChange={(e) => {
                    patch({ command: e.target.value })
                    setEnv('')
                  }}
                />
              </Field>
              <Field label="命令参数" optional="JSON 数组">
                <textarea
                  className="code-input"
                  aria-label="命令参数"
                  rows={3}
                  value={args}
                  placeholder={'["-y", "@example/mcp-server"]'}
                  spellCheck={false}
                  onChange={(e) => {
                    setArgs(e.target.value)
                    setEnv('')
                  }}
                />
              </Field>
              <Field
                label="环境变量"
                optional="JSON 对象"
                help={
                  form.envNames?.length
                    ? '已保存变量 ' +
                      form.envNames.join('、') +
                      '。未改动程序和参数时留空可保留，输入 {} 清空。'
                    : '敏感值请放在环境变量中，避免写入命令参数。'
                }
              >
                <textarea
                  className="code-input"
                  rows={2}
                  aria-label="环境变量"
                  spellCheck={false}
                  value={env}
                  placeholder='{"TOKEN": "…"}'
                  onChange={(e) => setEnv(e.target.value)}
                />
              </Field>
            </>
          ) : (
            <>
              <Field
                label="服务地址"
                help={
                  config.local
                    ? '支持远程 HTTPS 和本机 HTTP 服务。'
                    : '请输入可公开访问的 HTTPS 地址，连接内网请使用桌面版。'
                }
              >
                <input
                  type="url"
                  aria-label="服务地址"
                  value={form.url || ''}
                  spellCheck={false}
                  placeholder={'https://example.com/' + (form.transport === 'sse' ? 'sse' : 'mcp')}
                  onChange={(e) => {
                    patch({ url: e.target.value })
                    setToken('')
                    setClear(false)
                  }}
                />
              </Field>
              <Field
                label="Bearer Token"
                optional="可选"
                help={
                  clear
                    ? '保存后将移除凭据。'
                    : config.platform === 'pages'
                      ? '浏览器将直连服务，需支持 CORS。服务配置和令牌在刷新后清除。'
                      : '仅向本服务发送。请勿在 URL 中拼接密钥。'
                }
              >
                <div className="inline-form">
                  <Password
                    label="Bearer Token"
                    value={token}
                    onChange={(s) => {
                      setToken(s)
                      setClear(false)
                    }}
                    placeholder={
                      !clear && form.hasToken && form.url === initial.url
                        ? config.platform === 'pages'
                          ? '本页已配置，留空保持原值'
                          : '已加密保存，留空保持原值'
                        : '仅填写令牌，不包含 Bearer 前缀'
                    }
                  />
                  {!clear && form.hasToken && form.url === initial.url && (
                    <IconButton
                      label="移除令牌"
                      onClick={() => {
                        setClear(true)
                        setToken('')
                      }}
                    >
                      <Trash2 />
                    </IconButton>
                  )}
                </div>
              </Field>
            </>
          )}
          {!initial.id && (
            <button
              className="link-btn"
              onClick={() => {
                setImporting(true)
                setStatus(undefined)
              }}
            >
              <Code2 size={16} />从 JSON 导入
            </button>
          )}
        </>
      )}
      <Notice status={status} />
    </Dialog>
  )
}
export function ToolRunner({
  server,
  tool,
  close,
  instant,
}: {
  server: Server
  tool: Tool
  close: () => void
  instant?: boolean
}) {
  const props = Object.entries(tool.inputSchema.properties || {})
  const simple =
    props.length <= 5 &&
    props.every(([, p]) => ['string', 'number', 'integer', 'boolean'].includes(p.type || ''))
  const [values, setValues] = useState<Record<string, unknown>>(() =>
    Object.fromEntries(
      props.filter(([, p]) => p.default !== undefined).map(([key, p]) => [key, p.default]),
    ),
  )
  const [json, setJson] = useState(JSON.stringify(values, null, 2))
  const [raw, setRaw] = useState(!simple)
  const [result, setResult] = useState<{ content: string; error: boolean }>()
  const [busy, setBusy] = useState(false)
  const [review, setReview] = useState<Record<string, unknown>>()
  function reviewArgs() {
    try {
      const args = raw ? parseDict(json) : values
      const missing = tool.inputSchema.required?.find((k) => args[k] === undefined || args[k] === '')
      if (missing) throw new Error('请填写 ' + missing)
      setResult(undefined)
      if (instant) void run(args)
      else setReview(args)
    } catch (e) {
      setResult({ content: e instanceof SyntaxError ? '请检查 JSON 格式。' : errorText(e), error: true })
    }
  }
  async function run(args = review) {
    if (busy || !args) return
    setBusy(true)
    try {
      setResult(await api('mcp/call', { id: server.id, name: tool.name, args, confirmed: true }))
    } catch (e) {
      setResult({ content: errorText(e), error: true })
    } finally {
      setReview(undefined)
      setBusy(false)
    }
  }
  return (
    <Dialog
      title={tool.title || tool.name}
      description={server.name + ' · ' + tool.name}
      close={close}
      locked={busy}
      footer={
        review ? (
          <>
            <button className="btn" disabled={busy} onClick={() => setReview(undefined)}>
              返回修改
            </button>
            <button className="btn primary" disabled={busy} onClick={() => run()}>
              {busy ? <Spinner /> : <Play />}确认运行
            </button>
          </>
        ) : (
          <>
            <button className="btn" onClick={close} disabled={busy}>
              关闭
            </button>
            <button className="btn primary" disabled={busy} onClick={reviewArgs}>
              {busy ? <Spinner /> : instant ? <Play /> : <Check />}
              {instant ? '立即运行' : '检查参数'}
            </button>
          </>
        )
      }
    >
      <p className="support">{tool.description}</p>
      {review ? (
        <>
          <p className="notice-label">以下参数将发送给 {server.name}。请确认服务可信。</p>
          <pre className="code-block">{JSON.stringify(review, null, 2)}</pre>
        </>
      ) : (
        <>
          {raw ? (
            <Field label="参数 JSON">
              <textarea
                aria-label="参数 JSON"
                className="code-input"
                rows={7}
                value={json}
                spellCheck={false}
                onChange={(e) => setJson(e.target.value)}
              />
            </Field>
          ) : (
            props.map(([k, p]) => {
              const label = p.description || k
              const update = (v: unknown) =>
                setValues((prev) => ({ ...prev, [k]: v === '' ? undefined : v }))
              return (
                <Field
                  key={k}
                  label={k}
                  optional={tool.inputSchema.required?.includes(k) ? '必填' : '可选'}
                  help={p.description}
                >
                  {p.type === 'boolean' ? (
                    <Toggle label={k} on={!!values[k]} change={update} />
                  ) : p.enum ? (
                    <Select label={k} value={String(values[k] ?? '')} onChange={update}>
                      <option value="">请选择</option>
                      {p.enum.map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </Select>
                  ) : (
                    <input
                      aria-label={k}
                      value={String(values[k] ?? '')}
                      placeholder={label}
                      type={p.type === 'string' ? 'text' : 'number'}
                      onChange={(e) =>
                        update(
                          p.type === 'string'
                            ? e.target.value
                            : e.target.value
                              ? Number(e.target.value)
                              : '',
                        )
                      }
                    />
                  )}
                </Field>
              )
            })
          )}
          {simple && !raw && (
            <button
              className="link-btn"
              onClick={() => {
                setJson(JSON.stringify(values, null, 2))
                setRaw(true)
              }}
            >
              改用 JSON 编辑
            </button>
          )}
          <details className="disclosure">
            <summary>查看参数结构</summary>
            <pre className="code-block">{JSON.stringify(tool.inputSchema, null, 2)}</pre>
          </details>
        </>
      )}
      {result && (
        <div role="status">
          <div className={'result-label ' + (result.error ? 'red' : 'accent')}>
            {result.error ? '未成功' : '运行结果'}
          </div>
          <pre className="code-block">{result.content}</pre>
        </div>
      )}
    </Dialog>
  )
}
export function McpPage(props: ControlProps & { openSettings: () => void; instant?: boolean }) {
  const { config, sync, notify } = props
  const [editing, setEditing] = useState<Editing>()
  const [removing, setRemoving] = useState<Server>()
  const [open, setOpen] = useState('builtin')
  const [runner, setRunner] = useState<{ server: Server; tool: Tool }>()
  const [list, setList] = useState<Record<string, Tool[]>>({})
  const [loading, setLoading] = useState('')
  const [error, setError] = useState('')
  async function load(id: string) {
    setLoading(id)
    setError('')
    try {
      const { tools } = await api<ToolResponse>('mcp/tools', { id })
      setList((l) => ({ ...l, [id]: tools }))
    } catch (e) {
      setError(errorText(e))
    } finally {
      setLoading('')
    }
  }
  useEffect(() => {
    void load('builtin')
  }, [])
  async function update(id: string, task: 'toggle' | 'remove', enabled?: boolean) {
    try {
      sync(await api('mcp/' + task, { id, enabled }))
      if (task === 'remove') notify('服务已移除', 'ok')
    } catch (e) {
      notify(errorText(e), 'error')
    } finally {
      setRemoving(undefined)
    }
  }
  return (
    <div className="sub-page">
      <PageTitle
        title="MCP 工具"
        description={
          props.instant
            ? '快速执行已开启。请只启用你信任的服务，明确的工具指令会直接执行。'
            : '连接工具服务，让助手在你确认后调用外部能力。'
        }
      >
        <button className="btn primary" onClick={() => setEditing({ name: '', transport: 'http' })}>
          <Plus />
          添加服务
        </button>
      </PageTitle>
      <div className="record-list">
        {config.servers.map((s) => {
          const isOpen = open === s.id,
            tools = list[s.id],
            built = s.transport === 'builtin'
          return (
            <article className="record" key={s.id}>
              <div className="record-top">
                <span className="service-icon">
                  <McpIcon size={24} />
                </span>
                <div className="record-info">
                  <h3>{s.name}</h3>
                  <p>
                    {transportName[s.transport]}
                    {s.transport === 'stdio' ? ' · ' + s.command : s.url ? ' · ' + s.url : ''}
                  </p>
                </div>
                <div className="row-actions">
                  {!built && (
                    <>
                      <IconButton label={'编辑 ' + s.name} onClick={() => setEditing(s)}>
                        <Pencil />
                      </IconButton>
                      <IconButton label={'移除 ' + s.name} onClick={() => setRemoving(s)}>
                        <Trash2 />
                      </IconButton>
                    </>
                  )}
                  <Toggle
                    label={'启用 ' + s.name}
                    on={s.enabled}
                    change={(enabled) => update(s.id, 'toggle', enabled)}
                  />
                </div>
              </div>
              <div className="tool-summary">
                <button
                  disabled={!!loading}
                  onClick={() => {
                    setOpen(isOpen ? '' : s.id)
                    setError('')
                    if (!isOpen && !tools) void load(s.id)
                  }}
                >
                  {isOpen ? <ChevronDown /> : <ChevronRight />}
                  {tools ? tools.length + ' 个工具' : '查看工具'}
                </button>
                {isOpen && (
                  <IconButton label="刷新工具" disabled={!!loading} onClick={() => load(s.id)}>
                    <RefreshCw className={loading === s.id ? 'spin' : ''} />
                  </IconButton>
                )}
              </div>
              {isOpen && (
                <div className="tools-view">
                  {error ? (
                    <Notice status={{ error: true, text: error }} />
                  ) : loading === s.id ? (
                    <div className="loading">
                      <Spinner />
                      连接中
                    </div>
                  ) : tools?.length ? (
                    tools.map((t) => (
                      <button
                        key={t.name}
                        disabled={!s.enabled}
                        className="tool-item"
                        onClick={() => setRunner({ server: s, tool: t })}
                      >
                        <Wrench size={17} />
                        <div className="flex-1">
                          <strong>{t.title || t.name}</strong>
                          <p>{t.description}</p>
                        </div>
                        <ChevronRight size={15} />
                      </button>
                    ))
                  ) : (
                    <p className="support">此服务没有可用工具。</p>
                  )}
                </div>
              )}
            </article>
          )
        })}
      </div>
      <div className="caption">
        <ShieldCheck />
        <p>
          每次执行前都会展示工具名称和参数。请仅连接可信服务。
          {config.desktop ? (
            <button className="link-btn" onClick={props.openSettings}>
              把 Aeris 作为 MCP 服务接入其他应用
            </button>
          ) : (
            '桌面版还支持本地 stdio 服务。'
          )}
        </p>
      </div>
      {editing && (
        <ServerEditor
          {...props}
          initial={editing}
          close={() => setEditing(undefined)}
          refresh={() => {
            setOpen('')
            setList({})
          }}
        />
      )}
      {removing && (
        <Confirm
          title="移除 MCP 服务？"
          detail={'该操作将删除 ' + removing.name + ' 的配置和凭据。'}
          close={() => setRemoving(undefined)}
          accept={() => update(removing.id, 'remove')}
        />
      )}
      {runner && <ToolRunner {...runner} instant={props.instant} close={() => setRunner(undefined)} />}
    </div>
  )
}
