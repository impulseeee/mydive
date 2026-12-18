import type { StreamEvent } from '../types'
export function invoke<T>(route: string, body?: unknown, signal?: AbortSignal): Promise<T>
export function converse(
  body: unknown,
  signal: AbortSignal,
  emit: (evt: StreamEvent) => void,
): Promise<void>
