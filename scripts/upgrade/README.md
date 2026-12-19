# 桌面版离线合成与校验

[官方下载中心](https://impulseeee.github.io/mydive/download/) 直接提供各平台的完整安装包。本目录保留旧版增量更新生成器，供需要复现历史分发流程的开发者使用。生成器将用户选择的 1.0.0 或 1.1.0 桌面 ZIP 与同架构的更新数据合成为 1.2.0 ZIP。已有原包时只需下载对应的增量数据。没有旧包时，可以在页面上取得对应的 GitHub Release 原包，无需安装。

浏览器只从同一站点获取分块清单和一份更新数据。它会依次检查旧包、更新数据和生成文件的长度与 SHA-256。验证通过后才提供下载。原文件不会上传、解压、运行或被修改。页面需要支持 Web Crypto 的现代桌面浏览器，建议使用 HTTPS。校验值可以核对文件是否完整，无法替代代码签名或 Apple 公证。

## 重新生成分发文件

需要 Python 3.11 或更高版本，以及两个版本各四个原始桌面 ZIP。请使用 `desktop-hashes.json` 对应的文件。生成器只使用标准库，按 ZIP 原始数据中的相同字节段建立索引，不提取压缩包中的任何文件。每条记录依次为数据源、偏移量和字节数。数据源 0 表示旧包，1 表示更新文件。

1. 在项目根目录运行 `npm ci` 和 `npm run build:pages`。
2. 将 1.0.0 和 1.2.0 的桌面 ZIP 分别放入 `release/old` 和 `release/new`。保留原始文件名。可选地将 1.1.0 原始桌面 ZIP 放入 `release/previous`，命令末尾追加 `--previous release/previous` 即可同时支持从 1.1.0 升级。
3. 运行以下命令。生成器会验证两个版本的摘要，并在写入更新数据前验证重组结果。

```bash
python3 scripts/upgrade/generate.py release/old release/new dist-pages/upgrade
```

如需在同一目录提供网页和源码，先将网站构建目录（不含 `upgrade`）和当前源码分别归档为 `Aeris-1.2.0-Web-Pages.zip` 与 `Aeris-1.2.0-Source-Pages.zip`，然后在上述命令末尾追加 `--archives release/pages`。这两个文件应放在 `release/pages` 下。输出的 `Aeris-SHA256.txt` 会同时列出桌面版、网页版和源码的摘要。

运行 `python3 -m http.server 4173 --bind 127.0.0.1 --directory dist-pages`，在本机打开 `http://127.0.0.1:4173/upgrade/` 验证。运行 `npm run test:ui` 会先重新生成 `dist-pages`，应当在最后生成更新数据前执行。

正式网站的下载链接设置在 `src/pages/release.json` 中。发布正式网站时只需使用 `npm run build:pages` 的输出。若要单独测试增量更新功能，请在单独的构建目录运行以上步骤。
