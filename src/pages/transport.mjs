// Keep the Node child-process transport out of static browser builds.
export class StdioClientTransport {
  constructor() {
    throw new Error('请在桌面版中连接本地 stdio 服务。')
  }
}
