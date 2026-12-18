Aeris 1.0.0  |  静态网页版

在线使用
  https://impulseeee.github.io/mydive/
  下载与校验文件见 https://github.com/impulseeee/mydive/releases/tag/v1.0.0

在本机打开
  完整解压压缩包，在包含 index.html 的目录打开终端。
  已安装 Python 3 的电脑可以运行以下命令。

    Windows    py -3 -m http.server 4173 --bind 127.0.0.1
    macOS      python3 -m http.server 4173 --bind 127.0.0.1

  在浏览器访问 http://127.0.0.1:4173/ 即可。退出时在终端按 Ctrl+C。
  请通过 HTTP 服务打开，浏览器直接打开本地文件可能无法加载模块。
  部署到静态网站时，保留所有文件和目录结构，启用 HTTPS。

首次使用
  打开「模型管理」，选择 DeepSeek 或添加其他服务，输入自己的 API Key。
  点击「测试连接」，再「保存并使用」。测试和对话可能产生服务商费用。
  不配置模型也能在「MCP 工具」中手动使用计算器、字数统计和时钟。

使用范围和隐私
  这里没有共享密钥或模型。浏览器直接请求所选服务，必须支持 HTTPS 和跨域访问。
  密钥、MCP 凭据和连接配置仅在当前页面内存中保留，刷新后需要重新填写。
  如果启用历史记录，对话文字保存在浏览器中。请勿在公用设备上保留敏感内容。
  麦克风和屏幕共享需授权。所选识别服务可能收到录音，模型可能收到文字或图片。
  本地 stdio、离线语音识别、桌面操作和本机模型请使用桌面版。
  如服务商限制来自浏览器的请求，请改用桌面版或自行运行带后端的源码版。

源码及文档
  https://github.com/impulseeee/mydive
  第三方组件说明见 THIRD_PARTY_NOTICES.txt。
