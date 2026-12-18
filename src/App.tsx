import { useEffect, useRef, useState } from 'react'
import {
  AudioLines,
  Box,
  Check,
  CircleAlert,
  CodeXml,
  History,
  Languages,
  Menu,
  MonitorDown,
  PanelLeft,
  Pencil,
  Plus,
  RefreshCw,
  ScanText,
  Settings as Cog,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import type { Config, Conversation, Model, NoticeFn, Page, Settings, Shortcut } from './types'
import { api, errorText, id, loadLocal, saveLocal, storageName } from './api'
import { Confirm, Dialog, Field, IconButton, McpIcon, Spinner, Toggle } from './ui'
import { ModelEditor, Models } from './Models'
import { McpPage } from './Mcp'
import { Downloads, HistoryPage, SettingsPage } from './Library'
import { Workbench } from './Workbench'
import { useAssistant } from './useAssistant'

const defaultSettings: Settings = {
  remember: import.meta.env.MODE !== 'pages',
  readAloud: true,
  rate: 1,
  animations: true,
  instruction: '',
  voiceName: '',
  autoSend: true,
  directLaunch: true,
  operationMode: 'instant',
}
const presets: Shortcut[] = [
  {
    id: 'summary',
    name: '总结屏幕内容',
    icon: 'summary',
    screen: true,
    prompt: '请简要总结当前屏幕的内容，并列出最重要的三个要点。',
  },
  {
    id: 'translate',
    name: '翻译当前页面',
    icon: 'translate',
    screen: true,
    prompt: '请把画面中的外语内容翻译成简体中文，保留原有的标题和段落层级。',
  },
  {
    id: 'code',
    name: '分析代码报错',
    icon: 'code',
    screen: true,
    prompt: '请根据屏幕上的报错信息，解释可能的原因并给出具体的修复步骤。',
  },
]
const shortcutIcons: Record<string, typeof Sparkles> = {
  summary: ScanText,
  translate: Languages,
  code: CodeXml,
  more: Sparkles,
}
const nav = [
  { id: 'assistant', title: '语音助手', Icon: AudioLines },
  { id: 'history', title: '会话记录', Icon: History },
  { id: 'models', title: '模型管理', Icon: Box },
  { id: 'mcp', title: 'MCP 工具', Icon: McpIcon },
] as const
function ShortcutDialog({
  initial,
  close,
  save,
  remove,
}: {
  initial?: Shortcut
  close: () => void
  save: (s: Shortcut) => void
  remove: (s: Shortcut) => void
}) {
  const [s, setS] = useState<Shortcut>(
    initial || { id: id(), icon: 'more', screen: false, name: '', prompt: '' },
  )
  const [wantsRemove, setRemove] = useState(false)
  if (wantsRemove)
    return (
      <Confirm
        title="删除快捷指令？"
        detail={s.name}
        close={() => setRemove(false)}
        accept={() => remove(s)}
      />
    )
  return (
    <Dialog
      title={initial ? '编辑快捷指令' : '新建快捷指令'}
      close={close}
      footer={
        <>
          {initial && (
            <button className="btn plain red push" onClick={() => setRemove(true)}>
              <Trash2 />
              删除
            </button>
          )}
          <button className="btn" onClick={close}>
            取消
          </button>
          <button
            className="btn primary"
            disabled={!s.name.trim() || !s.prompt.trim()}
            onClick={() => save({ ...s, name: s.name.trim(), prompt: s.prompt.trim() })}
          >
            保存
          </button>
        </>
      }
    >
      <Field label="名称">
        <input
          aria-label="指令名称"
          value={s.name}
          placeholder="例如，起草邮件"
          maxLength={32}
          onChange={(e) => setS({ ...s, name: e.target.value })}
        />
      </Field>
      <Field label="指令内容">
        <textarea
          rows={4}
          aria-label="指令内容"
          value={s.prompt}
          placeholder="使用时会填入消息框，发送前仍可修改。"
          maxLength={3000}
          onChange={(e) => setS({ ...s, prompt: e.target.value })}
        />
      </Field>
      <SettingRow on={s.screen} change={(screen) => setS({ ...s, screen })} />
    </Dialog>
  )
}
function SettingRow({ on, change }: { on: boolean; change: (v: boolean) => void }) {
  return (
    <div className="setting-line">
      <div>
        <strong>使用屏幕内容</strong>
        <p>没有共享画面时，先发起屏幕选择。</p>
      </div>
      <Toggle label="使用屏幕内容" on={on} change={change} />
    </div>
  )
}
export function App() {
  const [config, setConfig] = useState<Config>()
  const [error, setError] = useState('')
  const load = () => {
    setError('')
    api<Config>('state')
      .then(setConfig)
      .catch((e) => setError(errorText(e)))
  }
  useEffect(() => {
    let ok = true
    api<Config>('state')
      .then((data) => {
        if (ok) setConfig(data)
      })
      .catch((e) => {
        if (ok) setError(errorText(e))
      })
    return () => {
      ok = false
    }
  }, [])
  if (!config)
    return (
      <div className="startup">
        <img src={import.meta.env.BASE_URL + 'aeris.svg'} alt="Aeris" />
        {error ? (
          <>
            <p>{error}</p>
            <button className="btn" onClick={load}>
              <RefreshCw />
              重新连接
            </button>
          </>
        ) : (
          <Spinner size={21} />
        )}
      </div>
    )
  return <Shell config={config} sync={setConfig} />
}
function fromHash(): Page {
  const name = location.hash.slice(1)
  return ['history', 'models', 'mcp', 'settings', 'download'].includes(name)
    ? (name as Page)
    : 'assistant'
}
function Shell({ config, sync }: { config: Config; sync: (c: Config) => void }) {
  const pages = config.platform === 'pages'
  const [page, setPage] = useState<Page>(() => (pages ? fromHash() : 'assistant'))
  useEffect(() => {
    if (!pages) return
    const back = () => {
      setPage(fromHash())
      toggleMobile(false)
      setEditor(undefined)
      setShortcut(undefined)
    }
    window.addEventListener('hashchange', back)
    return () => window.removeEventListener('hashchange', back)
  }, [pages])
  const [collapsed, setCollapsed] = useState(() => loadLocal('collapsed', false))
  const [mobileOpen, toggleMobile] = useState(false)
  const [toast, setToast] = useState<{ text: string; type: string }>()
  const [editor, setEditor] = useState<{ model?: Model }>()
  const [shortcut, setShortcut] = useState<{ s?: Shortcut }>()
  const [settings, setSettings] = useState<Settings>(() => ({
    ...defaultSettings,
    ...loadLocal('settings', {}),
  }))
  const [history, setHistory] = useState<Conversation[]>(() => loadLocal('history', []))
  const [shortcuts, setShortcuts] = useState<Shortcut[]>(() => loadLocal('shortcuts', presets))
  const timer = useRef(0)
  const notify: NoticeFn = (text, type = 'info') => {
    clearTimeout(timer.current)
    setToast({ text, type })
    timer.current = window.setTimeout(() => setToast(undefined), type === 'error' ? 6200 : 3300)
  }
  function change(patch: Partial<Settings>) {
    const next = { ...settings, ...patch }
    setSettings(next)
    saveLocal('settings', next)
  }
  function navigate(to: Page) {
    if (a.compact && to !== 'assistant') a.changeCompact(false)
    toggleMobile(false)
    if (pages && to !== fromHash())
      window.history.pushState(null, '', to === 'assistant' ? location.pathname : '#' + to)
    setPage(to)
  }
  function storeHistory(items: Conversation[]) {
    const list = items.slice(0, 100)
    while (list.length > 1 && JSON.stringify(list).length > 1_850_000) list.pop()
    setHistory(list)
    if (!saveLocal('history', list)) notify('设备存储空间不足，部分记录可能无法保留。', 'error')
  }
  function save(c: Conversation) {
    if (!settings.remember || loadLocal<Partial<Settings>>('settings', {}).remember === false) return
    const item = {
      ...c,
      messages: c.messages
        .slice(-100)
        .map(({ id, role, content, model, attachment, spoken, stopped, error, localCommand }) => ({
          id,
          role,
          content,
          model,
          attachment,
          spoken,
          localCommand,
          stopped,
          error,
        })),
    }
    storeHistory([item, ...history.filter((h) => h.id !== c.id)])
  }
  const controls = { config, sync, notify }
  const a = useAssistant({
    ...controls,
    settings,
    change,
    visible: page === 'assistant',
    showWorkspace: () => navigate('assistant'),
    edit: (m) => setEditor({ model: m }),
    save,
    goVoice: () => navigate('settings'),
  })
  async function select(m: Model) {
    if (a.busy || a.voice !== 'off' || a.hands) {
      notify('请在当前任务或语音对话结束后切换模型。')
      return
    }
    if (!m.ready) {
      setEditor({ model: m })
      return
    }
    if (config.active === m.id) return
    try {
      const cfg = await api<Config>('models/active', { id: m.id })
      sync(cfg)
      if (a.mode === 'act' && (!m.vision || !m.tools)) a.setMode('guide')
      notify('已切换到 ' + m.name, 'ok')
    } catch (e) {
      notify(errorText(e), 'error')
    }
  }
  function updateShortcuts(list: Shortcut[]) {
    setShortcuts(list)
    saveLocal('shortcuts', list)
    setShortcut(undefined)
  }
  const clearHistory = () => {
    storeHistory([])
    a.open()
  }
  async function resetAll() {
    try {
      const state = await api<Config>('reset', { confirm: true })
      sync(state)
      clearHistory()
      setSettings(defaultSettings)
      setShortcuts(presets)
      setCollapsed(false)
      for (const k of ['history', 'settings', 'shortcuts', 'collapsed'])
        localStorage.removeItem(storageName(k))
      notify('应用数据已清除', 'ok')
      navigate('assistant')
    } catch (e) {
      notify(errorText(e), 'error')
    }
  }
  function newSession() {
    a.open()
    navigate('assistant')
  }
  const activeCfg = { settings, change }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') toggleMobile(false)
      if (
        (e.ctrlKey || e.metaKey) &&
        e.shiftKey &&
        e.key.toLowerCase() === 'o' &&
        !document.querySelector('dialog[open]')
      ) {
        e.preventDefault()
        newSession()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  return (
    <div
      className={
        'shell ' +
        (collapsed ? 'collapsed ' : '') +
        (mobileOpen ? 'drawer-open ' : '') +
        (a.compact ? 'floating' : '')
      }
    >
      {mobileOpen && (
        <button className="scrim" aria-label="关闭侧栏" onClick={() => toggleMobile(false)} />
      )}
      {!a.compact && (
        <aside className="rail">
          <header className="brand-row">
            <button className="wordmark" aria-label="Aeris 主页" onClick={() => navigate('assistant')}>
              <img alt="" src={import.meta.env.BASE_URL + 'aeris.svg'} />
              <span>Aeris</span>
            </button>
            <IconButton
              label={collapsed ? '展开侧栏' : '收起侧栏'}
              className="rail-toggle"
              onClick={() => {
                setCollapsed(!collapsed)
                saveLocal('collapsed', !collapsed)
              }}
            >
              <PanelLeft />
            </IconButton>
            <IconButton label="关闭菜单" className="mobile-only" onClick={() => toggleMobile(false)}>
              <X />
            </IconButton>
          </header>
          <nav>
            {nav.map(({ id, title, Icon }) => (
              <button
                key={id}
                title={title}
                aria-label={title}
                aria-current={page === id ? 'page' : undefined}
                className={'nav-item ' + (page === id ? 'selected' : '')}
                onClick={() => navigate(id)}
              >
                <Icon size={19} />
                <span className="rail-text">{title}</span>
              </button>
            ))}
          </nav>
          <div className="rail-divider" />
          <div className="short-title">
            <span className="rail-text">快捷指令</span>
            <IconButton label="新建快捷指令" onClick={() => setShortcut({})}>
              <Plus />
            </IconButton>
          </div>
          <div className="shortcuts custom-scroll">
            {shortcuts.map((s) => {
              const Icon = shortcutIcons[s.icon] || Sparkles
              return (
                <div className="shortcut" key={s.id}>
                  <button
                    title={s.name}
                    aria-label={s.name}
                    onClick={() => {
                      navigate('assistant')
                      void a.shortcut(s)
                    }}
                  >
                    <Icon size={17} />
                    <span className="rail-text">{s.name}</span>
                  </button>
                  <IconButton label={'编辑' + s.name} onClick={() => setShortcut({ s })}>
                    <Pencil />
                  </IconButton>
                </div>
              )
            })}
          </div>
          <div className="rail-bottom">
            {!config.desktop && (
              <button
                className={'nav-item ' + (page === 'download' ? 'selected' : '')}
                title={pages ? '下载与源码' : '下载桌面版'}
                aria-label={pages ? '下载与源码' : '下载桌面版'}
                onClick={() => navigate('download')}
              >
                <MonitorDown />
                <span className="rail-text">{pages ? '下载与源码' : '下载桌面版'}</span>
              </button>
            )}
            <button
              className={'nav-item ' + (page === 'settings' ? 'selected' : '')}
              title="设置"
              aria-label="设置"
              onClick={() => navigate('settings')}
            >
              <Cog />
              <span className="rail-text">设置</span>
            </button>
          </div>
        </aside>
      )}
      <main>
        <div className="work-host" hidden={page !== 'assistant'}>
          <Workbench
            assistant={a}
            config={config}
            settings={settings}
            notify={notify}
            select={select}
            manage={() => navigate('models')}
            showMcp={() => navigate('mcp')}
            download={() => navigate('download')}
            volume={() => {
              if (settings.readAloud) a.stopSpeaking()
              change({ readAloud: !settings.readAloud })
              notify(settings.readAloud ? '已关闭自动朗读' : '语音对话将自动朗读回复')
            }}
            showMenu={() => toggleMobile(true)}
          />
        </div>
        {page !== 'assistant' && (
          <div className="pages custom-scroll" key={page}>
            <header className="mobile-page-bar">
              <IconButton label="打开菜单" onClick={() => toggleMobile(true)}>
                <Menu />
              </IconButton>
              <span className="mobile-brand">
                <img alt="" src={import.meta.env.BASE_URL + 'aeris.svg'} width="20" height="20" />
                Aeris
              </span>
              <IconButton label="返回助手" onClick={() => navigate('assistant')}>
                <AudioLines />
              </IconButton>
            </header>
            {page === 'history' ? (
              <HistoryPage
                items={history}
                update={(items) => {
                  storeHistory(items)
                  a.syncHistory(items)
                }}
                open={(c) => {
                  a.open(c)
                  navigate('assistant')
                }}
                newSession={newSession}
                remember={settings.remember}
              />
            ) : page === 'models' ? (
              <Models {...controls} edit={(m) => setEditor({ model: m })} select={select} />
            ) : page === 'mcp' ? (
              <McpPage
                {...controls}
                instant={a.mode === 'instant'}
                openSettings={() => navigate('settings')}
              />
            ) : page === 'download' ? (
              <Downloads config={config} />
            ) : (
              <SettingsPage
                {...controls}
                {...activeCfg}
                resetAll={resetAll}
                eraseHistory={clearHistory}
              />
            )}
          </div>
        )}
      </main>
      {editor && <ModelEditor {...controls} model={editor.model} close={() => setEditor(undefined)} />}
      {shortcut && (
        <ShortcutDialog
          initial={shortcut.s}
          close={() => setShortcut(undefined)}
          remove={(s) => updateShortcuts(shortcuts.filter((item) => item.id !== s.id))}
          save={(s) =>
            updateShortcuts(
              shortcut.s ? shortcuts.map((item) => (item.id === s.id ? s : item)) : [...shortcuts, s],
            )
          }
        />
      )}
      {toast && (
        <div role="status" className={'toast ' + toast.type}>
          {toast.type === 'ok' ? <Check /> : toast.type === 'error' ? <CircleAlert /> : null}
          <span>{toast.text}</span>
          <IconButton label="关闭提示" onClick={() => setToast(undefined)}>
            <X />
          </IconButton>
        </div>
      )}
    </div>
  )
}
