import { useState } from 'react'
import {
  Boxes,
  Check,
  ChevronDown,
  CircleCheck,
  Eye,
  FlaskConical,
  KeyRound,
  Pencil,
  Plus,
  RefreshCw,
  Settings2,
  Trash2,
  Wrench,
  X,
} from 'lucide-react'
import { api, errorText } from './api'
import type { ControlProps, Kind, Model, ModelInput } from './types'
import {
  Confirm,
  Dialog,
  Field,
  IconButton,
  ModelIcon,
  Notice,
  PageTitle,
  Password,
  Select,
  SettingLine,
  Spinner,
  Toggle,
  useOutside,
} from './ui'

type Template = Omit<ModelInput, 'name' | 'thinking' | 'kind' | 'tools'> & {
  label: string
  name: string
  models?: string[]
}
export const presets: Record<Kind, Template> = {
  deepseek: {
    label: 'DeepSeek',
    name: 'DeepSeek Flash',
    model: 'deepseek-flash',
    base: 'https://api.deepseek.com',
    vision: true,
    requiresKey: true,
    models: ['deepseek-flash', 'deepseek-v4-pro'],
  },
  openai: {
    label: 'OpenAI',
    name: 'GPT-4.1 mini',
    base: 'https://api.openai.com/v1',
    model: 'gpt-4.1-mini',
    vision: true,
    requiresKey: true,
    models: ['gpt-4.1-mini', 'gpt-4.1', 'gpt-5-mini', 'gpt-4o'],
  },
  anthropic: {
    label: 'Anthropic',
    name: 'Claude Sonnet',
    base: 'https://api.anthropic.com/v1',
    model: 'claude-sonnet-4-6',
    vision: true,
    requiresKey: true,
    models: ['claude-sonnet-4-6', 'claude-opus-4-6', 'claude-haiku-4-5'],
  },
  gemini: {
    label: 'Google Gemini',
    name: 'Gemini Flash',
    base: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-2.5-flash',
    vision: true,
    requiresKey: true,
  },
  qwen: {
    label: '通义千问',
    name: 'Qwen Plus',
    base: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus',
    vision: false,
    requiresKey: true,
  },
  siliconflow: {
    label: '硅基流动',
    name: 'SiliconFlow',
    base: 'https://api.siliconflow.cn/v1',
    model: 'deepseek-ai/DeepSeek-V3.2',
    vision: false,
    requiresKey: true,
  },
  router: {
    label: 'OpenRouter',
    name: 'OpenRouter',
    base: 'https://openrouter.ai/api/v1',
    model: 'openai/gpt-4.1-mini',
    vision: true,
    requiresKey: true,
  },
  ollama: {
    label: 'Ollama',
    name: 'Ollama',
    base: 'http://127.0.0.1:11434/v1',
    model: 'qwen3:4b',
    vision: false,
    requiresKey: false,
  },
  custom: {
    label: 'OpenAI 兼容',
    name: '自定义模型',
    base: '',
    model: '',
    vision: false,
    requiresKey: false,
  },
}
function template(kind: Kind): ModelInput {
  const { label, models, ...rest } = presets[kind]
  return { ...rest, kind, thinking: false, tools: true }
}
export function ModelPicker({
  config,
  select,
  manage,
  active,
}: {
  config: ControlProps['config']
  active: Model
  select: (m: Model) => void
  manage: () => void
}) {
  const [open, setOpen] = useState(false)
  const ref = useOutside<HTMLDivElement>(open, () => setOpen(false))
  return (
    <div className="model-picker" ref={ref}>
      <button
        className={'model-current ' + (open ? 'active' : '')}
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        title="切换模型"
      >
        <ModelIcon kind={active.kind} size={23} />
        <span>{active.name}</span>
        <ChevronDown size={15} />
      </button>
      {open && (
        <div className="popover model-menu">
          <div className="popover-title">切换模型</div>
          <div className="menu-scroll">
            {config.profiles.map((m) => (
              <button
                key={m.id}
                onClick={() => {
                  setOpen(false)
                  select(m)
                }}
              >
                <ModelIcon kind={m.kind} size={22} />
                <div className="flex-1 clip">
                  <strong>{m.name}</strong>
                  <small>
                    {!m.ready ? '配置 API Key' : m.vision ? '支持图片和屏幕' : '通过本地文字识别读屏'}
                  </small>
                </div>
                {m.id === active.id ? (
                  <Check className="accent" size={17} />
                ) : !m.ready ? (
                  <KeyRound size={15} />
                ) : null}
              </button>
            ))}
          </div>
          <div className="menu-line" />
          <button
            onClick={() => {
              setOpen(false)
              manage()
            }}
          >
            <Settings2 size={17} />
            管理模型
          </button>
        </div>
      )}
    </div>
  )
}
export function Models({
  config,
  sync,
  notify,
  edit,
  select,
}: { edit: (m?: Model) => void; select: (m: Model) => void } & ControlProps) {
  const [removing, setRemoving] = useState<Model>()
  async function remove() {
    try {
      sync(await api('models/remove', { id: removing?.id }))
      notify('模型已移除', 'ok')
    } catch (e) {
      notify(errorText(e), 'error')
    } finally {
      setRemoving(undefined)
    }
  }
  return (
    <div className="sub-page">
      <PageTitle title="模型管理" description="选择当前会话使用的模型，或接入其他模型服务。">
        <button className="btn primary" onClick={() => edit()}>
          <Plus />
          添加模型
        </button>
      </PageTitle>
      <div className="record-list">
        {config.profiles.map((model) => (
          <article
            className={'record model-row ' + (config.active === model.id ? 'chosen' : '')}
            key={model.id}
          >
            <div className="record-top">
              <span className="service-icon">
                <ModelIcon kind={model.kind} size={27} />
              </span>
              <div className="record-info">
                <h3>
                  {model.name}
                  {model.id === config.active && (
                    <span className="badge accent">
                      <Check size={12} />
                      当前
                    </span>
                  )}
                </h3>
                <p>
                  {model.locked ? '预览内置 · ' : ''}
                  {model.model}
                </p>
              </div>
              <div className="row-actions">
                {!model.ready ? (
                  <button className="btn small" onClick={() => edit(model)}>
                    <KeyRound />
                    配置密钥
                  </button>
                ) : model.id !== config.active ? (
                  <button className="btn small" onClick={() => select(model)}>
                    使用
                  </button>
                ) : null}
                {!model.locked && (
                  <>
                    <IconButton label={'编辑 ' + model.name} onClick={() => edit(model)}>
                      <Pencil />
                    </IconButton>
                    {config.profiles.length > 1 && (
                      <IconButton label={'删除 ' + model.name} onClick={() => setRemoving(model)}>
                        <Trash2 />
                      </IconButton>
                    )}
                  </>
                )}
              </div>
            </div>
            <div className="tag-row">
              <span>
                <Eye />
                {model.vision ? '视觉识别' : '文字识别读屏'}
              </span>
              {model.tools && (
                <span>
                  <Wrench />
                  工具调用
                </span>
              )}
              {model.thinking && <span>深度思考</span>}
            </div>
          </article>
        ))}
      </div>
      <div className="caption">
        <Boxes />
        <p>
          支持 DeepSeek、OpenAI、Claude、Gemini、Ollama 及其他兼容服务。
          {config.local ? '本地模型可以使用回环地址。' : '连接本机 Ollama 请使用桌面版。'}
          {config.platform === 'pages' &&
            '此网页直接连接指定服务，需对方支持浏览器跨域请求。模型和密钥仅在本页有效，刷新后清除。'}
        </p>
      </div>
      {removing && (
        <Confirm
          title={'移除 ' + removing.name + '？'}
          detail="将一并删除它的密钥和配置，已保存的会话会保留。"
          close={() => setRemoving(undefined)}
          accept={remove}
        />
      )}
    </div>
  )
}
export function ModelEditor({
  config,
  model,
  close,
  sync,
  notify,
}: { model?: Model; close: () => void } & ControlProps) {
  const [form, setForm] = useState<ModelInput>(() =>
    model
      ? { ...model }
      : template(config.profiles.some((p) => p.kind === 'deepseek') ? 'custom' : 'deepseek'),
  )
  const [status, setStatus] = useState<{ text: string; error?: boolean }>()
  const [busy, setBusy] = useState('')
  const [list, setList] = useState<string[]>([])
  const [choose, setChoose] = useState(false)
  const [removeKey, setRemoveKey] = useState(false)
  const options = list.length ? list : presets[form.kind].models || []
  const same = model?.kind === form.kind && model?.base === form.base
  const kept = same && model?.hasKey && !removeKey
  const needsKey = form.requiresKey && !form.key?.trim() && !kept
  const invalid = !form.base.trim() || !form.name.trim() || !form.model.trim() || (needsKey && !removeKey)
  function change(diff: Partial<ModelInput>) {
    setForm((f) => ({ ...f, ...diff }))
    setStatus(undefined)
  }
  function chooseKind(kind: Kind) {
    setList([])
    setChoose(false)
    setRemoveKey(false)
    change({ ...template(kind), key: undefined })
  }
  function pickModel(id: string) {
    const diff: Partial<ModelInput> = { model: id }
    if (form.kind === 'deepseek') {
      diff.vision = id === 'deepseek-flash'
      if (['DeepSeek Flash', 'DeepSeek V4 Pro'].includes(form.name))
        diff.name = id === 'deepseek-v4-pro' ? 'DeepSeek V4 Pro' : 'DeepSeek Flash'
    }
    change(diff)
    setChoose(false)
  }
  async function submit(task: 'list' | 'test' | 'save') {
    setBusy(task)
    setStatus(undefined)
    const body = {
      ...form,
      key: removeKey ? '' : form.key?.trim() || undefined,
      model: form.model.trim() || (task === 'list' ? 'list' : ''),
    }
    try {
      if (task === 'list') {
        const data = await api<{ models: string[] }>('models/list', body)
        if (!data.models.length) throw new Error('服务没有返回可用模型，请手动填写。')
        setList(data.models)
        setChoose(true)
      } else if (task === 'test') {
        const data = await api<{ ms: number }>('models/test', body)
        setStatus({ text: '连接成功，模型已响应 · ' + data.ms + ' ms' })
      } else {
        sync(await api('models/save', body))
        close()
        notify(removeKey ? '已移除密钥' : '已保存并切换到 ' + form.name, 'ok')
      }
    } catch (e) {
      setStatus({ error: true, text: errorText(e) })
    } finally {
      setBusy('')
    }
  }
  return (
    <Dialog
      title={model ? '编辑模型' : '添加模型'}
      close={close}
      wide
      locked={!!busy}
      footer={
        <>
          <button
            className="btn plain push"
            disabled={!!busy || invalid || removeKey}
            onClick={() => submit('test')}
          >
            {busy === 'test' ? <Spinner /> : <FlaskConical />}测试连接
          </button>
          <button className="btn" disabled={!!busy} onClick={close}>
            取消
          </button>
          <button className="btn primary" disabled={!!busy || invalid} onClick={() => submit('save')}>
            {busy === 'save' && <Spinner />}
            {removeKey ? '保存修改' : '保存并使用'}
          </button>
        </>
      }
    >
      <div className="field-pair">
        <Field label="服务商">
          <Select value={form.kind} label="服务商" onChange={(s) => chooseKind(s as Kind)}>
            {Object.entries(presets).map(([k, p]) => (
              <option key={k} value={k}>
                {p.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="显示名称">
          <input
            aria-label="显示名称"
            value={form.name}
            maxLength={70}
            onChange={(e) => change({ name: e.target.value })}
          />
        </Field>
      </div>
      <Field
        label="API 地址"
        optional="Base URL"
        help={
          !config.local && form.kind === 'ollama'
            ? '预览版无法访问你的本机地址，请在桌面版中连接 Ollama。'
            : undefined
        }
      >
        <input
          aria-label="API 地址"
          type="url"
          spellCheck={false}
          disabled={form.kind === 'deepseek'}
          value={form.base}
          onChange={(e) => {
            change({ base: e.target.value, key: undefined })
            setRemoveKey(false)
            setList([])
          }}
          placeholder="https://example.com/v1"
        />
      </Field>
      <Field
        label="API Key"
        optional={form.requiresKey ? '必填' : '可选'}
        help={
          <>
            {form.kind === 'deepseek' && !kept && !removeKey && (
              <>
                <a
                  className="key-link"
                  rel="noopener noreferrer"
                  target="_blank"
                  href="https://platform.deepseek.com/api_keys"
                >
                  获取 DeepSeek API Key ↗
                </a>
                　
              </>
            )}
            {removeKey
              ? '保存后将删除已配置的密钥。'
              : kept
                ? '已保存的密钥不会回显，留空可继续使用。'
                : (config.desktop
                    ? '密钥保存在本机。'
                    : config.platform === 'pages'
                      ? '密钥只保留在当前页面，刷新后清除。'
                      : '密钥将由当前服务端加密保存。') + '仅用于选定服务。'}
          </>
        }
      >
        <div className="inline-form">
          <Password
            value={form.key || ''}
            onChange={(key) => {
              change({ key })
              setRemoveKey(false)
            }}
            placeholder={kept ? '••••••••••••••••' : '输入服务商提供的密钥'}
          />
          {kept && (
            <IconButton
              label="移除密钥"
              onClick={() => {
                change({ key: undefined })
                setRemoveKey(true)
              }}
            >
              <Trash2 />
            </IconButton>
          )}
        </div>
      </Field>
      <Field
        label="模型 ID"
        help={
          form.kind === 'deepseek' ? 'Flash 支持视觉输入。V4 Pro 使用本地文字识别读取屏幕。' : undefined
        }
      >
        <div className="inline-form">
          <div className="input-with-icon">
            <input
              aria-label="模型 ID"
              spellCheck={false}
              value={form.model}
              placeholder="模型的完整标识"
              onChange={(e) => pickModel(e.target.value)}
            />
            {options.length > 0 && (
              <IconButton label="选择模型 ID" onClick={() => setChoose(!choose)}>
                {choose ? <X /> : <ChevronDown />}
              </IconButton>
            )}
          </div>
          <button
            className="btn"
            disabled={!!busy || !form.base || needsKey}
            onClick={() => submit('list')}
          >
            {busy === 'list' ? <Spinner /> : <RefreshCw />}获取列表
          </button>
        </div>
        {choose && !!options.length && (
          <div className="choice-list custom-scroll">
            {options.map((m) => (
              <button className={form.model === m ? 'selected' : ''} key={m} onClick={() => pickModel(m)}>
                {m}
                {form.model === m && <CircleCheck size={15} />}
              </button>
            ))}
          </div>
        )}
      </Field>
      <div className="switch-group">
        <SettingLine title="视觉输入" detail="开启后，附加的图片或屏幕快照会发送给模型。">
          <Toggle
            label="视觉输入"
            on={form.vision}
            change={(vision) => change({ vision })}
            disabled={form.kind === 'deepseek' && form.model === 'deepseek-v4-pro'}
          />
        </SettingLine>
        <SettingLine title="工具调用" detail="允许模型申请使用 MCP 工具和屏幕标注。">
          <Toggle label="工具调用" on={form.tools} change={(tools) => change({ tools })} />
        </SettingLine>
        {form.kind === 'deepseek' && (
          <SettingLine title="深度思考">
            <Toggle label="深度思考" on={form.thinking} change={(thinking) => change({ thinking })} />
          </SettingLine>
        )}
      </div>
      <Notice status={status} />
    </Dialog>
  )
}
