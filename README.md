# Aeris · 语音与屏幕助手

[**打开网页版**](https://impulseeee.github.io/mydive/)　·　[下载中心](https://impulseeee.github.io/mydive/download/)　·　[升级到 1.1.0](https://impulseeee.github.io/mydive/upgrade/)　·　[桌面版快速上手](QUICKSTART.txt)

用语音提问，分享一个窗口，请助手读出画面、标出位置，或者调用你连接的 MCP 工具。支持 DeepSeek、OpenAI 兼容服务、Anthropic 和本地模型。桌面版支持直接用语音打开应用，也可以在你逐步确认后点击、滚动和输入文字。

[![Aeris 助手主界面，支持共享屏幕、按住说话和连续对话](docs/aeris.png)](https://impulseeee.github.io/mydive/)

**先试一次**　打开[内置工具箱](https://impulseeee.github.io/mydive/#mcp)，选择「计算器」，输入 `(2800 * 0.85) - 100`，检查参数并确认运行。结果应为 `2280`。手动使用计算器不需要模型或密钥。

## 下载与使用

**获取桌面版 1.1.0**　打开[升级页](https://impulseeee.github.io/mydive/upgrade/)，选择从 [GitHub Releases 1.0.0](https://github.com/impulseeee/mydive/releases/tag/v1.0.0) 下载的原始 ZIP。没有原包时可按页面提示下载，无需先安装旧版。浏览器下载约 13 MiB 更新数据，在本机生成并校验新版完整 ZIP。原包不会上传或被覆盖。请安装最终保存的 **1.1.0** 文件。

| 版本 | 下载 | 启动方式 |
| --- | --- | --- |
| 网页版 | [在线打开](https://impulseeee.github.io/mydive/) · [静态网站 ZIP](https://impulseeee.github.io/mydive/upgrade/Aeris-1.1.0-Web-Pages.zip) | 在线使用，或按[网页说明](docs/WEB-README.txt)部署 |
| Windows 10/11，Intel 或 AMD | [Windows x64](https://impulseeee.github.io/mydive/upgrade/?platform=Windows-x64) | 完整解压，再打开 `Aeris/Aeris.exe` |
| Windows ARM，例如骁龙电脑 | [Windows ARM64](https://impulseeee.github.io/mydive/upgrade/?platform=Windows-arm64) | 完整解压，再打开 `Aeris/Aeris.exe` |
| macOS 13 及以上，Apple M 系列 | [macOS Apple 芯片](https://impulseeee.github.io/mydive/upgrade/?platform=macOS-arm64) | 解压，将 `Aeris.app` 拖到「应用程序」，从那里打开 |
| macOS 13 及以上，Intel | [macOS Intel](https://impulseeee.github.io/mydive/upgrade/?platform=macOS-x64) | 同上 |
| 开发与自托管 | [完整源码 ZIP](https://impulseeee.github.io/mydive/upgrade/Aeris-1.1.0-Source-Pages.zip) | 见[从源码运行](#从源码运行) |

[下载 SHA-256 校验文件](https://impulseeee.github.io/mydive/upgrade/Aeris-SHA256.txt)

**网页版**　在[模型管理](https://impulseeee.github.io/mydive/#models)中填入自己的密钥。浏览器直接请求所选的 HTTPS 服务，服务端需要允许跨域访问（CORS）。网页不提供共享模型或额度。密钥与 MCP 连接配置只保留在当前页面内存中，刷新后需重新填写。默认不保存会话。

**桌面版**　内置离线语音转写和中英文 OCR。要使用本机 Ollama、stdio、全局快捷键、悬浮窗或操作电脑，请下载桌面版。对话模型需要单独配置。

### 用语音直接打开应用

桌面版从 1.1.0 起支持这项功能。升级时请完全退出旧版，再替换 Mac 上的 `Aeris.app` 或在 Windows 上解压新版到独立文件夹。首次使用语音时按系统提示允许麦克风。

1. 打开桌面版，在输入框外按住空格，说「打开浏览器」，然后松开。也可以点麦克风开始，再点一次结束。
2. Aeris 会直接打开系统默认浏览器，并显示「本机指令」。试试「打开计算器」或「帮我打开文件管理器」。也可以直接输入这些指令并发送。
3. 如果说完只出现文字，请到「设置 → 语音与朗读」检查「说完自动发送」和「直接打开应用」。两项默认开启。关闭「直接打开应用」即可停用本机快捷指令。

默认的离线转写可在本机完成识别。启动应用无需 API Key、共享屏幕、辅助功能权限或逐次确认。即使正在共享屏幕，这类指令也不会附加截图或发送给对话模型。若手动选用云端转写，录音将交给所选服务识别。

一次只说一个应用名称和打开动作，不要附加文件、链接或其他操作。支持默认浏览器、已安装在常用位置的 Chrome、Edge 和 Firefox、计算器、文件管理器以及文本编辑器。Mac 还支持 Safari、备忘录和日历。网页内容、模型回复、历史记录和工具结果不能触发启动。其他桌面动作和 MCP 工具仍需确认。网页版受浏览器限制，只能提供新标签页入口或桌面版下载指引。

### 文件校验与权限

这些测试构建没有开发者证书签名或 Apple 公证。macOS 包含本地临时签名。Windows SmartScreen 或 macOS Gatekeeper 可能阻止打开。请先核对文件来源。若系统拦截，可在本机使用下文的源码启动方式，无需关闭系统安全防护。

如果 Mac 提示「未打开 Aeris」，请先点「完成」。仅在已核对来源和校验值并信任该版本时，打开「系统设置 → 隐私与安全性」，找到刚被阻止的 Aeris，点击「仍要打开」并按系统提示确认。参见 [Apple 的说明](https://support.apple.com/zh-cn/102445)。

在压缩包所在目录运行以下命令之一，和同一发布版本的 `Aeris-SHA256.txt` 比对。不同架构的摘要不同，摘要用于检查文件是否完整，不能替代开发者证书。

```powershell
Get-FileHash -Algorithm SHA256 .\Aeris-1.1.0-Windows-x64.zip
```

```bash
shasum -a 256 Aeris-1.1.0-macOS-arm64.zip
```

- 在 Windows 上，请在系统隐私设置中允许桌面应用访问麦克风。系统保护界面和更高权限的窗口可能无法接收操作。
- 在 Mac 上，使用麦克风和屏幕时按提示授予对应权限。在「系统设置 → 隐私与安全性」检查「麦克风」「屏幕与系统音频录制」或「屏幕录制」。执行鼠标键盘动作时才需要「辅助功能」。修改权限后可能需要退出再打开 Aeris。
- 在网页中，使用支持屏幕共享的桌面浏览器，通过 HTTPS 或本机回环地址访问。浏览器会显示分享范围，建议优先选择单个窗口。移动浏览器可上传截图。

## 对话与模型

### 接入 DeepSeek

1. 在 [DeepSeek 开放平台](https://platform.deepseek.com/api_keys) 获取个人 API Key。只填入应用的密钥栏，不要粘贴在对话中。
2. 点击「模型管理 → DeepSeek Flash → 配置密钥」。官方地址为 `https://api.deepseek.com`，默认模型 ID 为 `deepseek-flash`。
3. 点击「测试连接」。应用会发出一次简短的实际请求，成功后点击「保存并使用」。模型测试、外部模型对话及第三方语音转写可能计费。
4. 开始新会话并尝试「请用计算器计算 2800 元先打 85 折再减 100 元的价格」。在调用卡中核对算式，点击「允许一次」。
5. 如要切换到 `deepseek-v4-pro`，可另建一个 DeepSeek 配置，选择该 ID。此预设使用文字识别读屏。打开「深度思考」会改变 DeepSeek 请求参数，接口返回的推理字段仅在本轮工具交互需要时回传，不写入会话记录。

模型名称和能力以 [DeepSeek 接口文档](https://api-docs.deepseek.com/) 和账户实际开放范围为准。没有有效密钥时，官方接口无法完成收费推理。应用不含任何用户密钥。

### 添加其他服务

在「模型管理 → 添加模型」中选择服务商。填入 API 基础地址、密钥和模型 ID。支持「获取列表」，未实现 `/models` 的服务可直接填模型 ID。切换服务地址或服务商时请重新输入密钥。测试连接只验证基础文本请求，图片和工具能力还需服务端实际支持。

| 服务 | 使用方式 |
| --- | --- |
| OpenAI、Gemini、通义千问、硅基流动、OpenRouter | 使用预设的 OpenAI Chat Completions 兼容地址 |
| Anthropic | 使用原生 Messages 接口和 `x-api-key` |
| Ollama | 本机启动 Ollama，确认已下载模型。使用 `http://127.0.0.1:11434/v1` 和本机模型 ID，通常无需密钥 |
| 其他兼容网关 | 选择「OpenAI 兼容」，填类似 `https://your-gateway.example/v1` 的基础地址。请求会发往该地址下的 `/chat/completions` |

模型对话支持流式返回、工具调用以及非流式 JSON 回退。请依据模型支持情况调整「视觉输入」和「工具调用」。只提供 OpenAI Responses 接口的服务需要兼容网关。外部地址应为 HTTPS，禁止在 URL 中放入账号、口令、查询参数或片段。在本机运行时，也能使用回环地址或私网 IP 的 HTTP 服务。

## 语音与屏幕

- **麦克风**　点击开始，再点一次结束。输入框外可以按住空格说话，松开结束。每段录音最长约两分钟。若要校对转写结果，在设置中关闭「说完自动发送」。
- **连续对话**　自动判断停顿，提交后用系统本地语音朗读，并重新开始收音。此模式会自动发送。使用耳机可以减少回声。点击停止或按 Esc 退出。
- **转写来源**　桌面包的「自动选择」优先使用 SenseVoiceSmall，在本机识别普通话、英语、粤语、日语、韩语。网页版可选择 DeepSeek 语音识别、OpenAI Whisper、兼容 `/audio/transcriptions` 的自有服务，或浏览器支持的语音识别。选用外部服务会发送录音。
- **朗读**　按系统可用的本地声音播放。可以在设置中试听、选声音、调速度。若没有中文声音，请在操作系统中安装中文语音包。
- **附件**　支持粘贴、拖入或选择 PNG、JPEG、WebP 和常见纯文本文件。图像会缩放，文本文件只在本轮随消息发送。
- **共享**　网页由你选择共享源。桌面版会暂时隐藏自身，读取主显示器。共享期间，发给模型的消息会附带一个快照。视觉模型接收图片，纯文本模型接收在设备上通过 Tesseract 识别的中英文文字。OCR 不能可靠理解图标和布局。
- **屏幕指引**（网页版为「仅指引」）　默认方式。支持视觉和工具的模型可在截图上标记位置，桌面版还会尝试短暂显示可穿透的目标标记。试试「请指出哪里可以导出这个表格」。
- **确认后操作**　桌面版选择具有视觉和工具能力的模型，打开「共享屏幕」，再从右上方选择「确认后操作」。在无敏感内容的测试窗口中试用「在输入框里输入会议纪要，先不要发送」。只支持主显示器上的单击、双击、滚动、单行文字和少量按键。每一步均展示提议，请核对完整参数和画面。允许操作后会重新截图并发送给模型，供它检查下一步。
- **停止**　切换会话会关闭共享并恢复指引模式。桌面版在操作前会检查画面时效、显示器和像素变化，鼠标操作还会核对指针位置。检查无法覆盖所有焦点变化和动态界面。请不要让助手输入密码、发送付款或执行其他敏感操作。停止操作无法撤回已经完成的步骤。

| 快捷键 | 功能 |
| --- | --- |
| `Space` | 在聊天页按住说话，输入框内仍可输入空格 |
| `Enter` / `Shift + Enter` | 发送 / 换行 |
| `Esc` | 在会话中停止当前任务并关闭共享 |
| `Ctrl / ⌘ + Shift + O` | 在应用内新建会话 |
| `Ctrl / ⌘ + Shift + Space` | 桌面全局语音快捷键，后台唤起时进入悬浮窗 |
| `Ctrl / ⌘ + Shift + X` | 桌面全局紧急停止并关闭共享 |

Windows 使用 Ctrl，Mac 使用 ⌘。若全局快捷键已被其他软件占用，设置页会提示注册失败。


## 双向 MCP

### 让 Aeris 使用工具

1. 打开「MCP 工具 → 添加服务」，选择 Streamable HTTP、旧版 SSE 或桌面版 stdio。
2. 网络服务需要完整的 MCP 端点。令牌栏只填令牌，程序会添加 Bearer 前缀。支持单个服务的 `mcpServers` JSON 导入。下方地址和令牌为占位内容，导入前换成自己的配置。无认证服务可省略 `headers`。
3. 选择「测试连接」，检查发现的工具，再选择「保存服务」。在服务详情可手动调用工具、检查参数、确认运行。内置工具箱提供计算器、世界时钟和字数统计。
4. 要让模型选择工具，请确认服务已启用、模型支持工具调用，且输入框旁的 MCP 开关已打开。模型每次调用工具都需要一次批准，超时或拒绝会停止该次任务。最多进行六轮工具交互。

```json
{
  "mcpServers": {
    "我的工具": {
      "type": "http",
      "url": "https://your-server.example/mcp",
      "headers": {
        "Authorization": "Bearer REPLACE_ME"
      }
    }
  }
}
```

远程 SSE 将 `type` 改为 `sse` 并填写真实 SSE 端点。当前支持 MCP 工具的发现和调用、文本结果与结构化结果转为文字。需要交互式 OAuth、任意自定义请求头、资源订阅或提示词目录的服务需另行适配。

**stdio 示例**　在桌面版中可以使用下面的配置连接随源码提供的工具箱样例。先在源码目录执行 `npm ci`。临时停用内置工具箱便于区分。将示例中的两条路径改成绝对路径，Windows 的反斜杠在 JSON 中需写成 `\\`。`node -p "process.execPath"` 可查询 Node 的可执行文件路径。

```json
{
  "mcpServers": {
    "本地示例工具箱": {
      "command": "/absolute/path/to/node",
      "args": ["/absolute/path/to/Aeris-1.1.0/tests/stdio-fixture.mjs"],
      "env": {}
    }
  }
}
```

本地服务拥有与你相同的账户权限。测试或首次保存时，系统对话框会展示程序和参数。授权并启用后，客户端在发现工具或发起对话时可自动启动它。敏感值请放入环境变量，避免写入命令参数。请核对程序来源，工具调用时的授权无法隔离程序启动时的行为。

### 让其他应用使用 Aeris

桌面版进入「设置 → 对外提供 MCP 服务」，打开「允许其他应用调用 Aeris」。在系统对话框确认后，点击「复制 MCP 配置」，将生成的 `mcpServers.aeris` 项合并到目标 MCP 客户端。保持 Aeris 运行。移动应用位置后请重新复制配置。

| 工具名 | 行为 |
| --- | --- |
| `ask_model` | 使用已选的模型回答 `prompt`，返回文字，不自动调用其他工具 |
| `capture_screen` | 核对 `reason` 并授权后向调用方返回主屏幕截图和短期有效的 `frameId` |
| `desktop_action` | 使用最新 `frameId` 提交单步动作。授权并执行后返回新截图及新 ID。坐标以左上角为原点，横纵均为 0 到 1000 |

桥接程序通过 `--mcp` 使用标准输入输出，和主应用之间使用仅监听回环的随机端口与会话令牌。每个外部请求都由桌面应用弹窗确认。重启后默认关闭。无需在其他应用中保存模型密钥。避免将这个配置反向添加到 Aeris 自己的工具列表。源码开发也可用 `npm run --silent mcp` 启动桥接，需保留正常的用户数据路径。

## 数据保护

| 数据 | 处理方式 |
| --- | --- |
| GitHub Pages 与静态网站 ZIP | 浏览器直接请求服务商。密钥、语音及 MCP 连接配置只放在页面内存中。启用历史记录后，该网站同源页面也可能读取本地会话，请谨慎开启 |
| 桌面版与带后端的源码版 | 模型密钥、语音密钥和 MCP 凭据与配置一起用 AES-256-GCM 加密。桌面版在系统密钥保险库可用时通过 Electron safeStorage 保护主密钥。其他情况下由本机用户数据目录的受限文件保存主密钥 |
| 带后端的源码版配置 | 在运行该应用的服务器上加密保存，通过浏览器专属 HttpOnly Cookie 隔离。清除 Cookie 或更换浏览器可能失去配置访问权。如需删除，建议先在应用设置里清除数据 |
| 文字对话、偏好和快捷指令 | 静态网站默认不保存会话。桌面版和带后端的源码版默认保存在当前设备的 localStorage 中，未另行加密。设置中可关闭保存、清空会话或清除所有数据。会话可导出 Markdown |
| 截图、录音、附件和工具内容 | 原始截图、音频和工具参数不单独写入会话历史。当前窗口内可能保留图片以便查看。附件名称、转写文字和回复中引用的信息可能出现在记录里 |
| 对外请求 | 模型会收到必要的上下文和启用的工具定义。授权工具会收到调用参数，结果可能被发送给模型。第三方服务的数据保留和计费由其自身规则决定 |

带后端的应用没有多用户账户体系。网页服务默认监听回环地址，适合个人使用。若在远程设备上部署，应放在带用户身份验证的 HTTPS 入口之后，限制网络出口，切勿将开发服务器直接暴露到公网。

## 从源码运行

建议使用 Node.js 24 和随附的 npm，最低版本为 Node.js 22.16。运行 npm 时需要联网下载锁定的依赖。若只使用桌面压缩包，不需要安装 Node.js。

```bash
npm ci
npm run build
npm start
```

浏览器访问 `http://127.0.0.1:3000`。开发模式为 `npm run dev`。可用 `npm start -- --port 8181 --data .aeris-local` 更改本机监听端口和配置路径。

桌面运行时，先在项目根目录执行下面的命令。前两步在已安装和构建过的目录可跳过。

```bash
npm ci
npm run build
npm run voice
npm run desktop
```

- `npm run voice` 可选。需有能解包 tar.bz2 的 `tar`，会下载约 155 MiB 的 SenseVoiceSmall 压缩文件，校验 SHA-256，并安装与当前系统架构对应的语音依赖。已有压缩包可用 `npm run voice -- --archive /path/to/model.tar.bz2`。省略此步骤时，可以在设置中选择已配置的外部转写服务。
- `npm run package` 在 `release/` 下生成当前平台的桌面目录。先构建前端，若要包含离线语音，先准备同一平台和架构的语音组件。Mac 本机构建需要可用的 `codesign`。在 Windows 或 macOS 本机打包最简单。
- `node scripts/notices.mjs` 根据当前安装的依赖更新第三方许可。
- 源码包不含依赖目录、用户数据、API Key、Electron 运行库或模型权重。可选的预览运行时 `server/runtime.mjs` 供预先配置好 llama.cpp、GGUF 与转写资源的环境使用。一般运行无需配置它。

### 静态部署

运行 `npm ci` 后，使用以下命令生成可部署到根目录或项目子目录的静态站点并在本机预览。

```bash
npm run build:pages
python3 -m http.server 4173 --bind 127.0.0.1 --directory dist-pages
```

将 `dist-pages/` 的内容连同 `.nojekyll` 一起放在静态主机上。这个仓库使用 `gh-pages` 分支根目录，源码在 `main` 分支。网页的 `download/` 路径会进入应用下载页。文件清单与发布地址在 `src/pages/release.json` 中。桌面下载指向 GitHub Pages 上的升级页，静态网页和源码 ZIP 的文件名含 `-Pages`，同时包含本次下载页改动。需要从两版完整安装包重新生成更新数据时，参阅 [生成升级页](scripts/upgrade/README.md)。

网页使用 Streamable HTTP 或 SSE 连接公网 MCP 服务。跨域服务需放行请求来源、HTTP 方法和实际使用的请求头，并按需向浏览器暴露 `Mcp-Session-Id` 等响应头。不支持浏览器直连的服务可使用桌面版或带后端的源码版。

### 验证

```bash
npm test
npx playwright install chromium
npm run test:ui
npm run test:desktop
```

核心和网页测试使用本地协议测试服务，不发送真实凭据，不依赖外部模型额度。桌面测试默认只检查启动并截图。测试目录内的鼠标键盘集成用例仅供一次性 Linux 虚拟显示环境使用，请不要在工作桌面上启用。

本次发布在 Linux 隔离显示环境验证了中文录音转写与本机指令分流（模拟系统启动接口）、截图和 OCR、语音与键盘交互、标注、鼠标输入、拒绝过期画面、紧急停止、MCP 工具与外部桥接。对 Windows 和 macOS 包进行了架构、资源和完整性检查。尚未在 Windows 或 Mac 真机上验收，也未使用个人 DeepSeek 密钥测试计费推理。

### 文件结构

| 路径 | 内容 |
| --- | --- |
| `src/`、`public/` | React 交互、声波、录音、读屏、模型管理、会话和授权卡片 |
| `server/` | 个人配置、模型协议、语音请求、MCP 客户端、逐步授权和桥接程序 |
| `desktop/` | Electron 隔离窗口、全局快捷键、屏幕校验、目标标记和原生操作 |
| `scripts/` | 生成图标、准备语音依赖、生成第三方声明和打包 |
| `tests/` | 协议、浏览器、桌面集成与可本地运行的工具样例 |

## 常见问题

- **HTTP 401 或 402**　核对 API Key 和模型服务余额。聊天产品订阅未必包含 API 额度。
- **模型能对话但拒绝图片或工具**　核对服务商发布的模型功能，按需关闭「视觉输入」或「工具调用」。纯文本模型可以通过 OCR 阅读截图文字。
- **stdio 启动失败**　使用程序绝对路径。确认工具所需运行环境已经安装，参数为 JSON 数组，程序将日志写入标准错误流。
- **屏幕操作被取消**　画面变化、超时或窗口焦点切换都可能使操作失效。请把目标移到主屏幕，等画面稳定后重新发出指令。
- **说「打开浏览器」后模型只给出操作说明**　检查是否在使用 1.1.0 或更新的桌面版，开启「直接打开应用」，然后单独说或输入「打开浏览器」，不要附带截图或网址。如果提示未找到默认浏览器，请先在系统中设置默认浏览器，或明确指定「打开 Safari」「打开 Edge」。
- **语音无法识别或朗读**　检查系统权限和输入设备，确认设置中转写来源可用。若无本地朗读声音，请安装语音包或使用文字回复。
- **网页请求本机服务失败**　静态网页版限制本机和局域网地址。请使用桌面版或在本机运行带后端的源码版。

## 第三方组件

离线转写使用阿里巴巴 FunAudioLLM / FunASR 的 [SenseVoiceSmall](https://github.com/FunAudioLLM/SenseVoice) 及 sherpa-onnx 发布的 int8 ONNX 版本。权重与词表按原样使用。详细许可和来源见 `scripts/speech/`、桌面资源目录的 `voice/` 和 `THIRD_PARTY_NOTICES.txt`。OCR 使用 Tesseract.js 及中英文语言数据。各模型商标和图标归各自权利人所有。
