import { useEffect, useState } from 'react'
import {
  ArrowDownToLine,
  BookOpen,
  ChevronRight,
  CircleAlert,
  Code2,
  Copy,
  Download,
  FileText,
  Globe2,
  ExternalLink,
  History as HistoryIcon,
  Info,
  Laptop,
  MessageSquare,
  Mic,
  Monitor,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  Settings2,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react'
import { api, copyText, errorText } from './api'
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
  SettingLine,
  Spinner,
  Toggle,
} from './ui'
import type { Config, ControlProps, Conversation, Settings, Speech, Voice } from './types'
import { say } from './media'

export const speechLabel: Record<Speech, string> = {
  auto: '自动选择',
  deepseek: 'DeepSeek 语音识别',
  openai: 'OpenAI Whisper',
  custom: 'Whisper 兼容服务',
  device: '内置语音识别',
  browser: '浏览器语音识别',
}
function SpeechEditor({ config, sync, close, notify }: ControlProps & { close: () => void }) {
  const [v, set] = useState<Voice>(config.voice)
  const [key, setKey] = useState('')
  const [clear, setClear] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const hasKey = v.hasKey && v.kind === config.voice.kind && v.base === config.voice.base && !clear
  async function save() {
    setBusy(true)
    try {
      const payload = {
        kind: v.kind,
        key: clear ? '' : key.trim() || undefined,
        language: v.language,
        model: v.model || 'whisper-1',
        base: v.base,
      }
      const state = await api<Config>('voice', payload)
      sync(state)
      close()
      notify(
        state.voice.ready ? '语音设置已保存' : '请补充语音识别密钥。',
        state.voice.ready ? 'ok' : 'info',
      )
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog
      title="语音识别"
      close={close}
      footer={
        <>
          <button className="btn" onClick={close}>
            取消
          </button>
          <button
            className="btn primary"
            onClick={save}
            disabled={busy || (v.kind === 'custom' && !v.base)}
          >
            {busy && <Spinner />}保存
          </button>
        </>
      }
    >
      <Field label="识别服务">
        <Select
          label="识别服务"
          value={v.kind}
          onChange={(kind) => {
            set({ ...v, kind: kind as Speech })
            setKey('')
            setClear(false)
            setError('')
          }}
        >
          {Object.entries(speechLabel)
            .filter(([k]) => !(k === 'device' && !v.device) && !(k === 'browser' && config.desktop))
            .map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
        </Select>
      </Field>
      {v.kind === 'auto' && (
        <p className="support">
          {v.device
            ? config.local
              ? '使用 SenseVoiceSmall 在本机转写。打开应用的指令在本机处理，其他对话文字会发送给所选模型。'
              : '在预览服务器上使用 SenseVoiceSmall 转写录音，不发送给第三方语音服务。'
            : '依次使用已配置的 DeepSeek、OpenAI 语音接口或浏览器语音识别。外部语音服务可能产生费用。'}
        </p>
      )}
      {v.kind === 'device' && (
        <p className="support">
          {config.local ? '在本机离线转写' : '在预览服务器转写'}
          ，支持普通话、英语、粤语、日语和韩语。使用阿里巴巴 FunASR 团队的 SenseVoiceSmall 模型。
        </p>
      )}
      {v.kind === 'browser' && (
        <p className="support">
          使用浏览器提供的语音服务，音频可能由浏览器服务商处理。部分浏览器不支持此功能。
        </p>
      )}
      {v.kind === 'custom' && (
        <>
          <Field label="API 地址" help="请求将发送到此地址下的 /audio/transcriptions。">
            <input
              aria-label="语音 API 地址"
              value={v.base || ''}
              onChange={(e) => {
                set({ ...v, base: e.target.value })
                setKey('')
              }}
              placeholder="https://example.com/v1"
            />
          </Field>
          <Field label="模型 ID">
            <input
              aria-label="语音模型"
              value={v.model || ''}
              onChange={(e) => set({ ...v, model: e.target.value })}
              placeholder="whisper-1"
            />
          </Field>
        </>
      )}
      {['deepseek', 'openai', 'custom'].includes(v.kind) && (
        <Field
          label="API Key"
          help={
            clear
              ? '保存后移除当前独立密钥。'
              : v.kind === 'custom'
                ? '可留空，适用于无密钥的本地服务。'
                : '留空时使用模型管理中该服务商的密钥。录音将发送到官方语音接口，可能产生费用。'
          }
        >
          <div className="inline-form">
            <Password
              value={key}
              onChange={(value) => {
                setKey(value)
                setClear(false)
              }}
              placeholder={
                hasKey
                  ? config.platform === 'pages'
                    ? '本页已配置，留空保持原值'
                    : '已加密保存，留空保持原值'
                  : '填写独立的语音识别密钥'
              }
            />
            {hasKey && (
              <IconButton
                label="移除独立密钥"
                onClick={() => {
                  setKey('')
                  setClear(true)
                }}
              >
                <Trash2 />
              </IconButton>
            )}
          </div>
        </Field>
      )}
      {['openai', 'custom', 'browser'].includes(v.kind) && (
        <Field label="识别语言">
          <Select label="识别语言" value={v.language} onChange={(language) => set({ ...v, language })}>
            <option value="auto">{v.kind === 'browser' ? '默认（普通话）' : '自动检测'}</option>
            <option value="zh">普通话</option>
            <option value="en">英语</option>
            <option value="yue">粤语</option>
            <option value="ja">日语</option>
            <option value="ko">韩语</option>
          </Select>
        </Field>
      )}
      {error && <Notice status={{ text: error, error: true }} />}
    </Dialog>
  )
}
export function SettingsPage({
  settings,
  change,
  eraseHistory,
  resetAll,
  ...props
}: ControlProps & {
  settings: Settings
  change: (patch: Partial<Settings>) => void
  eraseHistory: () => void
  resetAll: () => void
}) {
  const { config, sync, notify } = props
  const [voice, setVoice] = useState(false)
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  const [test, setTest] = useState(false)
  const [confirm, setConfirm] = useState<'forget' | 'history' | 'all' | null>(null)
  const caps = config.capabilities
  const bridge = caps?.bridge
  const snippet = JSON.stringify(
    { mcpServers: { aeris: { command: caps?.command, args: caps?.args } } },
    null,
    2,
  )
  useEffect(() => {
    const synth = window.speechSynthesis
    const update = () => setVoices((synth?.getVoices() || []).filter((v) => v.localService))
    update()
    synth?.addEventListener('voiceschanged', update)
    return () => {
      synth?.removeEventListener('voiceschanged', update)
      synth?.cancel()
    }
  }, [])
  function preview() {
    if (test) {
      window.speechSynthesis?.cancel()
      setTest(false)
      return
    }
    if (!voices.length) {
      notify('此设备未提供本地朗读声音，请在系统设置中安装语音包。', 'info')
      return
    }
    setTest(true)
    say('你好，我是 Aeris。这是当前的朗读声音。', settings, () => setTest(false))
  }
  const toggleBridge = async (enabled: boolean) => {
    try {
      sync(await api('bridge', { enabled }))
    } catch (e) {
      notify(errorText(e), 'error')
    }
  }
  return (
    <div className="sub-page settings-page">
      <PageTitle title="设置" description="调整语音、交互方式与隐私偏好。" />
      <h2 className="group-title">
        <Mic />
        语音与朗读
      </h2>
      <div className="switch-group">
        <SettingLine
          title="语音识别"
          detail={
            !config.voice.ready
              ? '需要补充密钥'
              : config.voice.kind === 'auto'
                ? '自动 · ' + speechLabel[config.voice.resolved]
                : speechLabel[config.voice.resolved]
          }
        >
          <button className="btn small" onClick={() => setVoice(true)}>
            配置
            <ChevronRight />
          </button>
        </SettingLine>
        {config.desktop && (
          <SettingLine
            title="快速执行"
            detail="直接执行你发出的操作指令，包括点击、输入、搜索和已启用的 MCP 工具。键盘指令发给切换到 Aeris 前的窗口。连续对话中，本机操作完成后立即继续听。"
          >
            <Toggle
              label="快速执行"
              on={settings.operationMode === 'instant'}
              change={(enabled) => change({ operationMode: enabled ? 'instant' : 'guide' })}
            />
          </SettingLine>
        )}
        <SettingLine title="说完自动发送" detail="关闭后先检查转写文字。连续对话始终自动发送。">
          <Toggle
            label="说完自动发送"
            on={settings.autoSend}
            change={(autoSend) => change({ autoSend })}
          />
        </SettingLine>
        {config.desktop && (
          <SettingLine
            title="直接打开应用"
            detail="直接启动应用。快速执行时也会用默认浏览器打开网站、搜索关键词，中文搜索默认使用百度。"
          >
            <Toggle
              label="直接打开应用"
              on={settings.directLaunch}
              change={(directLaunch) => change({ directLaunch })}
            />
          </SettingLine>
        )}
        <SettingLine title="自动朗读语音回复" detail="使用系统语音朗读由麦克风发起的对话。">
          <Toggle
            label="自动朗读语音回复"
            on={settings.readAloud}
            change={(readAloud) => change({ readAloud })}
          />
        </SettingLine>
        <SettingLine title="朗读声音">
          <div className="inline-form fit">
            <Select
              label="朗读声音"
              value={settings.voiceName}
              onChange={(voiceName) => change({ voiceName })}
            >
              <option value="">系统默认</option>
              {voices.map((v, i) => (
                <option key={i} value={v.name}>
                  {v.name} · {v.lang}
                </option>
              ))}
            </Select>
            <IconButton label="试听声音" onClick={preview}>
              {test ? <Pause /> : <Play />}
            </IconButton>
          </div>
        </SettingLine>
        <SettingLine title="朗读速度">
          <div className="inline-form fit">
            <input
              aria-label="朗读速度"
              type="range"
              value={settings.rate}
              step=".1"
              min=".6"
              max="1.8"
              onChange={(e) => change({ rate: Number(e.target.value) })}
            />
            <span>{settings.rate.toFixed(1)}×</span>
          </div>
        </SettingLine>
      </div>
      <h2 className="group-title">
        <SlidersHorizontal />
        助手偏好
      </h2>
      <div className="switch-group">
        <SettingLine title="动态声波" detail="根据声音和会话状态改变动画。">
          <Toggle
            label="动态声波"
            on={settings.animations}
            change={(animations) => change({ animations })}
          />
        </SettingLine>
        <div className="instruction-input">
          <Field label="自定义指令" optional={settings.instruction.length + '/2000'}>
            <textarea
              rows={3}
              maxLength={2000}
              aria-label="自定义指令"
              placeholder="例如，回答时先给结论，再用中文分步骤解释。"
              value={settings.instruction}
              onChange={(e) => change({ instruction: e.target.value })}
            />
          </Field>
        </div>
      </div>
      <h2 className="group-title">
        <Settings2 />
        快捷键
      </h2>
      <div className="switch-group">
        <SettingLine title="按住说话" detail="光标在输入框以外时生效。">
          <kbd>Space</kbd>
        </SettingLine>
        <SettingLine title="停止当前任务">
          <kbd>Esc</kbd>
        </SettingLine>
        {config.desktop && (
          <>
            <SettingLine
              title="全局唤起语音"
              detail={!caps?.hotkey ? '快捷键注册失败，可能已被其他程序占用。' : undefined}
            >
              <kbd>{config.platform === 'darwin' ? '⌘' : 'Ctrl'} + Shift + Space</kbd>
            </SettingLine>
            <SettingLine
              title="紧急停止并关闭共享"
              detail={!caps?.emergency ? '快捷键被占用，请在窗口内按 Esc。' : undefined}
            >
              <kbd>{config.platform === 'darwin' ? '⌘' : 'Ctrl'} + Shift + X</kbd>
            </SettingLine>
          </>
        )}
      </div>
      {config.desktop && (
        <>
          <h2 className="group-title">
            <McpIcon />
            对外提供 MCP 服务
          </h2>
          <div className="switch-group">
            <SettingLine
              title="允许其他应用调用 Aeris"
              detail="仅本机可用，重启后自动关闭。每项请求都需要你在桌面上确认。"
            >
              <Toggle label="允许其他应用调用 Aeris" on={!!bridge} change={toggleBridge} />
            </SettingLine>
            {bridge && (
              <div className="instruction-input">
                <pre className="code-block">{snippet}</pre>
                <button
                  className="link-btn"
                  onClick={() =>
                    copyText(snippet)
                      .then(() => notify('配置已复制', 'ok'))
                      .catch((e) => notify(errorText(e), 'error'))
                  }
                >
                  <Copy size={15} />
                  复制 MCP 配置
                </button>
              </div>
            )}
          </div>
        </>
      )}
      <h2 className="group-title">
        <HistoryIcon />
        数据与隐私
      </h2>
      <div className="switch-group">
        <SettingLine
          title="保存会话记录"
          detail="只在此设备保存文字对话。截图、音频和工具参数不单独存档。"
        >
          <Toggle
            label="保存会话记录"
            on={settings.remember}
            change={(on) => (on ? change({ remember: true }) : setConfirm('forget'))}
          />
        </SettingLine>
        <SettingLine title="清空会话记录">
          <button className="btn small" onClick={() => setConfirm('history')}>
            清空
          </button>
        </SettingLine>
        <SettingLine title="清除所有数据" detail="移除当前应用的会话、服务配置与密钥。">
          <button className="btn small red" onClick={() => setConfirm('all')}>
            清除数据
          </button>
        </SettingLine>
      </div>
      <p className="footnote">
        Aeris 1.2.0 ·{' '}
        {config.desktop
          ? '桌面版'
          : config.local
            ? '本地网页版'
            : config.platform === 'pages'
              ? '独立网页版 · 配置和凭据只在当前页面有效'
              : '云端预览版'}
      </p>
      {voice && <SpeechEditor {...props} close={() => setVoice(false)} />}
      {confirm && (
        <Confirm
          title={
            confirm === 'all'
              ? '清除所有数据？'
              : confirm === 'forget'
                ? '停止保存并清空历史？'
                : '清空会话记录？'
          }
          detail={
            confirm === 'all'
              ? '所有会话、自定义指令、模型密钥及 MCP 配置将被移除，无法恢复。'
              : '会话记录和当前对话将被清除，无法恢复。'
          }
          confirm="确认清除"
          close={() => setConfirm(null)}
          accept={() => {
            if (confirm === 'all') resetAll()
            else {
              eraseHistory()
              if (confirm === 'forget') change({ remember: false })
            }
            setConfirm(null)
          }}
        />
      )}
    </div>
  )
}
function timeLabel(timestamp: number) {
  const date = new Date(timestamp)
  return date.toDateString() === new Date().toDateString()
    ? date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' })
}
export function HistoryPage({
  items,
  update,
  open,
  newSession,
  remember,
}: {
  items: Conversation[]
  update: (items: Conversation[]) => void
  open: (c: Conversation) => void
  newSession: () => void
  remember: boolean
}) {
  const [query, setQuery] = useState('')
  const [removing, setRemoving] = useState<Conversation>()
  const [editing, setEditing] = useState<Conversation>()
  const q = query.trim().toLowerCase()
  const visible = items.filter(
    (c) =>
      c.title.toLowerCase().includes(q) || c.messages.some((m) => m.content.toLowerCase().includes(q)),
  )
  function exportItem(c: Conversation) {
    const text =
      '# ' +
      c.title +
      '\n\n' +
      c.messages
        .map((m) => '## ' + (m.role === 'user' ? '你' : m.model || 'Aeris') + '\n\n' + m.content)
        .join('\n\n')
    const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = c.title.replace(/[\\/:*?"<>|]/g, '-').slice(0, 40) + '.md'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <div className="sub-page">
      <PageTitle
        title="会话记录"
        description={
          remember ? '保存在当前设备上，可随时继续对话。' : '会话保存已关闭，可在设置中重新开启。'
        }
      >
        <button className="btn primary" onClick={newSession}>
          <Plus />
          新建会话
        </button>
      </PageTitle>
      <div className="search">
        <Search size={18} />
        <input
          type="search"
          aria-label="搜索会话"
          placeholder="搜索标题或会话内容"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      {visible.length === 0 ? (
        <div className="empty">
          <div>
            <MessageSquare />
          </div>
          <h3>{q ? '没有匹配的会话' : '还没有会话'}</h3>
          <p>{q ? '试试其他关键词。' : '开始一次语音或文字对话，记录会显示在这里。'}</p>
        </div>
      ) : (
        <div className="record-list">
          {visible.map((c) => (
            <article className="record history-row" key={c.id}>
              <button className="history-open flex-1" onClick={() => open(c)}>
                <MessageSquare size={18} />
                <div className="clip flex-1">
                  <h3>{c.title}</h3>
                  <p>{c.messages.at(-1)?.content || '继续会话'}</p>
                </div>
              </button>
              <time>{timeLabel(c.updated)}</time>
              <div className="row-actions">
                <IconButton label="重命名" onClick={() => setEditing(c)}>
                  <Pencil />
                </IconButton>
                <IconButton label="导出 Markdown" onClick={() => exportItem(c)}>
                  <Download />
                </IconButton>
                <IconButton label="删除会话" onClick={() => setRemoving(c)}>
                  <Trash2 />
                </IconButton>
              </div>
            </article>
          ))}
        </div>
      )}
      {removing && (
        <Confirm
          title="删除这条会话？"
          detail={removing.title}
          close={() => setRemoving(undefined)}
          accept={() => {
            update(items.filter((c) => c.id !== removing.id))
            setRemoving(undefined)
          }}
        />
      )}
      {editing && (
        <Dialog
          title="重命名会话"
          close={() => setEditing(undefined)}
          footer={
            <>
              <button className="btn" onClick={() => setEditing(undefined)}>
                取消
              </button>
              <button
                className="btn primary"
                disabled={!editing.title.trim()}
                onClick={() => {
                  update(items.map((c) => (c.id === editing.id ? editing : c)))
                  setEditing(undefined)
                }}
              >
                保存
              </button>
            </>
          }
        >
          <Field label="会话标题">
            <input
              aria-label="会话标题"
              maxLength={100}
              value={editing.title}
              onChange={(e) => setEditing({ ...editing, title: e.target.value })}
            />
          </Field>
        </Dialog>
      )}
    </div>
  )
}
export function Downloads({ config }: { config: Config }) {
  const pages = config.platform === 'pages'
  const upgrade = pages && config.downloads.some((item) => item.upgrade)
  const order = ['Windows-x64', 'Windows-arm64', 'macOS-arm64', 'macOS-x64', '-Web', 'Source', 'SHA256']
  const rank = (name: string) => order.findIndex((item) => name.includes(item))
  return (
    <div className="sub-page">
      <PageTitle
        title={pages ? '下载 Aeris' : '下载桌面版'}
        description={
          upgrade
            ? '选择电脑版本，用 1.0.0 或 1.1.0 原包生成 1.2.0 安装包。没有原包也可以在下一步下载。'
            : pages
              ? '获取 Windows、macOS 桌面版、可独立部署的网页版及完整源码。'
              : '在 Windows 和 macOS 上用全局快捷键唤起助手，直接执行语音和文字指令。'
        }
      >
        {pages && (
          <a
            className="btn small"
            target="_blank"
            rel="noopener noreferrer"
            href={
              upgrade
                ? 'https://github.com/impulseeee/mydive/tree/v1.2.0'
                : 'https://github.com/impulseeee/mydive/releases/tag/v1.2.0'
            }
          >
            v1.2.0 <ExternalLink />
          </a>
        )}
      </PageTitle>
      <div className="record-list">
        {[...config.downloads]
          .sort((a, b) => rank(a.name) - rank(b.name))
          .map((d) => {
            const windows = d.name.includes('Windows'),
              mac = d.name.includes('macOS'),
              source = d.name.includes('Source'),
              web = d.name.includes('-Web')
            const label = windows
              ? 'Windows · ' + (d.name.includes('arm64') ? 'ARM64' : 'x64')
              : mac
                ? 'macOS · ' + (d.name.includes('arm64') ? 'Apple 芯片' : 'Intel 芯片')
                : web
                  ? '独立网页版'
                  : source
                    ? '完整源码与使用说明'
                    : 'SHA-256 校验值'
            return (
              <a
                key={d.name}
                className="record download-item"
                href={d.url}
                download={d.upgrade ? undefined : true}
                target={pages ? '_blank' : undefined}
                rel="noopener noreferrer"
              >
                <span className="service-icon">
                  {windows ? (
                    <Monitor />
                  ) : mac ? (
                    <Laptop />
                  ) : web ? (
                    <Globe2 />
                  ) : source ? (
                    <Code2 />
                  ) : (
                    <FileText />
                  )}
                </span>
                <div className="record-info">
                  <h3>{label}</h3>
                  <p>
                    <span className="download-name">{d.name}</span>
                    <span className="download-format">
                      {d.name.endsWith('.zip') ? 'ZIP' : 'TXT'}
                    </span> ·{' '}
                    {!d.size
                      ? upgrade
                        ? 'GitHub Pages'
                        : 'GitHub Releases'
                      : d.size > 1048576
                        ? (d.size / 1048576).toFixed(1) + ' MiB'
                        : Math.ceil(d.size / 1024) + ' KiB'}
                  </p>
                </div>
                <span className="btn small">
                  <ArrowDownToLine />
                  {d.upgrade ? '获取新版' : '下载'}
                </span>
              </a>
            )
          })}
      </div>
      {!config.downloads.length && (
        <div className="caption">
          <BookOpen />
          <p>当前从源码运行。在项目目录中执行 npm run build，再执行 npm run desktop 即可启动桌面版。</p>
        </div>
      )}
      {!!config.downloads.length && (
        <div className="caption">
          <Laptop />
          <p>
            Windows 在「设置 → 系统 → 系统信息」查看处理器类型，Intel 和 AMD 电脑选 x64。Mac
            在「关于本机」查看芯片，M 系列选 Apple 芯片版。
          </p>
        </div>
      )}
      <div className="caption">
        <CircleAlert />
        <p>
          桌面构建未经开发者证书签名或 Apple
          公证，首次运行时系统可能提示安全警告。请核对包来源和校验值。也可以根据源码中的 README
          在本机构建。
        </p>
      </div>
      <div className="caption">
        <Info />
        <p>
          解压后打开
          Aeris。仅在使用时授予麦克风、录屏和辅助功能权限。说「打开浏览器」无需配置模型。桌面版与网页版的密钥和会话相互独立。
        </p>
      </div>
    </div>
  )
}
