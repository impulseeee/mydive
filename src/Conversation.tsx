import { useEffect, useRef, useState, type ReactNode } from 'react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import {
  ArrowDown,
  Check,
  ChevronDown,
  Clipboard,
  Copy,
  ExternalLink,
  FileText,
  Mic,
  MousePointer2,
  RotateCw,
  Square,
  Volume2,
  Wrench,
  X,
} from 'lucide-react'
import type { Approval, Marker, Message, NoticeFn } from './types'
import { api, copyText, errorText } from './api'
import { Dialog, IconButton, Spinner } from './ui'
import { Orb } from './Orb'

function ActionDetails({ item, frame, marker }: { item: Approval; frame?: string; marker?: Marker }) {
  const a = item.args
  const kind = String(a.action)
  const title: Record<string, string> = {
    click: '单击',
    double_click: '双击',
    type: '输入文字',
    press: '按键',
    scroll: a.direction === 'up' ? '向上滚动' : '向下滚动',
  }
  return (
    <>
      <div className="action-identity">
        <span>{title[kind] || kind}</span>
        {marker && (
          <small>
            屏幕位置　{(marker.x / 10).toFixed(1)}% × {(marker.y / 10).toFixed(1)}%
          </small>
        )}
        {kind === 'press' && <kbd>{String(a.key)}</kbd>}
      </div>
      {kind === 'type' && <pre className="code-block">{String(a.text)}</pre>}
      {frame && <InteractiveFrame image={frame} marker={marker} approvedPreview />}
      <details className="disclosure">
        <summary>查看原始参数</summary>
        <pre className="code-block">{JSON.stringify(a, null, 2)}</pre>
      </details>
    </>
  )
}
function ConfirmTool({
  item,
  approve,
  notify,
  frame,
}: {
  item: Approval
  approve: (ok: boolean) => Promise<void>
  notify: NoticeFn
  frame?: string
}) {
  const [submitted, set] = useState(false)
  const [visible, show] = useState(false)
  const pending = item.state === 'pending'
  const running = item.state === 'running'
  async function submit(yes: boolean) {
    set(true)
    try {
      await approve(yes)
    } catch (e) {
      set(false)
      notify(errorText(e), 'error')
    }
  }
  const pos =
    typeof item.args.x === 'number' && typeof item.args.y === 'number'
      ? { x: item.args.x, y: item.args.y, label: '操作位置' }
      : undefined
  return (
    <div className={'approval ' + item.state} role="group" aria-label="工具调用">
      <button className="approval-title" disabled={pending || running} onClick={() => show(!visible)}>
        {running ? <Spinner /> : item.action ? <MousePointer2 size={17} /> : <Wrench size={17} />}
        <strong>
          {item.server} · {item.display}
        </strong>
        <span className="tool-state">
          {
            { pending: '等待确认', running: '执行中', done: '已完成', denied: '已拒绝', error: '未完成' }[
              item.state
            ]
          }
        </span>
        {!pending && !running && <ChevronDown size={15} />}
      </button>
      {(pending || visible) && (
        <div className="approval-details">
          {item.action ? (
            <ActionDetails item={item} frame={frame} marker={pos} />
          ) : (
            <pre className="code-block">{JSON.stringify(item.args, null, 2)}</pre>
          )}
          {item.content && <pre className="tool-result">{item.content}</pre>}
          {pending && (
            <>
              <p>
                {item.action
                  ? '仅允许这一步。执行后会重新截图并发给模型，请核对操作目标。'
                  : '参数会发送给该工具，执行结果会返回当前模型。请确认来源和内容。'}
              </p>
              <div className="inline-form end">
                <button className="btn small" disabled={submitted} onClick={() => submit(false)}>
                  <X />
                  拒绝
                </button>
                <button className="btn primary small" disabled={submitted} onClick={() => submit(true)}>
                  <Check />
                  允许一次
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
function Frame({ image, marker }: { image: string; marker?: Marker }) {
  return (
    <span className="frame-image">
      <img src={image} alt="本次屏幕快照" />
      {marker && <i className="point" style={{ left: marker.x / 10 + '%', top: marker.y / 10 + '%' }} />}
    </span>
  )
}
function InteractiveFrame({
  image,
  marker,
  approvedPreview,
}: {
  image: string
  marker?: Marker
  approvedPreview?: boolean
}) {
  const [show, toggle] = useState(false)
  return (
    <>
      <button
        className={'frame-button ' + (marker || approvedPreview ? 'large' : '')}
        onClick={() => toggle(true)}
        title="放大截图"
      >
        <Frame image={image} marker={marker} />
        {marker && !approvedPreview && (
          <span className="marker-label">
            <MousePointer2 size={14} />
            {marker.label}
          </span>
        )}
      </button>
      {show && (
        <Dialog title={marker?.label || '查看截图'} close={() => toggle(false)} wide>
          <Frame image={image} marker={marker} />
        </Dialog>
      )}
    </>
  )
}
function CodeBlock({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLPreElement>(null)
  const [copied, setCopied] = useState(false)
  return (
    <div className="code-parent">
      <pre ref={ref}>{children}</pre>
      <IconButton
        className="code-copy"
        label="复制代码"
        onClick={async () => {
          try {
            await copyText(ref.current?.textContent || '')
            setCopied(true)
            setTimeout(() => setCopied(false), 1300)
          } catch {
            setCopied(false)
          }
        }}
      >
        {copied ? <Check /> : <Clipboard />}
      </IconButton>
    </div>
  )
}
function Text({ content }: { content: string }) {
  return (
    <div className="markdown">
      <Markdown
        remarkPlugins={[remarkGfm]}
        components={{
          pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
          a: ({ children, href }) =>
            href && /^https?:\/\//i.test(href) ? (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => {
                  if (window.aerisDesktop) {
                    e.preventDefault()
                    window.aerisDesktop.openExternal(href)
                  }
                }}
              >
                {children}
              </a>
            ) : (
              <span>{children}</span>
            ),
          img: ({ alt }) => <span>{alt && '[' + alt + ']'}</span>,
          table: ({ children }) => (
            <div className="table-scroll">
              <table>{children}</table>
            </div>
          ),
        }}
      >
        {content}
      </Markdown>
    </div>
  )
}
type ThreadProps = {
  messages: Message[]
  busy: boolean
  status: string
  notify: NoticeFn
  speaking?: string
  speak: (m: Message) => void
  retry: () => void
  animate: boolean
  compact: boolean
}
export function Thread({
  messages,
  busy,
  status,
  notify,
  speaking,
  speak,
  retry,
  animate,
  compact,
}: ThreadProps) {
  const container = useRef<HTMLDivElement>(null)
  const [away, setAway] = useState(false)
  const last = messages.at(-1)
  const action = last?.actions?.at(-1)
  const pending = action?.state === 'pending'
  const scroll = () => {
    const c = container.current
    if (c) {
      c.scrollTop = c.scrollHeight
      setAway(false)
    }
  }
  useEffect(() => {
    if (!away || pending) scroll()
  }, [
    last?.content,
    last?.error,
    last?.notices?.length,
    last?.actions?.length,
    action?.state,
    compact,
    status,
    pending,
  ])
  useEffect(scroll, [messages.length])
  const [copied, setCopied] = useState('')
  return (
    <div className="thread-wrapper">
      <div
        className="thread custom-scroll"
        ref={container}
        onScroll={(e) => {
          const el = e.currentTarget
          setAway(el.scrollHeight - el.scrollTop - el.clientHeight > 110)
        }}
      >
        <div className="thread-content" role="log" aria-label="会话内容">
          {messages.map((m, i) => {
            const active = i === messages.length - 1 && busy
            if (m.role === 'user')
              return (
                <div key={m.id} className="turn user-turn">
                  {m.image && <InteractiveFrame image={m.image} />}
                  {m.attachment && !m.image && (
                    <div className="file-tag">
                      <FileText size={15} />
                      {m.attachment}
                    </div>
                  )}
                  <div className="bubble">
                    {m.spoken && <Mic size={15} />}
                    {m.content}
                  </div>
                </div>
              )
            return (
              <div key={m.id} className="turn bot-turn">
                <div className="turn-header">
                  <Orb small animate={active && animate} state={active ? 'thinking' : 'idle'} />
                  <strong>Aeris</strong>
                  <span>{m.model}</span>
                  {m.elapsedMs !== undefined && (
                    <span className="local-time" title="从提交文字指令到系统返回结果的用时，不含语音转写">
                      {m.elapsedMs < 1000 ? m.elapsedMs + ' ms' : (m.elapsedMs / 1000).toFixed(1) + ' 秒'}
                    </span>
                  )}
                  {m.decisionMs !== undefined && (
                    <span
                      className="local-time decision-time"
                      title="从提交文字指令到模型下发首个工具动作的用时，含网络等待，不含语音转写"
                    >
                      决策{' '}
                      {m.decisionMs < 1000
                        ? m.decisionMs + ' ms'
                        : (m.decisionMs / 1000).toFixed(1) + ' 秒'}
                    </span>
                  )}
                </div>
                {m.notices?.map((notice, n) => (
                  <p className="turn-notice" key={n}>
                    {notice}
                  </p>
                ))}
                {m.actions?.map((a) => (
                  <ConfirmTool
                    key={a.id}
                    item={a}
                    frame={a.preview}
                    notify={notify}
                    approve={async (allow) => {
                      await api('approval', { id: a.id, allow })
                    }}
                  />
                ))}
                {m.markers?.map((p, n) => {
                  const image = p.preview
                  return image ? <InteractiveFrame key={n} marker={p} image={image} /> : null
                })}
                {!!m.content && <Text content={m.content} />}
                {m.newTab && (
                  <a
                    className="btn small local-tab"
                    href="about:blank"
                    target="_blank"
                    rel="noreferrer noopener"
                  >
                    <ExternalLink />
                    打开新标签页
                  </a>
                )}
                {m.error && (
                  <p className="turn-notice red" role="alert">
                    {m.error}
                  </p>
                )}
                {m.stopped && <p className="turn-notice">本次回复已停止</p>}
                {active && status && !pending && action?.state !== 'running' && (
                  <div className="generating">
                    <i />
                    <i />
                    <i />
                    <span>{status}</span>
                  </div>
                )}
                {!active && (
                  <div className="turn-actions">
                    {!!m.content && (
                      <>
                        <IconButton
                          label="复制回复"
                          onClick={async () => {
                            try {
                              await copyText(m.content)
                              setCopied(m.id)
                              setTimeout(() => setCopied(''), 1200)
                            } catch (e) {
                              notify(errorText(e), 'error')
                            }
                          }}
                        >
                          {copied === m.id ? <Check /> : <Copy />}
                        </IconButton>
                        <IconButton
                          label={speaking === m.id ? '停止朗读' : '朗读回复'}
                          onClick={() => speak(m)}
                        >
                          {speaking === m.id ? <Square /> : <Volume2 />}
                        </IconButton>
                      </>
                    )}
                    {i === messages.length - 1 && !m.localCommand && (
                      <IconButton label="重新生成" onClick={retry}>
                        <RotateCw />
                      </IconButton>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>
      {away && (
        <IconButton className="back-bottom" label="回到最新" onClick={scroll}>
          <ArrowDown />
        </IconButton>
      )}
    </div>
  )
}
