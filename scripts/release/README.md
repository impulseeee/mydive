# 用 GitHub Actions 发布 Aeris 完整安装包

在 [Aeris Release](https://github.com/impulseeee/mydive/actions/workflows/release.yml) 选择 **Run workflow**，分支选 `main`。当前发布计划对应 [v1.2.0](https://github.com/impulseeee/mydive/releases/tag/v1.2.0)。工作流只在手动发起时运行，每次使用 GitHub 为本次任务提供的 `GITHUB_TOKEN`。无需添加个人访问令牌、模型密钥或 Apple 凭据。仓库需要允许 Actions 和本次任务的 `contents: write` 权限。

## 工作流会做什么

1. 检查 `package.json` 和 `plan.json` 中的版本，核对已有发布标签的提交。仅处理清单中的四个桌面完整 ZIP、网页版 ZIP、源码 ZIP 和 SHA-256 校验文件。
2. 从 `inputs_commit` 固定的公开网页分支取得发布数据。1.2.0 的桌面包已经在本机打包、记录了校验值。为保留完全相同的字节，运行器从存档和已校验的差异数据恢复完整 ZIP。过程只按范围读取文件，不安装、不运行归档内的软件。下载者不需要任何旧版。
3. 上传前复核所有大小、SHA-256、ZIP 的 CRC 和源码提交。只上传缺少的附件，保留其他文件。遇到同名但内容不同的文件，任务会停止。网络中断后重新运行会跳过已正确上传的附件。
4. 在不携带令牌的情况下，逐个从公开链接下载并校验。只有全部成功，且原发布说明未被其他人改动，才会将说明更新为 `docs/RELEASE.md`。任务摘要会列出七个链接。不会改写标签或强制推送任何分支。

## 本机检查

使用 Python 3.11 或更高版本和 curl，运行 `python3 -I scripts/release/publish.py prepare`。输出在 `release/v1.2.0/`，需要约 2 GiB 可用空间。运行 `python3 -I scripts/release/publish.py verify` 可在发布后重新检查公开下载。两条命令都不会上传文件。

## 后续版本

本工作流发布已验证的文件，不会自动选择最新的标签。准备其他版本时，先创建目标版本的标签和发布页，更新版本、发布说明和 `plan.json` 中的发布编号、标签提交、归档提交、原说明摘要及新文件清单。构建数据的格式见 [分发文件生成器](../upgrade/README.md)。用 `prepare` 检查所有文件后再从 `main` 发起发布。不得通过改动旧版校验值覆盖已经发布的安装包。
