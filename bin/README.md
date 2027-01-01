# bin 目录说明

源码包不包含预编译二进制与第三方可执行文件，请按需自行构建或从官方渠道下载后放入本目录（该目录下的文件已被 `.gitignore` 忽略，不会误提交）：

| 文件名 | 用途 | 获取方式 |
|---|---|---|
| `GeminiWindow.exe` | Edge 网页接力（Gemini 网页版）与网页用量读取 | 运行 `powershell -ExecutionPolicy Bypass -File .\build-web.ps1`，由 `GeminiWindow.cs` 编译 |
| `LocalOcr.exe` | 本机 Windows OCR（扫描版 PDF） | 运行 `powershell -ExecutionPolicy Bypass -File .\build-ocr.ps1`，由 `LocalOcr.cs` 编译 |
| `TribodyBridge.exe` | 手机入口：用户态 Tailscale（tsnet）私网 / Funnel，及二维码输出 | 安装 Go 1.27.5+ 后在 `bridge/` 执行 `go build -o ..\bin\TribodyBridge.exe .`（第三方许可见 `bridge/THIRD_PARTY_NOTICES.md`） |
| `agy.exe` | Antigravity（Gemini）CLI | 从 Google 官方渠道下载对应版本（原项目验证版本为 1.6.4，并核验官方 SHA-512） |
| `cloudflared.exe` | 免费临时公网入口（Cloudflare Quick Tunnel） | 从 Cloudflare 官方发布页下载 |

缺少某些二进制时，监工台本体仍可启动：状态接口会把对应工具标记为“未安装”，相关功能在使用时提示缺少组件。
