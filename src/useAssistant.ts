import { useEffect, useRef, useState } from 'react'
import { api, errorText, id, stream } from './api'
import { parseLaunch } from '../server/commands.mjs'
import { parseDirect, isOperation } from '../server/direct.mjs'
import {
  formatCapabilityError,
  getDisplay,
  listen,
  readFile,
  readScreen,
  locateText,
  warmTextLocator,
  say,
  type Recording,
} from './media'
import type {
  Approval,
  Attachment,
  Config,
  Conversation,
  Message,
  Model,
  NoticeFn,
  ScreenMode,
  Settings,
  Shortcut,
  StreamEvent,
} from './types'

type Props = {
  config: Config
  settings: Settings
  change: (patch: Partial<Settings>) => void
  notify: NoticeFn
  edit: (p: Model) => void
  save: (c: Conversation) => void
  visible: boolean
  showWorkspace: () => void
  goVoice: () => void
}
type Capture = Awaited<ReturnType<typeof getDisplay>>
type Phase = 'off' | 'starting' | 'listening' | 'recognizing'
const blank = (): Conversation => ({ id: id(), messages: [], title: '', updated: Date.now() })
export function useAssistant({
  config,
  settings,
  change,
  notify,
  edit,
  save,
  visible,
  showWorkspace,
  goVoice,
}: Props) {
  const active = config.profiles.find((m) => m.id === config.active) || config.profiles[0]
  const [session, setSession] = useState<Conversation>(blank)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [tools, setTools] = useState(true)
  const [attachment, setAttachment] = useState<Attachment>()
  const [share, setShare] = useState(false)
  const mode: ScreenMode = config.desktop ? settings.operationMode : 'guide'
  useEffect(() => {
    if (mode !== 'instant' || !visible) return
    const idle = setTimeout(() => void warmTextLocator().catch(() => {}), 1600)
    return () => clearTimeout(idle)
  }, [mode, visible])
  const setMode = (operationMode: ScreenMode) => change({ operationMode })
  const [voice, setVoice] = useState<Phase>('off')
  const [energy, setEnergy] = useState(0)
  const [partial, setPartial] = useState('')
  const [hands, setHands] = useState(false)
  const [speaking, setSpeaking] = useState('')
  const [compact, setCompact] = useState(false)
  const dialogOpen = () => !!document.querySelector('dialog[open]')
  const sessionRef = useRef(session)
  const textarea = useRef<HTMLTextAreaElement>(null)
  const screen = useRef<Capture | null>(null)
  const sharing = useRef(false)
  const selecting = useRef(false)
  const shareGeneration = useRef(0)
  const control = useRef<AbortController | null>(null)
  const voiceControl = useRef<AbortController | null>(null)
  const recorder = useRef<Recording | null>(null)
  const continuous = useRef(false)
  const inKey = useRef(false)
  const voiceStop = useRef<(() => void) | undefined>(undefined)
  const rearm = useRef(0)
  const latest = useRef({ voice, visible, session, busy, active, settings, hands })
  latest.current = { voice, visible, session, busy, active, settings, hands }
  const loopFn = useRef<() => void>(() => {})
  const native = config.desktop
  function update(value: Conversation) {
    sessionRef.current = value
    setSession(value)
  }
  function changeHands(v: boolean) {
    continuous.current = v
    setHands(v)
    if (!v) window.clearTimeout(rearm.current)
  }
  function stopSpeaking() {
    const stop = voiceStop.current
    voiceStop.current = undefined
    stop?.()
    setSpeaking('')
  }
  function speak(message: Message, after = () => {}) {
    const current = speaking === message.id
    stopSpeaking()
    if (current || !message.content) {
      after()
      return
    }
    if (!window.speechSynthesis || !window.speechSynthesis.getVoices().some((v) => v.localService)) {
      if (!continuous.current) notify('此设备未提供朗读声音，请在系统设置中安装语音包。', 'info')
      after()
      return
    }
    setSpeaking(message.id)
    voiceStop.current = say(message.content, latest.current.settings, () => {
      setSpeaking('')
      voiceStop.current = undefined
      after()
    })
  }
  function stopCapture() {
    shareGeneration.current++
    sharing.current = false
    setShare(false)
    screen.current?.stop()
    screen.current = null
    if (native) void api('screen/clear', {}).catch(() => {})
  }
  function stop(cancelShare = false) {
    changeHands(false)
    stopSpeaking()
    inKey.current = false
    voiceControl.current?.abort()
    voiceControl.current = null
    recorder.current = null
    setVoice('off')
    setPartial('')
    setEnergy(0)
    if (control.current) {
      control.current.abort()
      void api('stop', {}).catch(() => {})
    }
    if (cancelShare) stopCapture()
  }
  function open(c: Conversation = blank()) {
    stop(true)
    update(c)
    setDraft('')
    setAttachment(undefined)
    setStatus('')
    setTools(true)
  }
  function syncHistory(items: Conversation[]) {
    const current = items.find((c) => c.id === sessionRef.current.id)
    if (current) update({ ...sessionRef.current, title: current.title })
    else if (sessionRef.current.messages.length) open()
  }
  async function toggleScreen() {
    if (sharing.current) {
      if (control.current) stop()
      stopCapture()
      return
    }
    if (selecting.current) return
    selecting.current = true
    const generation = shareGeneration.current
    try {
      if (!native)
        screen.current = await getDisplay(() => {
          if (control.current) stop()
          stopCapture()
          notify('屏幕共享已结束')
        })
      if (generation !== shareGeneration.current || !latest.current.visible) {
        stopCapture()
        return
      }
      setAttachment(undefined)
      sharing.current = true
      setShare(true)
      notify(
        active.vision
          ? '共享已开启。只在发送指令时附上当前画面。'
          : '共享已开启。当前模型只会收到本地识别出的文字。',
        'ok',
      )
    } catch (e) {
      notify(formatCapabilityError(e, true), 'error')
    } finally {
      selecting.current = false
    }
  }
  async function attach(file: File) {
    try {
      const data = await readFile(file)
      if (sharing.current) stopCapture()
      setAttachment(data)
      textarea.current?.focus()
    } catch (e) {
      notify(errorText(e), 'error')
    }
  }
  async function shortcut(s: Shortcut) {
    if (control.current || voiceControl.current) {
      notify('请先结束当前任务或语音输入。')
      return
    }
    setDraft(s.prompt)
    if (s.screen && !sharing.current && !attachment?.image) await toggleScreen()
    window.requestAnimationFrame(() => {
      textarea.current?.focus()
      textarea.current?.setSelectionRange(s.prompt.length, s.prompt.length)
    })
  }
  function connect() {
    if (!active.ready) {
      edit(active)
      return false
    }
    return true
  }
  function nextVoice() {
    clearTimeout(rearm.current)
    if (continuous.current)
      rearm.current = window.setTimeout(
        () => {
          if (continuous.current && latest.current.visible && !dialogOpen()) loopFn.current()
        },
        mode === 'instant' ? 100 : 350,
      )
  }
  async function send(input: string, spoken = false, retry = false) {
    if (control.current || voiceControl.current) return
    const old = sessionRef.current
    const previous = old.messages.at(-2)
    const upload = retry
      ? previous?.image
        ? { name: previous.attachment || '截图', image: previous.image }
        : undefined
      : attachment
    let text = input.trim()
    if (!text && upload) text = upload.image ? '请帮我分析这张图片。' : '请总结这个文件的内容。'
    if (!text) return
    // Only newly submitted, standalone instructions can launch an app.
    // Retries, screenshot text and attachments never enter the local route.
    const started = performance.now()
    const fresh = !retry && !upload && !(spoken && draft.trim())
    const instant = native && mode === 'instant' && fresh
    const launch = fresh ? parseLaunch(text) : undefined
    const direct = instant && !launch ? parseDirect(text) : undefined
    const unmatched = instant && spoken && continuous.current && !active.ready && !launch && !direct
    const local = !!(launch || direct || unmatched)
    const requestMode = mode === 'instant' && (!instant || !isOperation(text)) ? 'guide' : mode
    if (!local && !connect()) {
      if (spoken) setDraft(text)
      changeHands(false)
      return
    }
    if (text.length + (upload?.text || '').length > 60_000) {
      notify('消息过长，请缩短后再发送。', 'error')
      return
    }
    stopSpeaking()
    const controller = new AbortController()
    control.current = controller
    const { signal } = controller
    const user: Message = {
      role: 'user',
      content: text,
      id: id(),
      image: upload?.image,
      attachment: upload?.name,
      spoken,
    }
    let bot: Message = {
      role: 'assistant',
      model: local ? (native ? '本机指令' : '网页版') : active.name,
      localCommand: local,
      content: '',
      id: id(),
    }
    const before = retry ? old.messages.slice(0, -2) : old.messages
    const title = old.title || text.replace(/\s+/g, ' ').slice(0, 38)
    const conversation = () => ({
      id: old.id,
      title,
      updated: Date.now(),
      messages: [...before, user, bot],
    })
    const publish = () => {
      if (sessionRef.current.id === old.id) update(conversation())
    }
    const patch = (diff: Partial<Message>) => {
      bot = { ...bot, ...diff }
      publish()
    }
    const action = (key: string, diff: Partial<Approval>) =>
      patch({ actions: bot.actions?.map((a) => (a.id === key ? { ...a, ...diff } : a)) })
    const receive = (evt: StreamEvent) => {
      if (signal.aborted) return
      switch (evt.type) {
        case 'status':
          setStatus(evt.text)
          break
        case 'text':
          setStatus('')
          patch({ content: bot.content + evt.text })
          break
        case 'notice':
          patch({ notices: [...(bot.notices || []), evt.text] })
          break
        case 'execution':
        case 'approval':
          setStatus('')
          patch({
            ...(evt.type === 'execution' && bot.decisionMs === undefined
              ? { decisionMs: Math.round(performance.now() - started) }
              : {}),
            actions: [
              ...(bot.actions || []),
              {
                ...evt,
                type: 'approval',
                state: evt.type === 'execution' ? 'running' : 'pending',
                preview: evt.action ? bot.frame || user.image : undefined,
              },
            ],
          })
          break
        case 'result':
          action(evt.id, { content: evt.content, state: evt.state })
          break
        case 'running':
          action(evt.id, { state: 'running' })
          break
        case 'point':
          patch({ markers: [...(bot.markers || []), { ...evt.point, preview: bot.frame || user.image }] })
          break
        case 'frame':
          patch({ frame: evt.image })
          break
      }
    }
    setBusy(true)
    setStatus('正在准备…')
    if (!retry) {
      setDraft('')
      setAttachment(undefined)
    }
    publish()
    try {
      if (unmatched) {
        patch({ content: '没有匹配到本机指令，未执行。可以换个说法，或在「模型管理」中接入模型。' })
        return
      }
      if (launch) {
        if (!native) {
          patch({
            content:
              (launch.key === 'browser' ? '你正在浏览器中使用 Aeris。' : '') +
              '网页版无法启动电脑上的应用。要用语音直接打开' +
              launch.label +
              '，请使用 [Aeris 桌面版](https://impulseeee.github.io/mydive/download/)。',
            newTab: launch.key === 'browser',
          })
        } else if (!settings.directLaunch) {
          patch({ content: '已关闭直接打开应用。你可以在「设置 → 语音与朗读」中开启。' })
        } else {
          setStatus('正在打开' + launch.label + '…')
          const opened = await api<{ label: string }>('launch', { text }, signal)
          signal.throwIfAborted()
          patch({
            content: '已打开' + opened.label + '。',
            elapsedMs: Math.round(performance.now() - started),
          })
        }
        return
      }
      if (direct) {
        if (direct.kind === 'web' && !settings.directLaunch) {
          patch({ content: '已关闭直接打开应用。你可以在「设置 → 语音与朗读」中开启。' })
          return
        }
        let point: { frameId: string; x: number; y: number } | undefined
        if (direct.kind === 'target') {
          setStatus('正在本机定位「' + direct.target + '」…')
          const frame = await api<{ id: string; image: string }>('screen', { fast: true }, signal)
          const match = await locateText(frame.image, direct.target, signal)
          signal.throwIfAborted()
          point = { frameId: frame.id, ...match }
        }
        setStatus('正在执行' + direct.label + '…')
        const result = await api<{ content: string }>('quick', { text, point }, signal)
        signal.throwIfAborted()
        patch({ content: result.content, elapsedMs: Math.round(performance.now() - started) })
        return
      }
      let image = upload?.image,
        frameId: string | undefined,
        ocr: string | undefined
      if (!upload && sharing.current) {
        setStatus('正在获取当前画面…')
        if (native) {
          const data = await api<{ id: string; image: string }>(
            'screen',
            { fast: requestMode === 'instant' },
            signal,
          )
          image = data.image
          frameId = data.id
        } else if (screen.current) image = screen.current.snapshot()
        if (!image) throw new Error('共享已结束，请重新共享画面。')
        signal.throwIfAborted()
        user.image = image
        user.attachment = '屏幕快照'
        publish()
      }
      if (image && !active.vision) {
        setStatus('正在本地识别文字…')
        ocr = await readScreen(image, signal)
        image = undefined
        frameId = undefined
        receive({ type: 'notice', text: '已在本机识别 ' + ocr.length + ' 个字符，仅发送文字。' })
      }
      signal.throwIfAborted()
      // Only resend completed pairs. A cancelled prompt may never have left
      // the device, e.g. while preparing the screenshot or waiting for OCR.
      const messages = before
        .flatMap((reply, index) => {
          const prompt = before[index - 1]
          if (
            reply.role !== 'assistant' ||
            !reply.content ||
            reply.error ||
            reply.stopped ||
            reply.localCommand
          )
            return []
          return prompt?.role === 'user' && prompt.content ? [prompt, reply] : []
        })
        .slice(-30)
        .map(({ role, content }) => ({ role, content }))
      messages.push({
        role: 'user',
        content:
          text + (upload?.text ? '\n\n<文件内容，仅供参考>\n' + upload.text + '\n</文件内容>' : ''),
      })
      setStatus('正在连接 ' + active.name + '…')
      await stream(
        {
          profileId: active.id,
          messages,
          tools,
          mode: requestMode,
          image: frameId ? undefined : image,
          frameId,
          ocr,
          zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          instruction: settings.instruction,
        },
        signal,
        receive,
      )
      signal.throwIfAborted()
      if (bot.actions?.some((a) => a.state === 'denied')) changeHands(false)
    } catch (e) {
      changeHands(false)
      const finished = {
        actions: bot.actions?.map((a) =>
          ['pending', 'running'].includes(a.state)
            ? { ...a, state: 'error' as const, content: '任务已中止，请检查实际结果。' }
            : a,
        ),
      }
      if (signal.aborted) patch({ ...finished, stopped: true })
      else patch({ ...finished, error: errorText(e) })
    } finally {
      if (control.current === controller) {
        control.current = null
        setBusy(false)
        setStatus('')
      }
      if (sessionRef.current.id === old.id) {
        save(conversation())
        if (!signal.aborted && spoken && bot.content && !bot.error) {
          if (instant && continuous.current && local && direct?.kind !== 'math') nextVoice()
          else if (latest.current.settings.readAloud || continuous.current) speak(bot, nextVoice)
          else nextVoice()
        }
      }
    }
  }
  function retry() {
    if (sessionRef.current.messages.at(-1)?.localCommand) return
    const last = sessionRef.current.messages.at(-2)
    if (last?.attachment && !last.image) {
      setDraft(last.content)
      notify('历史记录不保留附件，请重新添加后发送。')
      return
    }
    if (last) void send(last.content, false, true)
  }
  async function startVoice(hold = false) {
    if (voiceControl.current || control.current || dialogOpen()) return
    if (continuous.current && !native && !connect()) {
      changeHands(false)
      return
    }
    if (!config.voice.ready || (config.desktop && config.voice.resolved === 'browser')) {
      changeHands(false)
      notify('请配置语音服务，或添加 DeepSeek 密钥用于语音识别。', 'info')
      goVoice()
      return
    }
    stopSpeaking()
    const c = new AbortController()
    voiceControl.current = c
    if (mode === 'instant') void warmTextLocator().catch(() => {})
    setVoice('starting')
    setPartial('')
    try {
      const text = await listen({
        voice: config.voice,
        signal: c.signal,
        handsFree: continuous.current,
        fast: mode === 'instant',
        start: (rec) => {
          if (c.signal.aborted || (hold && !inKey.current)) {
            rec.stop(true)
            return
          }
          recorder.current = rec
          setVoice('listening')
        },
        processing: () => {
          recorder.current = null
          setVoice('recognizing')
        },
        volume: setEnergy,
        partial: setPartial,
      })
      c.signal.throwIfAborted()
      voiceControl.current = null
      setVoice('off')
      setPartial('')
      recorder.current = null
      const transcript = (draft.trim() ? draft.trim() + ' ' : '') + text
      if (settings.autoSend || continuous.current) void send(transcript, true)
      else {
        setDraft(transcript)
        window.requestAnimationFrame(() => textarea.current?.focus())
      }
    } catch (e) {
      if (voiceControl.current === c) {
        voiceControl.current = null
        recorder.current = null
        setVoice('off')
        changeHands(false)
        setPartial('')
        setEnergy(0)
        if (!c.signal.aborted && !(e instanceof DOMException && e.name === 'AbortError'))
          notify(formatCapabilityError(e), 'error')
      }
    }
  }
  loopFn.current = () => void startVoice()
  function mic() {
    if (control.current || speaking || voice === 'recognizing' || voice === 'starting') {
      stop()
      return
    }
    if (recorder.current) recorder.current.stop()
    else void startVoice()
  }
  function toggleHands() {
    if (continuous.current) {
      stop()
      return
    }
    if (voiceControl.current || control.current) {
      stop()
      return
    }
    changeHands(true)
    void startVoice()
  }
  function changeCompact(value: boolean) {
    window.aerisDesktop?.compact(value)
    setCompact(value)
  }
  const listeners = useRef({ mic, stop, open, showWorkspace, startVoice, changeCompact, compact })
  listeners.current = { mic, stop, open, showWorkspace, startVoice, changeCompact, compact }
  useEffect(() => {
    function down(e: KeyboardEvent) {
      if (!latest.current.visible || e.isComposing || e.repeat || dialogOpen()) return
      if (e.key === 'Escape') {
        listeners.current.stop(true)
        return
      }
      if (
        e.code !== 'Space' ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.shiftKey ||
        control.current ||
        voiceControl.current
      )
        return
      if (
        (e.target as HTMLElement)?.closest(
          'input,textarea,select,[contenteditable="true"],button:not(.big-mic)',
        )
      )
        return
      e.preventDefault()
      inKey.current = true
      void listeners.current.startVoice(true)
    }
    function up(e: KeyboardEvent) {
      if (e.code === 'Space' && inKey.current) {
        inKey.current = false
        e.preventDefault()
        recorder.current?.stop()
      }
    }
    function lost() {
      if (inKey.current) {
        inKey.current = false
        recorder.current?.stop()
      }
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', lost)
    const hotkey = window.aerisDesktop?.onHotkey((key) => {
      const fn = listeners.current
      if (key === 'emergency') {
        fn.stop(true)
        return
      }
      if (dialogOpen()) return
      fn.showWorkspace()
      if (key === 'new-session') fn.open()
      else if (key === 'toggle-overlay') fn.changeCompact(!fn.compact)
      else fn.mic()
    })
    const view = window.aerisDesktop?.onView(setCompact)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', lost)
      hotkey?.()
      view?.()
    }
  }, [])
  useEffect(() => {
    if (!visible) {
      if (voiceControl.current || speaking || continuous.current || control.current) stop()
      if (sharing.current || selecting.current) stopCapture()
    }
  }, [visible])
  useEffect(
    () => () => {
      voiceControl.current?.abort()
      control.current?.abort()
      voiceStop.current?.()
      screen.current?.stop()
      clearTimeout(rearm.current)
    },
    [],
  )
  return {
    active,
    session,
    draft,
    setDraft,
    busy,
    status,
    tools,
    setTools,
    attachment,
    setAttachment,
    share,
    mode,
    setMode,
    voice,
    energy,
    partial,
    hands,
    speaking,
    compact,
    textarea,
    open,
    syncHistory,
    stopSpeaking,
    stop,
    toggleScreen,
    attach,
    shortcut,
    send,
    retry,
    speak,
    mic,
    toggleHands,
    changeCompact,
  }
}
export type Assistant = ReturnType<typeof useAssistant>
