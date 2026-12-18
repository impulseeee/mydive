[**打开网页版**](https://impulseeee.github.io/mydive/)　·　[下载中心](https://impulseeee.github.io/mydive/download/)　·　[配置模型与 MCP](https://github.com/impulseeee/mydive/blob/v1.0.0/README.md)

Aeris 支持语音提问、连续对话、屏幕快照、中英文文字识别和逐次确认的 MCP 工具调用。可连接 DeepSeek、OpenAI 兼容服务和 Anthropic。桌面版另外提供离线语音转写、悬浮窗、全局快捷键、本机模型、stdio 服务和逐步确认的桌面操作。

## 选择下载文件

| 设备或用途 | 压缩包 |
| --- | --- |
| Windows 10/11，Intel 或 AMD | [Windows x64](https://github.com/impulseeee/mydive/releases/download/v1.0.0/Aeris-1.0.0-Windows-x64.zip) |
| Windows ARM 电脑 | [Windows ARM64](https://github.com/impulseeee/mydive/releases/download/v1.0.0/Aeris-1.0.0-Windows-arm64.zip) |
| macOS 13 及以上，Apple M 系列 | [macOS Apple 芯片](https://github.com/impulseeee/mydive/releases/download/v1.0.0/Aeris-1.0.0-macOS-arm64.zip) |
| macOS 13 及以上，Intel | [macOS Intel](https://github.com/impulseeee/mydive/releases/download/v1.0.0/Aeris-1.0.0-macOS-x64.zip) |
| 自行部署静态网站 | [网页版 ZIP](https://github.com/impulseeee/mydive/releases/download/v1.0.0/Aeris-1.0.0-Web.zip) |
| 开发、本机启动或自托管 | [完整源码 ZIP](https://github.com/impulseeee/mydive/releases/download/v1.0.0/Aeris-1.0.0-Source.zip) |

请完整解压后打开 `Aeris.exe` 或将 `Aeris.app` 移到「应用程序」。桌面包未经开发者证书签名或 Apple 公证，系统可能拦截。请先核对来源和 [SHA-256 摘要](https://github.com/impulseeee/mydive/releases/download/v1.0.0/Aeris-SHA256.txt)。如有需要，可按 [快速上手](https://github.com/impulseeee/mydive/blob/v1.0.0/QUICKSTART.txt) 和源码说明自行构建。

## 第一次使用

1. 在「模型管理」选择 DeepSeek 或添加自己的服务，填写密钥，测试并保存。服务商可能收费。
2. 按住空格说话，或上传一张截图。按需授权麦克风或共享单个窗口。
3. 在「MCP 工具」打开计算器即可手动试用，无需密钥。核对每次工具调用的参数再批准。

静态网页版由浏览器直连支持跨域访问的 HTTPS 服务，不提供共享密钥或额度。刷新页面会清除密钥及连接配置。若要保存配置、连接本机服务或使用离线转写，请使用桌面版。

本版已在隔离的 Linux 环境完成集成测试。Windows 和 macOS 的分发包已校验架构、签名结构（macOS）、资源及文件完整性，尚未在相应系统真机上验证。
