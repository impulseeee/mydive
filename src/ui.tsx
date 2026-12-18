import { Check, ChevronDown, Eye, EyeOff, LoaderCircle, X, Cpu } from 'lucide-react'
import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import type { Kind } from './types'

export function Spinner({ size = 17 }: { size?: number }) {
  return <LoaderCircle size={size} className="spin" aria-label="处理中" />
}
export function IconButton({
  label,
  children,
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type="button" className={'icon-btn ' + className} title={label} aria-label={label} {...rest}>
      {children}
    </button>
  )
}
export function McpIcon({ size = 20 }: { size?: number }) {
  return <span className="mcp-icon" style={{ height: size, width: size }} aria-hidden />
}
const files: Record<Kind, string> = {
  deepseek: 'deepseek-color',
  openai: 'openai',
  anthropic: 'claude-color',
  gemini: 'gemini-color',
  qwen: 'qwen-color',
  ollama: 'ollama',
  router: 'openrouter',
  siliconflow: 'siliconcloud-color',
  custom: '',
}
export function ModelIcon({ kind, size = 20 }: { kind: Kind; size?: number }) {
  const file = files[kind]
  return file ? (
    <img
      aria-hidden
      alt=""
      className={'model-icon ' + (file.endsWith('-color') ? '' : 'mono')}
      width={size}
      height={size}
      src={import.meta.env.BASE_URL + 'icons/' + file + '.svg'}
    />
  ) : (
    <Cpu size={size} />
  )
}
export function Toggle({
  label,
  on,
  change,
  disabled = false,
}: {
  label: string
  on: boolean
  change: (v: boolean) => void
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => change(!on)}
      className={'switch ' + (on ? 'on' : '')}
    >
      <span />
    </button>
  )
}
export function SettingLine({
  title,
  detail,
  children,
}: {
  title: string
  detail?: string
  children: ReactNode
}) {
  return (
    <div className="setting-line">
      <div>
        <strong>{title}</strong>
        {detail && <p>{detail}</p>}
      </div>
      {children}
    </div>
  )
}
export function Field({
  label,
  help,
  children,
  optional,
}: {
  label: string
  help?: ReactNode
  children: ReactNode
  optional?: string
}) {
  return (
    <div className="field">
      <div className="field-label">
        {label}
        {optional && <span>{optional}</span>}
      </div>
      {children}
      {help && <div className="field-help">{help}</div>}
    </div>
  )
}
export function Password({
  value,
  onChange,
  placeholder,
  label = 'API Key',
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  label?: string
}) {
  const [show, setShow] = useState(false)
  return (
    <div className="input-with-icon">
      <input
        autoComplete="new-password"
        autoCapitalize="off"
        spellCheck={false}
        type={show ? 'text' : 'password'}
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <IconButton label={show ? '隐藏密钥' : '显示密钥'} onClick={() => setShow(!show)}>
        {show ? <EyeOff /> : <Eye />}
      </IconButton>
    </div>
  )
}
export function Select({
  label,
  value,
  onChange,
  children,
  disabled = false,
}: {
  label: string
  value: string
  onChange: (s: string) => void
  children: ReactNode
  disabled?: boolean
}) {
  return (
    <div className="select">
      <select
        value={value}
        aria-label={label}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      >
        {children}
      </select>
      <ChevronDown size={15} />
    </div>
  )
}
export function Dialog({
  title,
  children,
  close,
  footer,
  wide = false,
  description,
  locked = false,
}: {
  title: string
  description?: string
  children?: ReactNode
  footer?: ReactNode
  close: () => void
  wide?: boolean
  locked?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={'modal ' + (wide ? 'wide' : '')}
      onCancel={(e) => {
        e.preventDefault()
        if (!locked) close()
      }}
      onClick={(e) => {
        if (e.target === ref.current && !locked) {
          const r = ref.current.getBoundingClientRect()
          if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
            close()
        }
      }}
    >
      <header>
        <div>
          <h2>{title}</h2>
          {description && <p>{description}</p>}
        </div>
        <IconButton label="关闭" disabled={locked} onClick={close}>
          <X />
        </IconButton>
      </header>
      {children && <div className="modal-body custom-scroll">{children}</div>}
      {footer && <footer>{footer}</footer>}
    </dialog>
  )
}
export function Confirm({
  title,
  detail,
  confirm = '删除',
  close,
  accept,
  destructive = true,
}: {
  title: string
  detail: string
  confirm?: string
  close: () => void
  accept: () => void
  destructive?: boolean
}) {
  return (
    <Dialog
      title={title}
      description={detail}
      close={close}
      footer={
        <>
          <button className="btn" onClick={close}>
            取消
          </button>
          <button className={'btn ' + (destructive ? 'danger' : 'primary')} onClick={accept}>
            {confirm}
          </button>
        </>
      }
    />
  )
}
export function Notice({ status }: { status?: { error?: boolean; text: string } }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (status) ref.current?.scrollIntoView({ block: 'nearest' })
  }, [status?.text])
  return status ? (
    <div ref={ref} className={'inline-notice ' + (status.error ? 'bad' : '')} role="status">
      {!status.error && <Check size={17} />}
      <span>{status.text}</span>
    </div>
  ) : null
}
export function PageTitle({
  title,
  description,
  children,
}: {
  title: string
  description: string
  children?: ReactNode
}) {
  return (
    <div className="section-heading">
      <div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {children && <div className="section-actions">{children}</div>}
    </div>
  )
}
export function useOutside<T extends HTMLElement>(active: boolean, close: () => void) {
  const ref = useRef<T>(null)
  useEffect(() => {
    if (!active) return
    const click = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) close()
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    document.addEventListener('pointerdown', click)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('pointerdown', click)
      document.removeEventListener('keydown', key)
    }
  }, [active, close])
  return ref
}
