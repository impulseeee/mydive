import type { Attachment, Voice, Settings } from './types'
import { api } from './api'

export function formatCapabilityError(e: unknown, screen = false) {
  if (e instanceof DOMException) {
    if (e.name === 'NotAllowedError')
      return screen
        ? '已取消共享，或浏览器没有录屏权限。也可点击加号上传截图。'
        : '未获得麦克风权限。请在浏览器或系统的隐私设置中允许访问麦克风。'
    if (e.name === 'NotFoundError')
      return screen ? '没有可供共享的画面。' : '未检测到麦克风，请连接设备后再试。'
    if (e.name === 'NotReadableError')
      return screen ? '屏幕不可用，请检查系统的录屏权限。' : '麦克风正被占用，请关闭占用它的应用后重试。'
  }
  return e instanceof Error ? e.message : '无法访问设备。'
}
export function grab(source: HTMLVideoElement | ImageBitmap, w: number, h: number) {
  if (!w || !h) throw new Error('画面尚未准备好，请稍后再试。')
  const canvas = document.createElement('canvas')
  const ratio = Math.min(1, 1920 / Math.max(w, h))
  canvas.width = Math.round(w * ratio)
  canvas.height = Math.round(h * ratio)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.91)
}
export async function getDisplay(ended: () => void) {
  if (!navigator.mediaDevices?.getDisplayMedia)
    throw new Error('此浏览器不支持屏幕共享。可以上传截图，或在电脑上使用 Chrome、Edge 或桌面版。')
  const stream = await navigator.mediaDevices.getDisplayMedia({ audio: false, video: { frameRate: 5 } })
  const video = document.createElement('video')
  video.srcObject = stream
  video.muted = true
  video.playsInline = true
  function stop() {
    for (const t of stream.getTracks()) t.stop()
    video.srcObject = null
  }
  try {
    await video.play()
  } catch (e) {
    stop()
    throw e
  }
  stream.getVideoTracks()[0].onended = () => {
    stop()
    ended()
  }
  return { stop, snapshot: () => grab(video, video.videoWidth, video.videoHeight), stream }
}
export const fileTypes = '.png,.jpg,.jpeg,.webp,.txt,.md,.csv,.json,.log,.ts,.js,.py,.html,.css'
export async function readFile(file: File): Promise<Attachment> {
  const name = file.name
  if (/^image\/(png|jpeg|webp)$/i.test(file.type) || /\.(png|jpe?g|webp)$/i.test(name)) {
    if (file.size > 16 * 1024 * 1024) throw new Error('图片大小不能超过 16 MB。')
    const bitmap = await createImageBitmap(file)
    try {
      return { name, image: grab(bitmap, bitmap.width, bitmap.height) }
    } finally {
      bitmap.close()
    }
  }
  if (!/\.(txt|md|csv|json|log|ts|js|py|html|css)$/i.test(name))
    throw new Error('支持 PNG、JPEG、WebP 图片和纯文本文件。')
  if (file.size > 200_000) throw new Error('文本文件过大，请选择 200 KB 以内的文件。')
  const text = await file.text()
  if (!text.trim() || text.length > 50_000) throw new Error('请上传包含 1 到 50000 个字符的文本文件。')
  return { name, text }
}
let ocrWorker: Promise<import('tesseract.js').Worker> | undefined
let expiry: number
function ocr({ createWorker, OEM }: typeof import('tesseract.js')) {
  const base = new URL(import.meta.env.BASE_URL + 'ocr', document.baseURI).href
  if (!ocrWorker)
    ocrWorker = createWorker(['chi_sim', 'eng'], OEM.LSTM_ONLY, {
      workerPath: base + '/worker.min.js',
      workerBlobURL: false,
      corePath: base,
      langPath: base,
      errorHandler: () => {},
      logger: () => {},
      cacheMethod: 'none',
    })
  return ocrWorker
}
// Load language data without capturing a screen. The first actual click
// still uses a fresh frame, never the frame from a previous command.
export async function warmTextLocator() {
  if (ocrWorker) return
  const module = await import('tesseract.js')
  if (ocrWorker) return
  const pending = ocr(module)
  expiry = window.setTimeout(abortOcr, 90_000)
  try {
    await pending
  } catch {
    if (ocrWorker === pending) abortOcr()
  }
}
async function recognizeScreen(image: string, signal: AbortSignal, locate = false) {
  const module = await import('tesseract.js')
  signal.throwIfAborted()
  clearTimeout(expiry)
  const pending = ocr(module)
  const { PSM } = module
  const limit = AbortSignal.any([signal, AbortSignal.timeout(60_000)])
  let cancel: () => void
  const interrupted = new Promise<never>((_, reject) => {
    cancel = () => reject(limit.reason)
    limit.addEventListener('abort', cancel, { once: true })
  })
  try {
    // Terminating an OCR worker does not settle its active promises. Race all
    // stages with cancellation so Stop frees the composer immediately.
    const worker = await Promise.race([pending, interrupted])
    limit.throwIfAborted()
    await Promise.race([
      worker.setParameters({ tessedit_pageseg_mode: locate ? PSM.SPARSE_TEXT : PSM.AUTO }),
      interrupted,
    ])
    limit.throwIfAborted()
    const result = await Promise.race([
      worker.recognize(image, {}, { text: true, blocks: locate }),
      interrupted,
    ])
    return result.data
  } catch (error) {
    if (ocrWorker === pending) abortOcr()
    signal.throwIfAborted()
    if (limit.aborted) throw new Error('文字识别超时。请裁剪截图后再试。')
    throw new Error('本地文字识别未完成，请重试或切换视觉模型。')
  } finally {
    limit.removeEventListener('abort', cancel!)
    if (ocrWorker === pending) expiry = window.setTimeout(abortOcr, 90_000)
  }
}
export async function readScreen(image: string, signal: AbortSignal) {
  const result = await recognizeScreen(image, signal)
  const text = result.text.trim().replace(/(?<=\p{Script=Han}) +(?=\p{Script=Han})/gu, '')
  if (!text) throw new Error('没有识别到清晰文字。请上传更清晰的截图，或切换到支持图片的视觉模型。')
  return text.slice(0, 24_000)
}

// Click only a unique, complete visible label. In particular, a match on
// "允许" must never select "不允许". Nothing here contacts a model service.
export async function locateText(image: string, label: string, signal: AbortSignal) {
  const frame = new Image()
  frame.src = image
  const [data] = await Promise.all([recognizeScreen(image, signal, true), frame.decode()])
  signal.throwIfAborted()
  const normalize = (text: string) => text.normalize('NFKC').replace(/\s+/gu, '').toLowerCase()
  const wanted = normalize(label)
  const lines = (data.blocks || []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines))
  const matches = lines.filter((l) => normalize(l.text) === wanted)
  if (matches.length > 1)
    throw new Error('屏幕上有多个「' + label + '」，未点击。请指定坐标或更具体的目标。')
  const hit = matches[0]
  if (!hit || hit.confidence < 60 || !frame.naturalWidth || !frame.naturalHeight)
    throw new Error(
      '没有找到清晰且唯一的「' + label + '」。可以说「点击坐标 320，240」，或共享屏幕并描述位置。',
    )
  const { x0, x1, y0, y1 } = hit.bbox
  return { x: (500 * (x0 + x1)) / frame.naturalWidth, y: (500 * (y0 + y1)) / frame.naturalHeight }
}
export function abortOcr() {
  clearTimeout(expiry)
  const old = ocrWorker
  ocrWorker = undefined
  old?.then((w) => w.terminate()).catch(() => {})
}

function pcmWav(chunks: Float32Array[], size: number) {
  const buffer = new ArrayBuffer(44 + size * 2)
  const view = new DataView(buffer)
  const mark = (start: number, s: string) =>
    [...s].forEach((c, i) => view.setUint8(start + i, c.charCodeAt(0)))
  mark(0, 'RIFF')
  view.setUint32(4, 36 + size * 2, true)
  mark(8, 'WAVE')
  mark(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, 16000, true)
  view.setUint32(28, 32000, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  mark(36, 'data')
  view.setUint32(40, size * 2, true)
  let offset = 44
  for (const chunk of chunks)
    for (const sample of chunk) {
      view.setInt16(offset, Math.min(1, Math.max(-1, sample)) * 32767, true)
      offset += 2
    }
  return new Blob([buffer], { type: 'audio/wav' })
}
export type Recording = { stop: (cancel?: boolean) => void }
type ListenOptions = {
  voice: Voice
  signal: AbortSignal
  handsFree: boolean
  fast?: boolean
  start: (rec: Recording) => void
  volume: (v: number) => void
  partial: (s: string) => void
  processing: () => void
}
export async function listen(opts: ListenOptions): Promise<string> {
  const { voice, signal, handsFree, volume, start, processing } = opts
  // ~480 ms in fast mode vs ~1.12 s during regular conversation.
  const silenceLimit = opts.fast ? 7360 : 17500
  if (!voice.ready) throw new Error('当前语音服务尚未配置，请在设置里选择语音识别方式。')
  if (voice.resolved === 'browser') return recognizeBrowser(opts)
  if (!navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode)
    throw new Error('录音需要安全连接，请使用 HTTPS 或桌面版。')
  const media = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, autoGainControl: true, noiseSuppression: true },
  })
  let ctx: AudioContext | undefined
  const chunks: Float32Array[] = []
  let total = 0,
    hasSound = false
  try {
    signal.throwIfAborted()
    ctx = new AudioContext({ sampleRate: 16000 })
    await ctx.audioWorklet.addModule(
      new URL(import.meta.env.BASE_URL + 'recorder.js', document.baseURI).href,
    )
    await ctx.resume()
    signal.throwIfAborted()
    const source = ctx.createMediaStreamSource(media)
    const worklet = new AudioWorkletNode(ctx, 'aeris-microphone')
    const muted = ctx.createGain()
    muted.gain.value = 0
    source.connect(worklet)
    worklet.connect(muted)
    muted.connect(ctx.destination)
    await new Promise<void>((resolve, reject) => {
      let silence = 0,
        sounding = 0,
        energy = 0,
        count = 0,
        ended = false
      const abort = () => stop(true)
      function stop(cancel = false) {
        if (ended) return
        ended = true
        signal.removeEventListener('abort', abort)
        worklet.port.onmessage = null
        source.disconnect()
        worklet.disconnect()
        if (cancel) reject(new DOMException('取消', 'AbortError'))
        else resolve()
      }
      signal.addEventListener('abort', abort, { once: true })
      worklet.port.onmessage = (e) => {
        const data = e.data as Float32Array
        if (total + data.length >= 1_919_980) {
          stop()
          return
        }
        chunks.push(data)
        total += data.length
        for (const s of data) energy += s * s
        count += data.length
        if (count > 1200) {
          const rms = Math.sqrt(energy / count)
          volume(Math.min(1, rms * 8))
          if (rms > 0.009) {
            silence = 0
            sounding += count
            if (sounding > 1800) hasSound = true
          } else silence += count
          energy = count = 0
          if (handsFree && ((hasSound && silence > silenceLimit) || (!hasSound && total > 16_000 * 15)))
            stop()
        }
      }
      media.getAudioTracks()[0].onended = abort
      start({ stop })
    })
  } finally {
    media.getTracks().forEach((t) => t.stop())
    void ctx?.close()
    volume(0)
  }
  signal.throwIfAborted()
  if (total < 3200 || !hasSound) throw new Error('没有听清，请靠近麦克风再说一次。')
  processing()
  const { text } = await api<{ text: string }>('transcribe', pcmWav(chunks, total), signal)
  return text
}
type SpeechResult = { results: ArrayLike<ArrayLike<{ transcript: string }>> }
interface Recognition {
  lang: string
  continuous: boolean
  interimResults: boolean
  start(): void
  stop(): void
  abort(): void
  onstart: () => void
  onresult: (e: SpeechResult) => void
  onend: () => void
  onerror: (e: { error: string }) => void
}
function recognizeBrowser({
  voice,
  signal,
  handsFree,
  start,
  partial,
  processing,
}: ListenOptions): Promise<string> {
  type Type = new () => Recognition
  const w = window as Window & { SpeechRecognition?: Type; webkitSpeechRecognition?: Type }
  const Constructor = w.SpeechRecognition || w.webkitSpeechRecognition
  if (!Constructor)
    throw new Error('浏览器没有语音识别能力，请在设置中配置 DeepSeek 或兼容 Whisper 的服务。')
  return new Promise((resolve, reject) => {
    const recognition = new Constructor()
    recognition.lang =
      ({ zh: 'zh-CN', en: 'en-US', yue: 'zh-HK', ko: 'ko-KR', ja: 'ja-JP' } as Record<string, string>)[
        voice.language
      ] || 'zh-CN'
    recognition.continuous = !handsFree
    recognition.interimResults = true
    let transcript = ''
    const abort = () => {
      recognition.abort()
      reject(new DOMException('取消', 'AbortError'))
    }
    signal.addEventListener('abort', abort, { once: true })
    recognition.onstart = () =>
      start({
        stop: (cancel) => {
          if (cancel) abort()
          else {
            processing()
            recognition.stop()
          }
        },
      })
    recognition.onresult = (e) => {
      transcript = Array.from(e.results, (r) => r[0].transcript).join('')
      partial(transcript)
    }
    recognition.onerror = (e) =>
      reject(
        new Error(
          (
            {
              'not-allowed': '请在系统和浏览器设置中允许访问麦克风。',
              'no-speech': '没有听清，请再说一次。',
              network: '当前浏览器语音服务不可用，请在设置中选择 DeepSeek 或其他语音服务。',
              'audio-capture': '未检测到麦克风。',
            } as Record<string, string>
          )[e.error] || '无法使用浏览器语音识别，请检查语音设置。',
        ),
      )
    recognition.onend = () => {
      signal.removeEventListener('abort', abort)
      if (transcript.trim()) resolve(transcript.trim())
      else reject(new Error('没有识别到语音，请重试。'))
    }
    recognition.start()
  })
}
export function say(text: string, settings: Settings, finish: () => void) {
  const synth = window.speechSynthesis
  if (!synth) {
    finish()
    return
  }
  synth.cancel()
  const clean = text
    .replace(/```[\s\S]*?```/g, ' 以下为代码。')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*#`_~>|]/g, '')
    .trim()
  const chunks = clean.match(/[^。！？\n.!?]{1,160}[。！？\n.!?]?/g) || []
  const voices = synth.getVoices().filter((v) => v.localService)
  const voice = voices.find((v) => v.name === settings.voiceName)
  let cancelled = false
  function next() {
    if (cancelled) return
    const chunk = chunks.shift()
    if (!chunk) {
      finish()
      return
    }
    const utterance = new SpeechSynthesisUtterance(chunk)
    utterance.lang = voice?.lang || (/[\u3400-\u9fff]/.test(chunk) ? 'zh-CN' : 'en-US')
    const local =
      voice ||
      voices.find((v) => v.lang === utterance.lang) ||
      voices.find((v) => v.lang.startsWith(utterance.lang.split('-')[0])) ||
      voices[0]
    if (!local) {
      finish()
      return
    }
    utterance.voice = local
    utterance.rate = settings.rate
    utterance.onend = next
    utterance.onerror = () => {
      if (!cancelled) finish()
    }
    synth.speak(utterance)
  }
  next()
  return () => {
    cancelled = true
    synth.cancel()
  }
}
