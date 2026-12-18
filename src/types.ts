export type Kind =
  'deepseek' | 'openai' | 'anthropic' | 'gemini' | 'ollama' | 'router' | 'qwen' | 'siliconflow' | 'custom'
export type Model = {
  id: string
  name: string
  kind: Kind
  base: string
  model: string
  vision: boolean
  tools: boolean
  thinking: boolean
  requiresKey: boolean
  hasKey: boolean
  ready: boolean
  locked?: boolean
}
export type ModelInput = Omit<Model, 'id' | 'hasKey' | 'ready'> & { id?: string; key?: string }
export type Transport = 'builtin' | 'http' | 'sse' | 'stdio'
export type Server = {
  id: string
  name: string
  transport: Transport
  url?: string
  hasToken: boolean
  enabled: boolean
  command?: string
  args?: string[]
  envNames: string[]
}
export type JSONSchema = {
  type?: string
  properties?: Record<string, JSONSchema>
  description?: string
  required?: string[]
  enum?: string[]
  default?: unknown
  [k: string]: unknown
}
export type Tool = { name: string; title?: string; description: string; inputSchema: JSONSchema }
export type Speech = 'auto' | 'device' | 'deepseek' | 'openai' | 'custom' | 'browser'
export type Voice = {
  kind: Speech
  resolved: Speech
  ready: boolean
  device: boolean
  hasKey: boolean
  language: string
  model?: string
  base?: string
}
export type Config = {
  profiles: Model[]
  active: string
  servers: Server[]
  voice: Voice
  desktop: boolean
  platform: string
  local: boolean
  downloads: { name: string; size: number; url: string; upgrade?: boolean }[]
  capabilities?: {
    bridge: boolean
    command: string
    args: string[]
    hotkey: boolean
    emergency: boolean
    overlay: boolean
  }
}
export type Page = 'assistant' | 'history' | 'models' | 'mcp' | 'settings' | 'download'
export type Shortcut = { id: string; name: string; prompt: string; screen: boolean; icon: string }
export type Settings = {
  readAloud: boolean
  rate: number
  voiceName: string
  remember: boolean
  instruction: string
  animations: boolean
  autoSend: boolean
  directLaunch: boolean
  operationMode: ScreenMode
}
export type Approval = {
  type: 'approval'
  id: string
  name: string
  display: string
  server: string
  args: Record<string, unknown>
  action: boolean
  state: 'pending' | 'running' | 'done' | 'error' | 'denied'
  content?: string
  preview?: string
}
export type Marker = { x: number; y: number; label: string; preview?: string }
export type Message = {
  id: string
  role: 'assistant' | 'user'
  model?: string
  content: string
  actions?: Approval[]
  markers?: Marker[]
  notices?: string[]
  error?: string
  stopped?: boolean
  image?: string
  frame?: string
  attachment?: string
  spoken?: boolean
  localCommand?: boolean
  elapsedMs?: number
  decisionMs?: number
  newTab?: boolean
}
export type Conversation = { id: string; title: string; messages: Message[]; updated: number }
export type Attachment = { image?: string; text?: string; name: string; frameId?: string }
export type NoticeFn = (text: string, type?: 'error' | 'ok' | 'info') => void
export type ControlProps = { config: Config; sync: (cfg: Config) => void; notify: NoticeFn }
export type ScreenMode = 'guide' | 'act' | 'instant'
export type StreamEvent =
  | { type: 'text' | 'status' | 'notice' | 'error'; text: string; code?: string }
  | Approval
  | (Omit<Approval, 'type' | 'state'> & { type: 'execution' })
  | { type: 'point'; point: Marker }
  | { type: 'frame'; image: string }
  | { type: 'result'; id: string; content: string; state: Approval['state'] }
  | { type: 'running'; id: string }
  | { type: 'ping' | 'done' }
export type Hotkey = 'toggle-mic' | 'emergency' | 'new-session' | 'toggle-overlay'
declare global {
  interface Window {
    aerisDesktop?: {
      onHotkey: (listener: (what: Hotkey) => void) => () => void
      onView: (listener: (compact: boolean) => void) => () => void
      compact: (active: boolean) => void
      openExternal: (url: string) => void
    }
  }
}
