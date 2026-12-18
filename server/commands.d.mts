export type LaunchCommand = Readonly<{ key: string; label: string }>
export function parseLaunch(raw: string): LaunchCommand | undefined
