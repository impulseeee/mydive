export type DirectCommand = { label: string } & (
  | { kind: 'key'; key: string; modifiers: readonly string[] }
  | { kind: 'pair'; first: DirectCommand; second: DirectCommand }
  | { kind: 'type'; text: string }
  | { kind: 'click'; double: boolean; position: 'pixels' | 'center' | 'pointer'; x?: number; y?: number }
  | { kind: 'scroll'; direction: 'up' | 'down' }
  | { kind: 'target'; target: string; double: boolean }
  | { kind: 'web'; url: string }
  | { kind: 'math'; expression: string }
)
export function parseDirect(raw: string): DirectCommand | undefined
export function isOperation(raw: string): boolean
