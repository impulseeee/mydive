import { useEffect, useRef, useState } from 'react'
import {
  ArrowUp,
  Check,
  ChevronDown,
  Expand,
  FileText,
  Headphones,
  ImageUp,
  Maximize,
  Menu,
  Mic,
  Minimize,
  Monitor,
  MonitorUp,
  PictureInPicture2,
  Plus,
  ShieldCheck,
  Zap,
  Square,
  SquarePen,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { fileTypes } from './media'
import { ModelPicker } from './Models'
import { Orb } from './Orb'
import { Thread } from './Conversation'
import { IconButton, McpIcon, Spinner, Toggle, useOutside } from './ui'
import type { Assistant } from './useAssistant'
import type { Config, Model, NoticeFn, Settings } from './types'

type WorkProps = {
  assistant: Assistant
  config: Config
  settings: Settings
  notify: NoticeFn
  select: (m: Model) => void
  manage: () => void
  showMcp: () => void
  download: () => void
  volume: () => void
  showMenu: () => void
}
function ModePicker({
  assistant: a,
  config,
  download,
}: Pick<WorkProps, 'assistant' | 'config' | 'download'>) {
  const [open, toggle] = useState(false)
  const ref = useOutside<HTMLDivElement>(open, () => toggle(false))
  const instant = config.desktop && a.mode === 'instant'
  const guide = !instant && (a.mode === 'guide' || !a.active.vision || !a.active.tools)
  return (
    <div className="mode-picker" ref={ref}>
      <button
        className={'mode-btn ' + (instant ? 'instant' : guide ? '' : 'act')}
        aria-expanded={open}
        onClick={() => toggle(!open)}
        title={instant ? '快速执行 · 直接运行操作指令，按 Esc 停止' : '屏幕操作模式'}
      >
        {instant ? <Zap size={16} /> : <ShieldCheck size={17} />}
        <span>
          {instant ? '快速执行' : guide ? (config.desktop ? '屏幕指引' : '仅指引') : '确认后操作'}
        </span>
        <ChevronDown size={14} />
      </button>
      {open && (
        <div className="popover mode-options">
          <div className="popover-title">操作模式</div>
          {config.desktop && (
            <button
              disabled={a.busy || a.voice !== 'off' || a.hands}
              onClick={() => {
                a.setMode('instant')
                toggle(false)
              }}
            >
              <div className="flex-1">
                <strong>快速执行</strong>
                <small>直接执行本机指令和已启用的工具。共享屏幕后可由视觉模型操作。按 Esc 停止。</small>
              </div>
              {instant && <Check className="accent" size={16} />}
            </button>
          )}
          <button
            disabled={a.busy || a.voice !== 'off' || a.hands}
            onClick={() => {
              a.setMode('guide')
              toggle(false)
            }}
          >
            <div className="flex-1">
              <strong>{config.desktop ? '屏幕指引' : '仅指引'}</strong>
              <small>分析画面并标出目标位置，由你操作。</small>
            </div>
            {guide && <Check className="accent" size={16} />}
          </button>
          <button
            disabled={a.busy || a.voice !== 'off' || a.hands}
            onClick={() => {
              toggle(false)
              if (!config.desktop) download()
              else if (!a.active.vision || !a.active.tools) download()
              else a.setMode('act')
            }}
          >
            <div className="flex-1">
              <strong>确认后操作</strong>
              <small>
                {!config.desktop
                  ? '使用桌面版来点击、输入和滚动。'
                  : !a.active.vision || !a.active.tools
                    ? '请选择支持视觉输入和工具调用的模型。'
                    : '共享主屏幕后，每一步操作均需你确认。'}
              </small>
            </div>
            {!instant && !guide && <Check className="accent" size={16} />}
          </button>
        </div>
      )}
    </div>
  )
}
function Topbar(props: WorkProps) {
  const { assistant: a, config, settings, showMenu, select, manage, volume, notify } = props
  const [fullscreen, setFullscreen] = useState(false)
  useEffect(() => {
    const update = () => setFullscreen(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', update)
    return () => document.removeEventListener('fullscreenchange', update)
  }, [])
  return (
    <header className="topbar">
      <IconButton label="打开菜单" className="mobile-only" onClick={showMenu}>
        <Menu />
      </IconButton>
      <ModelPicker config={config} select={select} manage={manage} active={a.active} />
      <div className="top-actions">
        <ModePicker assistant={a} config={config} download={config.desktop ? manage : props.download} />
        <div className="divider-v" />
        <IconButton label={settings.readAloud ? '关闭自动朗读' : '开启自动朗读'} onClick={volume}>
          {settings.readAloud ? <Volume2 /> : <VolumeX />}
        </IconButton>
        {config.desktop ? (
          <IconButton label="进入悬浮模式" onClick={() => a.changeCompact(true)}>
            <PictureInPicture2 />
          </IconButton>
        ) : (
          <IconButton
            label={fullscreen ? '退出全屏' : '全屏'}
            className="full-btn"
            onClick={async () => {
              try {
                if (document.fullscreenElement) await document.exitFullscreen()
                else await document.documentElement.requestFullscreen()
              } catch {
                notify('此浏览器不支持全屏显示')
              }
            }}
          >
            {fullscreen ? <Minimize /> : <Maximize />}
          </IconButton>
        )}
        <IconButton label="新建会话" onClick={() => a.open()}>
          <SquarePen />
        </IconButton>
      </div>
    </header>
  )
}
function Stage({ assistant: a, settings, config }: Pick<WorkProps, 'assistant' | 'settings' | 'config'>) {
  const listening = a.voice === 'listening'
  const waiting = a.voice === 'recognizing' || a.voice === 'starting'
  const title = waiting
    ? a.voice === 'recognizing'
      ? '正在识别…'
      : '正在准备…'
    : listening
      ? '正在聆听…'
      : '我能帮你做什么？'
  return (
    <div className="stage">
      <div className="stage-art">
        <Orb
          state={listening ? 'listening' : waiting ? 'thinking' : 'idle'}
          energy={a.energy}
          animate={settings.animations}
        />
      </div>
      <div className="stage-copy" aria-live="polite">
        <h1>{title}</h1>
        <p>
          {listening ? (
            a.partial || (a.hands ? '说完稍停一下，我会自动回复' : '再点一次麦克风结束录音')
          ) : waiting ? (
            '按 Esc 取消'
          ) : (
            <>
              <span className="desktop-hint">
                {a.mode === 'instant' ? (
                  <>
                    按住 <kbd>Space</kbd> 说「向下滚动」或「按回车」，松开即执行
                  </>
                ) : config.desktop && settings.directLaunch ? (
                  <>
                    按住 <kbd>Space</kbd> 说「打开浏览器」，直接启动应用
                  </>
                ) : (
                  <>
                    按住 <kbd>Space</kbd> 说话，或点击麦克风开始对话
                  </>
                )}
              </span>
              <span className="touch-hint">点击麦克风，开始语音对话</span>
            </>
          )}
        </p>
      </div>
      <div className="voice-deck">
        <button
          className={'deck-control ' + (a.share ? 'selected' : '')}
          onClick={a.toggleScreen}
          aria-pressed={a.share}
        >
          <span className="round">
            <MonitorUp />
          </span>
          <span>{a.share ? '停止共享' : '共享屏幕'}</span>
        </button>
        <button
          className={'big-mic ' + (listening ? 'recording' : '')}
          aria-label={listening ? '结束录音' : waiting ? '取消录音' : '开始说话'}
          title={listening ? '结束录音' : '开始说话'}
          onClick={a.mic}
        >
          {waiting ? (
            <Spinner size={30} />
          ) : listening ? (
            <Square size={24} fill="currentColor" />
          ) : (
            <Mic />
          )}
        </button>
        <button
          className={'deck-control ' + (a.hands ? 'selected' : '')}
          aria-pressed={a.hands}
          onClick={a.toggleHands}
        >
          <span className="round">
            <Headphones />
          </span>
          <span>{a.hands ? '结束对话' : '连续对话'}</span>
        </button>
      </div>
    </div>
  )
}
function Composer({
  assistant: a,
  config,
  showMcp,
}: Pick<WorkProps, 'assistant' | 'config' | 'showMcp'>) {
  const file = useRef<HTMLInputElement>(null)
  const [toolsOpen, toggleTools] = useState(false)
  const toolsRef = useOutside<HTMLDivElement>(toolsOpen, () => toggleTools(false))
  const chat = a.session.messages.length > 0
  const voice = a.voice !== 'off'
  const count = config.servers.filter((s) => s.enabled).length
  const canSend = !!a.draft.trim() || !!a.attachment
  useEffect(() => {
    const area = a.textarea.current
    if (!area) return
    area.style.height = 'auto'
    area.style.height = Math.min(144, area.scrollHeight) + 'px'
  }, [a.draft, chat, a.compact])
  useEffect(() => {
    if (a.busy || voice) return
    const onPaste = (e: ClipboardEvent) => {
      if (document.querySelector('dialog[open]') || !a.textarea.current?.offsetWidth) return
      const f = e.clipboardData?.files[0]
      if (f) {
        e.preventDefault()
        void a.attach(f)
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  })
  const listening = a.voice === 'listening'
  return (
    <div className={'composer-area ' + (chat ? 'chat' : '')}>
      {(a.share || a.attachment || (chat && voice) || (a.hands && chat)) && (
        <div className="source-row">
          {a.share && (
            <button className="source-tag shared" onClick={a.toggleScreen} title="停止共享">
              <i />
              <Monitor size={15} />
              {a.active.vision ? '发送时附带屏幕快照' : '发送时识别屏幕文字'}
              <X size={14} />
            </button>
          )}
          {a.attachment && (
            <button className="source-tag" onClick={() => a.setAttachment(undefined)} title="移除附件">
              {a.attachment.image ? (
                <img src={a.attachment.image} alt="附件预览" />
              ) : (
                <FileText size={15} />
              )}
              <span>{a.attachment.name}</span>
              <X size={14} />
            </button>
          )}
          {chat && voice && (
            <span className="source-tag shared">
              <i />
              {listening
                ? a.partial || '正在聆听…'
                : a.voice === 'recognizing'
                  ? '正在识别…'
                  : '正在准备…'}
            </span>
          )}
          {chat && a.hands && (
            <button className="source-tag" onClick={a.toggleHands}>
              连续对话
              <X size={14} />
            </button>
          )}
        </div>
      )}
      <div className="composer">
        <input
          ref={file}
          type="file"
          hidden
          accept={fileTypes}
          onChange={(e) => {
            const f = e.currentTarget.files?.[0]
            if (f) void a.attach(f)
            e.target.value = ''
          }}
        />
        <IconButton
          className="attach"
          label="添加图片或文本文件"
          disabled={a.busy || voice}
          onClick={() => file.current?.click()}
        >
          <Plus />
        </IconButton>
        <textarea
          ref={a.textarea}
          rows={1}
          value={a.draft}
          maxLength={60000}
          onChange={(e) => a.setDraft(e.target.value)}
          aria-label="输入消息"
          placeholder={
            a.attachment
              ? '你想了解附件的哪些内容？'
              : a.share
                ? '输入关于屏幕的指令…'
                : '输入消息或指令…'
          }
          onKeyDown={(e) => {
            if (
              e.key === 'Enter' &&
              !e.nativeEvent.isComposing &&
              !e.shiftKey &&
              window.matchMedia('(pointer:fine)').matches
            ) {
              e.preventDefault()
              if (canSend && !voice) void a.send(a.draft)
            }
          }}
        />
        <div className="composer-right">
          {chat && (
            <IconButton
              label={a.share ? '停止共享' : '共享屏幕'}
              className={a.share ? 'accent' : ''}
              onClick={a.toggleScreen}
            >
              <MonitorUp />
            </IconButton>
          )}
          <div className="quick-tools" ref={toolsRef}>
            <IconButton
              label="本次会话的 MCP 工具"
              onClick={() => toggleTools(!toolsOpen)}
              className={toolsOpen ? 'active' : ''}
            >
              <McpIcon size={19} />
              {a.tools && a.active.tools && count > 0 && <i />}
            </IconButton>
            {toolsOpen && (
              <div className="popover tool-options">
                <div className="popover-title">MCP 工具</div>
                <div className="setting-line">
                  <div>
                    <strong>本次会话启用</strong>
                    <p>
                      {!a.active.tools
                        ? '当前模型未开启工具调用。'
                        : count +
                          (a.mode === 'instant'
                            ? ' 个已启用的服务，收到操作指令后直接执行。'
                            : ' 个已启用的服务，执行前需确认。')}
                    </p>
                  </div>
                  <Toggle
                    label="本次会话启用工具"
                    on={a.tools && a.active.tools}
                    disabled={!a.active.tools || a.busy}
                    change={a.setTools}
                  />
                </div>
                <button
                  onClick={() => {
                    toggleTools(false)
                    showMcp()
                  }}
                >
                  管理 MCP 工具
                </button>
              </div>
            )}
          </div>
          {chat && !a.busy && !a.speaking && !voice && !a.hands && (
            <IconButton label="连续对话" onClick={a.toggleHands}>
              <Headphones />
            </IconButton>
          )}
          {chat && !a.busy && !a.speaking && (
            <IconButton
              className={voice ? 'accent' : ''}
              label={listening ? '结束录音' : '开始说话'}
              onClick={a.mic}
            >
              {listening ? <Square fill="currentColor" /> : <Mic />}
            </IconButton>
          )}
          {a.busy || a.speaking ? (
            <button className="send enabled" title="停止" aria-label="停止" onClick={() => a.stop()}>
              <Square fill="currentColor" size={14} />
            </button>
          ) : (
            <button
              className={'send ' + (canSend && !voice ? 'enabled' : '')}
              title="发送"
              aria-label="发送"
              disabled={!canSend || voice}
              onClick={() => a.send(a.draft)}
            >
              <ArrowUp size={20} strokeWidth={2.2} />
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
export function Workbench(props: WorkProps) {
  const { assistant: a, settings, notify } = props
  const [drag, setDrag] = useState(false)
  const chat = a.session.messages.length > 0
  return (
    <div
      className={'workspace ' + (chat ? 'in-session' : '') + (a.compact ? ' compact' : '')}
      onDragOver={(e) => {
        e.preventDefault()
        if (!a.busy && e.dataTransfer.types.includes('Files')) setDrag(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrag(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDrag(false)
        if (!a.busy && e.dataTransfer.files[0]) void a.attach(e.dataTransfer.files[0])
      }}
    >
      {a.compact ? (
        <header className="compactbar">
          <img src={import.meta.env.BASE_URL + 'aeris.svg'} alt="Aeris" />
          Aeris
          <div className="flex-1" />
          <IconButton label="共享屏幕" className={a.share ? 'accent' : ''} onClick={a.toggleScreen}>
            <MonitorUp />
          </IconButton>
          <IconButton label="新建会话" onClick={() => a.open()}>
            <SquarePen />
          </IconButton>
          <IconButton label="恢复窗口" onClick={() => a.changeCompact(false)}>
            <Expand />
          </IconButton>
        </header>
      ) : (
        <Topbar {...props} />
      )}
      {chat ? (
        <Thread
          messages={a.session.messages}
          busy={a.busy}
          status={a.status}
          notify={notify}
          speaking={a.speaking}
          speak={a.speak}
          retry={a.retry}
          animate={settings.animations}
          compact={a.compact}
        />
      ) : (
        <Stage assistant={a} settings={settings} config={props.config} />
      )}
      <Composer assistant={a} config={props.config} showMcp={props.showMcp} />
      {drag && (
        <div className="drag-overlay">
          <ImageUp />
          松开以添加图片或文本文件
        </div>
      )}
    </div>
  )
}
