[**打开网页版**](https://impulseeee.github.io/mydive/)　·　[下载中心](https://impulseeee.github.io/mydive/download/)　·　[配置模型与 MCP](https://github.com/impulseeee/mydive/blob/v1.1.0/README.md)

## 说「打开浏览器」就能打开

退出旧版并安装 1.1.0 桌面版。按住空格说「打开浏览器」或「打开计算器」，然后松开。Aeris 会直接启动应用，无需再次确认。也可以输入指令发送。

- 默认离线识别，只需允许麦克风。启动应用不需要配置 DeepSeek、共享屏幕或开启辅助功能。
- 支持默认浏览器、Chrome、Edge、Firefox、计算器、文件管理器和文本编辑器。Mac 还支持 Safari、备忘录和日历。
- 在「设置 → 语音与朗读」可调整「直接打开应用」和「说完自动发送」，两项默认开启。点击、键盘输入和 MCP 调用仍需单独确认。
- 网页版受浏览器限制，无法启动本机应用。收到此类指令时会提示使用桌面版。

## 选择下载文件

| 设备或用途 | 压缩包 |
| --- | --- |
| Windows 10/11，Intel 或 AMD | [Windows x64](https://github.com/impulseeee/mydive/releases/download/v1.1.0/Aeris-1.1.0-Windows-x64.zip) |
| Windows ARM 电脑 | [Windows ARM64](https://github.com/impulseeee/mydive/releases/download/v1.1.0/Aeris-1.1.0-Windows-arm64.zip) |
| macOS 13 及以上，Apple M 系列 | [macOS Apple 芯片](https://github.com/impulseeee/mydive/releases/download/v1.1.0/Aeris-1.1.0-macOS-arm64.zip) |
| macOS 13 及以上，Intel | [macOS Intel](https://github.com/impulseeee/mydive/releases/download/v1.1.0/Aeris-1.1.0-macOS-x64.zip) |
| 自行部署静态网站 | [网页版 ZIP](https://github.com/impulseeee/mydive/releases/download/v1.1.0/Aeris-1.1.0-Web.zip) |
| 开发、本机启动或自托管 | [完整源码 ZIP](https://github.com/impulseeee/mydive/releases/download/v1.1.0/Aeris-1.1.0-Source.zip) |

请完整解压后打开 `Aeris.exe` 或将 `Aeris.app` 移到「应用程序」。桌面包未经开发者证书签名或 Apple 公证，系统可能拦截。请先核对来源和 [SHA-256 摘要](https://github.com/impulseeee/mydive/releases/download/v1.1.0/Aeris-SHA256.txt)。如有需要，可按 [快速上手](https://github.com/impulseeee/mydive/blob/v1.1.0/QUICKSTART.txt) 和源码说明自行构建。

若 Mac 提示「未打开 Aeris」，请先点「完成」。仅在已核对来源和校验值并信任该版本时，进入「系统设置 → 隐私与安全性」，找到 Aeris 并选择「仍要打开」。详见 [Apple 支持](https://support.apple.com/zh-cn/102445)。

## 使用模型和 MCP

1. 在「模型管理」选择 DeepSeek 或添加自己的服务，填写密钥，测试并保存。服务商可能收费。
2. 按住空格说话，或上传一张截图。按需授权麦克风或共享单个窗口。
3. 在「MCP 工具」中选择内置计算器即可手动试用，无需密钥。核对每次工具调用的参数再批准。

静态网页版由浏览器直连支持跨域访问的 HTTPS 服务，不提供共享密钥或额度。刷新页面会清除密钥及连接配置。若要保存配置、连接本机服务或使用离线转写，请使用桌面版。

本版已在隔离的 Linux 环境完成集成测试，使用中文录音验证了离线识别和指令分流，系统启动接口由测试程序模拟。Windows 和 macOS 的分发包已校验架构、签名结构（macOS）、资源及文件完整性，尚未在相应系统真机上验证。
