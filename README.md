# 三体监工台 · Tri-Body Supervisor

本地运行的 AI 任务派工与审核工作台：把「规划 → 阅读/写作 → 审核 → 人工拍板」做成可追踪的队列，接入 Codex CLI（ChatGPT 登录）与 Gemini（Antigravity CLI，及已登录 Edge 的网页接力），并提供科研资料提取、Word / Excel 导出和手机扫码连接入口。

> 这是清理后的「监工台本体」源码包：早先实验性的圆桌（智能体办公室）模块、其 API Key 配置、专用浏览器登录态、缓存、运行数据与预编译二进制均已移除。

## 来源与许可

- 理念与原版来源：[AFangTeam/TriBody-Agents](https://github.com/AFangTeam/TriBody-Agents)（MIT License）。本项目在其「Gemini 协调 + Codex 执行 + Claude 按需把关」的三体协作理念基础上重制，并扩展出真实队列、手机连接、科研工作台等能力。
- 本仓库沿用原项目的 **MIT License**，全文见 [LICENSE](LICENSE)。

## 目录结构

| 路径 | 说明 |
|---|---|
| `server.js` | 本地 HTTP 服务与 REST 接口（状态、队列、派活、项目资料、偏好、规则、手机管理） |
| `queue.js` / `dispatch.js` / `handoff.js` / `routing.js` / `settings.js` | 任务队列、阶段状态机、交接记录、权重分工与设置校验 |
| `providers.js` / `identity.js` / `usage.js` / `web.js` | Codex CLI、Antigravity CLI、额度与用量、Edge 网页交接 |
| `research.js` / `papers.py` / `lan-cert.py` | 科研资料读取与导出、局域网 HTTPS 证书生成 |
| `phone.js` / `quick.js` | 手机入口：Tailscale Funnel / 私网、Cloudflare 临时入口、局域网直连与配对 |
| `GeminiWindow.cs` / `LocalOcr.cs` | Edge 网页交接与 Windows OCR 的 C# 源码（配合 `build-web.ps1` / `build-ocr.ps1` 编译） |
| `bridge/` | 用户态 Tailscale（tsnet）桥接程序的 Go 源码 |
| `public/` | 监工台前端（3D 三体轨道、仪表盘、队列、研究预览、手机端与配对页） |
| `*.test.js` | 离线回归测试（`node --test *.test.js`） |
| `agents.rules.md` | 可在界面里编辑保存的派活规则 |
| `config.example.json` | 配置占位示例（不含任何真实值，本体运行不需要） |
| `start.bat` / `serve.ps1` / `restart-8770.cmd` | Windows 启动与重启脚本 |
| `手机使用说明.md` | 小米手机连接说明（Funnel / 临时入口 / 私网 / 局域网） |
| `bin/` | 预编译二进制目录；源码包只保留 `bin/README.md` 说明，不含可执行文件 |
| `data/`、`work/` | 运行时自动生成的数据库、证书、导出与临时文件（**不要提交**，已在 `.gitignore` 忽略） |

## 运行环境

- Windows 10 / 11（网页接力、OCR、局域网证书等依赖 Windows）。
- Node.js 24（使用内置 `node:sqlite`，无需 `npm install`）。
- PowerShell（`start.bat` 调用 `serve.ps1`，自动定位本机 Node 与 `codex.exe`）。
- Codex CLI：已用 ChatGPT 账号 `codex login` 登录（只使用只读临时会话）。
- Gemini：`bin/agy.exe`（Antigravity CLI）与/或已登录中文 Edge 的 `bin/GeminiWindow.exe`。
- 本机 Python（`papers.py` 文档提取与导出；`lan-cert.py` 生成本机 HTTPS 证书）。
- 可选：Go ≥ 1.27.5 构建 `bridge/`；Cloudflare `cloudflared.exe` 用于临时公网入口。

## 快速开始

1. 按 [bin/README.md](bin/README.md) 补齐 `bin/` 下的可执行文件（`GeminiWindow.exe`、`LocalOcr.exe`、`TribodyBridge.exe`、`agy.exe`、`cloudflared.exe`）。缺少部分文件时服务仍可启动，对应工具在状态接口中显示为未安装。
2. 双击 `start.bat`，浏览器打开 <http://127.0.0.1:8770/>。电脑管理入口只监听本机。
3. 数据保存在 `data/tasks.sqlite`，导出写入 `data/exports`，手机证书与 Tailscale 状态在 `data/mobile`。备份前请先正常停止服务，保留整个 `data` 文件夹。
4. 手机连接见 [手机使用说明.md](手机使用说明.md)：可在「手机连接」里按需开启 Tailscale Funnel 固定公网、Cloudflare 临时入口、局域网或 Tailscale 私网入口。固定公网复用内置用户态 `tsnet`（`bin/TribodyBridge.exe`），不安装 Windows 全局 VPN。
5. 保持服务窗口开启，页面关闭不会停止任务。需要重启加载新代码时使用 `restart-8770.cmd`。

## 配置与密钥

- 监工台本体通过本机 CLI 登录态工作，**不需要 API Key**，仓库中不含任何密钥、Cookie、Token 或证书私钥。
- `config.example.json` 只是占位示例：如果自行扩展 API 模型接入，可复制为 `config.json` 再填写自己的值（`config.json`、`.env`、`data/`、`work/`、`bin/` 均已被 `.gitignore` 忽略）。
- 若你要把本项目推送到公开仓库，请先确认 `data/`、`work/`、`bin/`、`config.json` 没有被加入版本控制；`data/mobile` 内含本机证书私钥，`data/tasks.sqlite` 含任务原文与手机配对记录。

## 科研工作台快速上手

1. 在“新建任务”中选择项目。内置的默认项目目录在 `research.js` 的 `projects` 数组中定义，请按本机实际路径修改；也可以在页面里登记其他本地目录，或临时选择文件/文件夹。移除入口不删除原文件。队列上方可按项目筛选任务和日志。
2. 按文件名或子目录筛选，勾选资料后点“提取到预览”。只在本机读取，勾选和提取不会提交模型。可以分次加入材料，预览文字可修改；切换项目时注意保留预览。项目列表最多 5000 个文件、1800 个目录，单文件上限 64 MB。手机仅可选取已登记的项目，添加与移除目录请在电脑端完成。
3. 支持 PDF、DOCX、XLSX、TXT、MD、CSV、PNG、JPG、BMP、TIFF、WebP。范围从 1 开始，包含起止两端，作用于本次选中的每份资料。PDF 按文件页码，Word 按正文块（段落、空段或表格），Excel 按可见工作表的行号，可指定表名。公式保留表达式，不重算。旧 DOC、XLS、图片中的地质关系、文档中的批注或嵌图不自动解析。
4. PDF 文本稀少且含图时自动尝试本机 Windows OCR，也可勾选强制 OCR，每次最多 20 页。OCR 只提供文字，请核对断词、正负号、小数点和单位。预览最多提交 9 万字符，网页版连同规则、规划和前稿最多 1.8 万字符。超长请分段或按页分别提取，不会自动截断并发送。
5. 可选文献精读、论文撰写、英文润色、引用核查、模拟审稿、数据核对、综述整合，或自定义任务；模板可以修改。建议首次选择一篇论文的 2–3 页，核对预览后再加入真实队列。模型只处理提交文字，不会自行访问原文件或联网检索。
6. 审核上限 1–5 轮，界面默认 2 轮。首轮包含规划、阅读写作、审核。仅审核首行明确为 `REVIEW=REVISE` 且仍有轮次时，自动把前稿和意见交给写作方，再审核。通过、需要补证、反馈格式含糊或达到上限都转人工，不自动放行。剩余轮次内可填意见后“退回修改”。每次返修会再调用两个阶段，消耗相应额度。可停止或重试，历史版本保留。
7. 详情中可手动下载 Word 或 Excel（注明审批状态）。新任务默认勾选两种格式，人工通过后自动写入项目 `data/exports`。Word 包括任务、规划、稿件、审核、历史和材料；Excel 包括任务与稿件、核查表、调用记录。核查表从模型输出的 Markdown 表格提取，未提供表格时可能只有标题行。导出包含输入材料，外发前请检查。旧任务仅手动导出。

## 模型卡与分工设置

第三张卡点击“调整权重与职能”。默认自动分配。手动模式可以拖动滑块，两个权重合计 100%，逐一指定规划、阅读写作、审核的负责人，每阶段可写 500 字以内的补充要求。权重表示意见分歧时谁主导取舍，执行顺序由阶段负责人决定。权重为零的模型不参与。设置保存在 `data/tasks.sqlite` 的 preferences 表。保存后只影响新任务，正在运行和已入队的任务保留原有设置。

空闲时展示新任务预计分工。Codex 从本机官方 CLI 的 `account/read` 和 `model/list` 读取套餐及默认模型，识别成功后按任务保存模型并传给 `codex exec`；未识别时使用 CLI 默认模型。Gemini CLI 套餐可手动标注，不从网页账号推断。CLI 额度为零且启用网页接力时，空闲卡片标出最近网页记录，实际运行时重新读取网页。权重与额度分开。Codex 通过官方 CLI 的 `account/rateLimits/read` 读取账户限额，列出各窗口剩余百分比及本机时间；无独立网页读数时标为未知。Gemini CLI 从 `agy usage --json` 读取，网页版通过独立 Edge 窗口读取设置中的用量限额（服务启动、网页任务结束、点击刷新时会短暂打开窗口）。页面打开且队列空闲时约每五分钟刷新 CLI。网页以最近读取时间为准，已到重置时间的旧读数标为未知。

## 自动切换和分工

提交任务前可关闭“CLI 余量为零时，自动使用 Edge 已登录的 Gemini 网页版”。开启后仅在官方 CLI 明确返回零余量时切换。查询失败、超时或生成中断不触发网页重发。旧任务沿用原开关。网页回复不确定时请先查看原对话，再决定是否重发。

| 接入与套餐 | Codex / Gemini | 分工 |
|---|---|---|
| CLI Plus、Pro、Ultra | 50 / 50 | Gemini 完成证据梳理、写作和自检。Codex 规划、复核。 |
| CLI 未知、免费 | 55 / 45、60 / 40 | Gemini 提交完整初稿，Codex 修订和定稿。 |
| 网页 Pro、Ultra | 60 / 40 | Gemini 写完整初稿，Codex 修订和定稿。 |
| 网页 Plus | 70 / 30 | Gemini 提取证据并起草。Codex 独立核对、裁定措辞并给定稿。 |
| 网页未识别、免费 | 75 / 25、80 / 20 | Gemini 提供证据和候选句，Codex 从材料独立写定稿。 |

百分比表示职责策略，不代表模型跑分、用量比例或服务商官方等级。CLI 额度查询没有提供可靠套餐字段，按任务手动指定，默认未知。网页读取 Edge 当前账号公开显示的套餐徽标，无徽标按未知。网页与 CLI 账号可能不同。项目不会切换账号、购买点数或读取凭据。

网页版使用项目内 `GeminiWindow.cs` 和 `bin/GeminiWindow.exe`，可用 `build-web.ps1` 重新构建。仅针对 Windows 上已登录的中文 Edge，验证过 Plus / Helium。需要桌面处于解锁状态。运行时保留独立窗口供核对，请勿切换该窗口的标签或编辑对话。提示含目标、规则、原文、规划等，合计最多 18000 字符。网页可能保留历史。浏览器布局或文案变化、登录提示、已有草稿、网页额度不足或回复缺少对应标记时可能暂停。网页文字按纯文本读取，复杂排版可能丢失。服务停止无法撤回已提交的内容。

## 操作与限制

1. 支持上方列出的本地文件和粘贴文字。未接入音视频及自动联网检索。
2. 自动模式下规划和审核由 Codex 执行。写作默认 Gemini Helium Low，也可选 Hydrogen Medium 或手动选 Codex。任务提交后立即排队，先进先出，单任务串行。即使 Gemini 无额度，规划也会使用 ChatGPT 额度。原文、派活规则副本和前序结果按阶段传递，均在本机明文保存；只提交允许交给相应服务的材料。
3. CLI 每次生成最长 240 秒，网页助手最长 210 秒，额度查询另限 45 秒。可选临时网络错误自动重试一次。遇到额度用尽、无法确认额度、超时、输出异常或登录失败会暂停。点击停止可取消排队或终止当前 CLI 进程树，已发送的请求可能仍计入用量。服务重启后未结束任务转暂停，手动重试会重新请求当前阶段。
4. 查看详情可读各阶段原文、用量和错误。审核结果只供参考，必须由人点通过或驳回。驳回结束本任务，修订后新建任务。用量按 CLI 回报记录，失败或未回报项未知。Codex 圆环显示首个账户窗口余量；Gemini 圆环显示当前路线的剩余额度。真实模式的流光仅在模型调用中显示，蓝色代表 Gemini，绿色代表 Codex。额度查询和待审核任务不触发流光。
5. “查看演示”保留原有示例、动画、模拟插话及 Claude 关卡。演示只在浏览器内运行，切换模式不停止后台任务。旧界面的语言切换仅覆盖部分文案。

## 测试与维护

- 运行 `node --test *.test.js` 可离线回归（队列、分工、路由、交接、设置、手机配对等）。
- `public/app.js` 共享原画布和演示逻辑，`public/live.js` 连接真实服务；`queue.js` 管理阶段和停止条件，`web.js` 管理网页交接，`routing.js` 定义权重和职责，`providers.js` 按固定白名单注册模型。扩展写作模型时提供 `label`、`file`、`run(prompt, signal)` 和可选 `quota(signal)`，返回 `text`、`usage`、`session`；新增服务前请单独核对认证和费用。
- 禁止在浏览器提交命令行；`/api/exec` 只接受受控任务参数，跨站请求与错误来源会被拒绝。
- 原版 `serve.ps1` 的 `/api/exec` 固定返回 501，原 `app.js` 启动时使用内置任务、没有恢复已存队列；`-LanMode` 参数未实现。这些在现版本中已由 Node 服务与真实队列替代。

## 致谢与安全提示

- 感谢 [AFangTeam/TriBody-Agents](https://github.com/AFangTeam/TriBody-Agents) 提供的三体协作理念与原版前端。
- 只在自己的设备上启用手机配对，不要将电脑管理入口转发到公网。CLI 自身可能保留会话数据。
- Google 官方资料见[个人版迁移说明](https://developers.google.com/gemini-code-assist/docs/deprecations/code-assist-individuals)与 [Antigravity 非交互模式](https://antigravity.google/docs/cli/headless/)。

## 制作说明

- 源自 [AFangTeam/TriBody-Agents](https://github.com/AFangTeam/TriBody-Agents)（MIT License），保留原 LICENSE。
- 本仓库的改造由 Codex 完成，派活与验收由 Muse（诺诺）负责。
