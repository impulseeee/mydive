[**在线使用**](https://impulseeee.github.io/mydive/)　·　[**桌面版下载与升级**](https://impulseeee.github.io/mydive/upgrade/)　·　[配置模型和 MCP](https://github.com/impulseeee/mydive/blob/v1.2.0/README.md)

## 桌面版默认开启快速执行

按住空格说「打开浏览器」或「向下滚动」，说完松开。也可以点击「连续对话」，说完一条稍停片刻，等助手重新开始收音再说下一条。

- 启动常用应用、打开网址、搜索、全选复制、粘贴、输入单行文字和按回车都可以由本机处理。使用自带的离线转写时，这些操作无需对话模型或密钥。
- 可以说「点击确定按钮」。Aeris 在本机识别主屏幕，只有找到一个清晰匹配的目标才会点击。鼠标键盘操作需要系统授予相应权限。
- 使用已启用的 MCP 工具，或共享屏幕后让视觉模型操作桌面时，明确的指令会直接执行。请只启用信任的服务。需要逐步检查时，在右上角切换到「确认后操作」。
- 本机指令显示提交到执行完成的时间。联网操作显示模型发出第一条工具指令前的等待时间。两者都不含语音转写时间。
- 在 Aeris 中按 Esc 停止。全局紧急停止快捷键为 Ctrl + Shift + X，Mac 上使用 ⌘ + Shift + X。

## 选择版本

| 平台 | 下载与升级 |
| --- | --- |
| macOS 13 及以上，Apple M 系列 | [Mac Apple 芯片](https://impulseeee.github.io/mydive/upgrade/?platform=macOS-arm64) |
| macOS 13 及以上，Intel | [Mac Intel](https://impulseeee.github.io/mydive/upgrade/?platform=macOS-x64) |
| Windows 10/11，Intel 或 AMD | [Windows x64](https://impulseeee.github.io/mydive/upgrade/?platform=Windows-x64) |
| Windows ARM 电脑 | [Windows ARM64](https://impulseeee.github.io/mydive/upgrade/?platform=Windows-arm64) |
| 静态网站和源码 | [网页版 ZIP](https://impulseeee.github.io/mydive/upgrade/Aeris-1.2.0-Web-Pages.zip) · [完整源码 ZIP](https://impulseeee.github.io/mydive/upgrade/Aeris-1.2.0-Source-Pages.zip) |

桌面链接会打开 GitHub Pages 上的升级页。已有 1.0.0 或 1.1.0 的原始 ZIP 可直接选取。首次下载请按页面提示获取 1.0.0 原包，无需安装旧版。浏览器在本地生成并校验 **1.2.0** 的完整安装包，原包不会上传。可自行核对 [SHA-256 摘要](https://impulseeee.github.io/mydive/upgrade/Aeris-SHA256.txt)。

完全退出旧版后，Windows 请解压到新文件夹再打开 Aeris.exe。Mac 请解压后将 Aeris.app 拖到「应用程序」。桌面包未使用开发者证书签名，Mac 版未经 Apple 公证。如系统拦截，请先核对来源，参见 [Apple 官方说明](https://support.apple.com/zh-cn/102445) 和 [快速上手](https://github.com/impulseeee/mydive/blob/v1.2.0/QUICKSTART.txt)。

网页版受浏览器权限限制，不能控制系统桌面。外部应用通过 MCP 请求操作 Aeris 时仍需单独授权。
