# 砚边英语网站：从静态站到云端后端的完整制作体系

> 整理日期：2026-12-15
> 记录范围：从“把原网站迁移到 Qoder 网站”开始，到 hero、仪表盘、词汇小测、阅读查词、AI 错题情报、演示数据、云端同步、Node/SQLite 后端、Railway 部署与 WorkBuddy 协作验收。
> 目标：让后续任何人或 Agent 都能直接从这套经验起步，少踩坑、少返工，并能把同一套方法复用在其他静态站 + 轻量后端项目上。

---

## 1. 总原则

1. **先保原有功能，再新增**：新增功能优先用独立脚本/样式/注入点，尽量不改原页面结构和业务逻辑。
2. **状态只有一个真相源**：学习数据统一存 `localStorage` 的 `yansbian_study_v1`；云端同步只做可选镜像/备份，本地模式必须仍能独立工作。
3. **UI、文案、数据结构分开**：卡片短结论与播报长文案不能共用一份会撑破布局的文本；AI 文案不能直接写死进布局。
4. **密钥永不进前端/仓库/日志**：所有 LLM Key 只放 Railway/VPS 环境变量；前端只请求自己的 HTTPS 后端。
5. **每次改动都要有证据**：本地检查 + 线上文件检查 + 浏览器截图/DOM 数据 + 回归测试，缺一不可。
6. **缓存版本化**：改哪个脚本/CSS 就给哪个资源 bump `?v=`，用 `?r=` 新参数打开线上页；不要清空用户 localStorage。
7. **协作分工明确**：DSH 负责策划、代码审查与验收；WorkBuddy 负责实现、部署执行、交叉审核与知识沉淀。
8. **不反复撞阻塞**：没有平台登录凭据时，写清阻塞并停，不要重复安装 CLI、重复试同一个平台。

---

## 2. 项目结构与当前地址

### 2.1 本地路径

- 正式静态站仓库：`C:\Users\Walon Ashford\Desktop\我的英语网站`
- 桌面设计副本：`C:\Users\Walon Ashford\Desktop\我的英语网站-桌面首屏设计`
- 后端目录：`C:\Users\Walon Ashford\Desktop\我的英语网站\backend`
- 部署知识条目：`backend/docs/dsh-workbuddy-collab-deploy.md`
- 前端主文件：`index.html`、`app.js`、`app2.js`、`dash-home.js/.css`、`hero-deck.js/.css`、`vocab-quiz.js/.css`、`intel-view.js`、`intel-ai.js`、`cloud.js/.css`
- 后端：`backend/src/config.js`、`app.js`、`server.js`、`db.js`、`routes/auth.js`、`routes/state.js`、`routes/ai.js`、`lib/security.js`、`lib/auth.js`、`lib/ai.js`、`test/`

### 2.2 线上地址

- 正式前端（GitHub Pages）：`https://asford-hhu.github.io/yanbian-english/`
- 后端（Railway）：`https://yanbian-english-backend-production.up.railway.app`
- Railway 项目：`yanbian-english-backend`；项目 ID `317e79ca-9b06-4c8b-9b40-061d62671b14`；服务 ID `3512cde5-5bde-46d9-8cd6-ad129677caa6`；区域 `ams`；持久卷 `/data`
- WorkBuddy 资料库入口：`https://www.workbuddy.cn/space/d/Ui34d5E9eLhneR0cug0CL2`
- Qoder 临时站点 `https://yanbian-english-notebook-cvatk389l03.qoder.website/` 属旧静态快照，云同步以 GitHub Pages 为准。

### 2.3 技术栈

- 前端：原生 HTML/CSS/JS；可选 Three.js 3D 词关系图；localStorage 单键状态；无构建步骤。
- 后端：Node 22 ESM + Express 4 + better-sqlite3（SQLite，WAL）；zod 输入校验；RSA/密码哈希/会话 token；可选 DashScope/Qwen OpenAI-compatible 代理。
- 部署：GitHub Pages（免费静态）+ Railway（Node + 卷）；备选 VPS + Docker Compose + Caddy；备份用 SQLite 在线快照。

---

## 3. 从原站到 Qoder 网站的经验

1. **迁移/改版不要直接覆盖原站**：先复制到桌面副本或独立分支，保留原站可回退。
2. **Qoder 只负责打包发布时，给它最小指令**：明确“只打包 + 发布，不改源码，不复用旧 zip”，并让它回报 zip 名、`publishOperationId`、线上文件核对结果。
3. **全量上传有大小限制**：Qoder 站点上传 43MB 音频/视频容易超时；把大资源移到 `audio-hold/`、`video-hold/`，或走 GitHub Pages 资源，主包控制在 ~12MB。
4. **发布缓存问题**：CDN 会缓存 `index.html`；改完资源后同时 bump 资源 `?v=`，并提示用户用新 `?r=...` 或 Ctrl+F5；必要时让发布方 purge cache。
5. **版本核对**：线上必须核对 `index.html` 中的脚本版本号 + 实际 JS/CSS 内容，而不能只看“发布成功”提示。
6. **旧站点/旧 Qoder 站会落后**：上线后把正式域名锁定到 GitHub Pages；旧临时站只做预览，不混用 CLI/后端配置。

---

## 4. 前端体系

### 4.1 页面与模块

- 首屏 hero：桌面视频/背景 + 大字标题 + 右侧目录/词关系图；`hero-deck.js/.css` 是独立增强层。
- 主导航：概览、研习、阅读、写作、词汇、听说、错题本、模考、进度、资源、英文音乐、外刊速览；模块在侧边栏展开为 panel。
- 主面板：`dash-home.js/.css` 负责概览卡片、AI 播报、近 7 天词量、外刊、每日一句、四个动作卡；12 列 grid，窄屏降级。
- 功能脚本：
  - `vocab-quiz.js/.css`：词汇随机小测、历史记录、错词列表、错词进入错题本。
  - `dict-pop.js/.css`：阅读文章点词查词、发音、加入生词本。
  - `intel-view.js`、`intel-ai.js`：错题本六轴雷达、词汇保持率曲线、AI 错题情报与本地兜底。
  - `cloud.js/.css`：登录/注册、云端状态同步、数据管理弹窗。

### 4.2 状态与渲染

- 状态键：`localStorage['yansbian_study_v1']`；状态包含打卡、答题、词量、错题、收藏、练习统计等。
- 全局对象：`window.__YANBIAN__`（`$`、`$$`、`esc`、`getS`、`save`、`toast`、`speak`、`speakWord`、`addMistake`、`RENDERERS`、`navigate`、`DATA`）。
- 视图：`section.view[id="view-*"]`；`RENDERERS[view]` 渲染；新增 view 必须同时加 `VIEW_META`（`app.js:336`），否则导航静默回 dashboard。
- 重渲染：阅读/错题/词汇面板会被整体替换；依赖 DOM 的增强脚本（查词、intel、cloud、hero）必须用 `MutationObserver` 监听父容器或 `setInterval` 兜底，**不要只监听会被替换的内部节点**。
- 演示数据：`demo-seed.js` 首次访问注入合理演示数据；用户点“用自己的记录开始”写入 `yansbian_demo_off` 并清库；演示数据不上传云端。
- 版本策略：只 bump 变更过的脚本/CSS 的 `?v=`；不要清空 localStorage。测试用 `?r=新参数` 绕过 HTML 缓存。

### 4.3 UI/设计规范（本项目）

- 风格：暗色石墨/夜城底 + 亮色便当卡片（紫、青、蓝、绿、玫红、黄油）；避免金边/朱砂红；浅色主题保持纸感。
- 布局：`dash-home.css` 12 列 3 行 areas；行高 `minmax(176px,1.05fr)`，否则卡片会被压成 85px。`.dh` 上挂 CSS 变量；`.dh > *` 不要给 fixed 浮层设 `position:relative`，需 `.dh > .dh-brief{position:fixed;inset:0;z-index:900}` 覆盖。
- 首屏/面板：首屏只桌面显示 hero（`matchMedia('(min-width:721px)')`）；手机端禁用 hero 增强，原站正常。打开 panel 时把 panel 变成滚动容器、顶部日期条 sticky，并在入场动画后 `scrollTop=0`（320/900/1600ms 三次归位）。
- 防重叠：所有 `.dh-card{min-width:0;min-height:0;overflow:hidden}`；宽屏 `@media(min-width:1500px)` 固定列跨度；新闻封面 `max-width:38%`、标题行数限制；不要依赖“看起来没重叠”凭感觉，跑 DOM 重叠检测。
- 雷达/曲线：雷达数字要细（font-weight 300~400、10~11px、opacity ~0.72），雷达 SVG 尺寸至少 ~236×236；保持率曲线 `viewBox` 与容器比例一致，自动纵轴范围并显示“纵轴 20–84%”之类说明；七轴/三轴“一碰就满”会把雷达画成小三角，需调整归一化公式并保留差值。
- 播报：卡片短结论与播报长文案分离；播报默认只用系统/在线优先音色，不因为“没等到 onstart”短时间频繁换声；当前“均衡”稳定，避免回到不稳定的 free 模型。
- 文案：不写“AI 味”套话；AI 复盘必须引用真实 facts 的数字，前端/后端做数字白名单校验；无 key 时降级为本地估算，不阻断核心功能。

### 4.4 关键 bug 与修法

| 现象 | 根因 | 修法 |
|---|---|---|
| 查词弹窗卡在“查词中” | 外部词典 API 超时 | `Promise.race` 限制英文层 3s，回落本地词库/中文接口 |
| 点弹窗按钮先关弹窗 | document 捕获监听抢事件 | 监听内 `closest('.dict-pop')` 提前 return |
| 生词本不显示库外词 | 只查静态词库 | `S.vocabExtra` 存词，`matches()` 补伪卡片 |
| 播报一句未开始就换声 | 800ms 看门狗过短 | 延长等待，减少候选，避免并发播放；单实例 `hardStop` |
| 首开面板内容被顶掉 45px | 入场动画滚动/布局时序 | panel 滚动容器 + 顶部 sticky + 延迟 scrollTop=0 |
| 宽屏卡片重叠 | news 封面/标题溢出 grid | `min-width:0;overflow:hidden`，封面限宽，行高/列跨度固定 |
| AI 错题情报显示旧 07:00 文案 | 前端数字白名单误杀/旧缓存 | 核对 facts 数字白名单；只把真正越权数字判失败；后端重试仅一次 |
| 词汇历史“错词 0” | 只统计“错词重练模式” | 改为 `hasWrongWords(r)`，按轮次实际错词统计 |
| 新版本网页不生效 | 只发布新文件，HTML 缓存/CDN | bump `?v=`；用 `?r=` / Ctrl+F5；发布后核对线上内容 |

---

## 5. 后端体系

### 5.1 目录

```
backend/
  package.json
  src/
    app.js server.js config.js db.js migrate.js
    lib/auth.js security.js ai.js logger.js rateLimit.js validate.js
    routes/auth.js state.js ai.js
  scripts/backup.mjs
  test/
  Dockerfile docker-compose.yml docker-entrypoint.sh Caddyfile railway.json
  .env.example frontend-config.example.js
  docs/
```

### 5.2 数据模型

- `users`：用户账户、密码哈希。
- `sessions`：会话 token（数据库存 hash），cookie 仅存随机 token；HttpOnly + SameSite + Secure 策略。
- `user_state`：用户状态 JSON、`baseVersion` 乐观并发版本。
- `state_revisions`：状态历史（用于冲突/导出；定期裁剪尚未实现）。
- `ai_reports`：AI 复盘记录（可审计）。
- `audit_log`、`rate_limits`：操作审计与限流。

### 5.3 API 约定

- `GET /healthz` → `{ok:true}`
- `POST /api/auth/register`、`POST /api/auth/login`、`POST /api/auth/logout`、`GET /api/auth/me`
- `GET /api/state`、`PUT /api/state`（带 `baseVersion`）、`GET /api/state/export`
- 版本冲突返回 **409**，响应带服务端最新状态/版本，前端显示“已合并云端更新”。
- `POST /api/ai/coach`：服务端转发模型，返回 `source: agent` 或 `source: none`；无 Key 时 `source:none, reason:no-key`，前端本地兜底。
- CORS 白名单来自 `ALLOWED_ORIGINS`（GitHub Pages + 旧 Qoder 站点）；`COOKIE_SAMESITE=None` + `COOKIE_SECURE=true`；`TRUST_PROXY=1`，不要用 `true`。
- 所有输入用 zod/校验层；错误响应不泄露堆栈；日志脱敏；登录/注册/AI 有限流。

### 5.4 安全清单

- 密码 `crypto.scrypt` 哈希，永不明文存储。
- 会话 token 随机生成，数据库只存 hash；cookie `HttpOnly`。
- Key 只放后端环境变量；不写前端、README、git、日志、提示词。
- 前端仓库搜索风险：`sk-ws-`、`DASHSCOPE_API_KEY`、`maas.aliyuncs.com` 应为 0 命中；`api/intel.js` 等仅服务端读取 `process.env`。
- Key 若进入聊天/截图，应立即在百炼后台轮换并更新 Railway；不要复用暴露 Key。
- 备份使用 `better-sqlite3` `db.backup()` 生成一致性快照；不要直接 `cp` WAL 数据库。

### 5.5 部署（Railway）

- Dockerfile 不要写 `VOLUME ["/data"]`（Railway 会拒绝）；卷通过 Railway 项目页面/CLI 挂载 `/data`。
- Railway 环境变量：`NODE_ENV=production`、`HOST=0.0.0.0`、`DB_PATH=/data/yanbian.db`、`RAILWAY_RUN_UID=0`、`TRUST_PROXY=1`、`COOKIE_SECURE=true`、`COOKIE_SAMESITE=None`、`ALLOW_MISSING_ORIGIN=false`、`ALLOWED_ORIGINS=...`、`DASHSCOPE_API_KEY=...`（可选）。
- 前端 `index.html` 注入：`<script>window.YANBIAN_API_BASE='https://yanbian-english-backend-production.up.railway.app';</script>`，且要在 `cloud.js` 之前。
- Railway 的 `PORT` 由平台注入；`railway.json` 用 `/healthz` 做健康检查，`ON_FAILURE` 重启。
- 部署验收：`/healthz` 200；CORS 预检/Origin 200；注册/登录/状态读写/409 冲突/AI 成功与无 Key 降级；`npm test` 10/10。

### 5.6 费用（重要）

- **GitHub Pages**：当前静态站免费。
- **Railway**：截图显示当前为 Trial，剩余约 30 天/5 美元额度；试用结束或额度用完需升级付费或迁移 VPS，不能承诺永久免费。当前后端仅 Node+SQLite、卷占用很小，成本很低但不是零。
- **阿里云百炼 DashScope**：按 token 计费，消耗免费额度/付费余额；余额不足会导致 AI 调用失败并回退本地文案；设置预算/用量提醒。
- 备选成本最低：自有 VPS/OCI Always Free + Docker Compose + Caddy（免 Railway 订阅，但需机器和运维）。
- 可选扩展：Cloudflare R2 备份（10GB 免费）、外部 CDN 图片（注意外链防盗链/国内可达性）。

### 5.7 可制作的管理面板（规划）

可以，建议后续做一个**受保护的后端管理面板**（只读优先）：

- 路径：`GET /admin`（独立静态页）或后端受保护页面；`ADMIN_TOKEN`/管理员账号鉴权，**绝不放前端公开**。
- 展示：注册用户数、活跃用户数、状态同步次数、AI 调用次数/失败率、最近审计/错误、SQLite 数据库/卷大小、备份状态、版本分布。
- 默认聚合统计；查看单用户数据需脱敏/二次授权；不展示密码、token、API Key。
- 实现：`backend/src/routes/admin.js` + 管理页 `backend/admin.html`（或另起静态页），加测试与限流；与用户个人“数据管理/进度”面板分开，避免混淆。
- 可先在本地/内网验证，再配置 Railway 环境变量 `ADMIN_TOKEN`；此功能目前是规划，尚未实现。

---

## 6. AI 错题情报与朗读

- 输入 facts 由学习状态计算（今日题量、正确率、错词数、阅读/听力/词汇等）；服务端再用真实 fact 做数字白名单。
- 模型输出严格 JSON：`line`、`summary`、`steps[]`、`usedFacts[]`；前端渲染前校验所有数字是否来自 facts，出现越权数字整段丢弃/降级。
- 无后端/无 Key 时：本地规则文案 + “本地估算 · 未连接 AI”角标；不阻断词/阅读/错题功能。
- AI 文案要写成可执行任务，不能只写“加油”；数字必须可追溯。播报只读文本，不把长文案塞回卡片布局。
- 语音：系统/在线音色优先；无音频设备时 UI 显示“仅文字”降级；启动超时不要短时间频繁 `cancel` 切换（原 800ms 看门狗导致切声）。

---

## 7. 测试与验收清单

### 本地
- [ ] `cd backend && npm test` → 10/10
- [ ] `node --check cloud.js`、`node --check intel-ai.js`
- [ ] `docker-compose.yml` YAML 可解析；`Dockerfile` 无 Railway 不接受指令
- [ ] 备份脚本实跑生成快照
- [ ] 域名未注入 API 时 0 请求；localhost 未启动后端时前端回落本地

### 接口
- [ ] `/healthz` 200
- [ ] CORS/OPTIONS 白名单正确
- [ ] 注册→登录→状态 GET/PUT→409 冲突→导出
- [ ] 无 Key AI 降级 `source:none`
- [ ] 有 Key `/api/ai/coach` 返回 `source:agent`、`model:qwen-plus`

### 浏览器/线上
- [ ] 打开线上站 `?r=...`，核对 `index.html` 脚本版本和关键字符串
- [ ] 1440/1904/390 三档：卡片重叠 0、页面横向溢出 0
- [ ] 首开与切模块返回：顶部/滚动位置一致、日期条可见
- [ ] 查词、生词本、词汇小测、错词记录、错题雷达、播报、云同步逐个回归
- [ ] 发布后用线上真实内容核对，不以“成功提示”替代

---

## 8. WorkBuddy × DSH 协作规范

1. **角色**：用户定目标；DSH 规划/审查/验收/必要时修改；WorkBuddy 实现、部署执行、交叉审核、沉淀知识。
2. **一条主对话**：沿用「生产部署上线准备」主会话，不新建重复任务；模型切到「均衡」，不要在长任务中切回不稳定 free 模型。
3. **任务边界写死**：绝对仓库路径、后端路径、当前 commit、允许修改哪些文件、禁止修改哪些文件，一次性说清；避免模型切换后重复体检/重复尝试无凭据平台。
4. **完整交付格式**：已改文件 / 部署结果或阻塞 / 命令与 URL / 验收证据 / 未完成项；关键结论放最终回复，不依赖折叠的工具输出。
5. **并行提交**：DSH/WorkBuddy 可能同时提交；推送前 `git fetch origin && git merge --no-edit origin/main`，不要 `reset --hard`，只 stage 自己范围内文件。
6. **阻塞处理**：没有平台凭据就明确写“需要唯一凭据”，不要反复试；需要人工时只给唯一关键动作（例如 Railway Variables 填 Key），已给到用户操作页面后再让其确认。
7. **模型故障**：WorkBuddy 提示“模型服务不可用”时切「均衡」；任务中断后用“请继续执行任务”续跑，续跑前先核对 git log/status 与最新文件。
8. **知识沉淀**：重要协作约定写入 `backend/docs/`，并同步到 WorkBuddy 资料库；每次部署/故障后更新本体系与部署知识条目。
9. **自动化优先**：能用脚本检查就脚本检查；桌面自动化需注意 DPI/窗口句柄/焦点，避免误点到 DSH 输入框；不要在用户不要求时关闭其应用或清数据。

---

## 9. 常见坑速查

- **Node 版本**：better-sqlite3 原生模块与 Node 版本绑定；WorkBuddy 自带 Node 22 可通过，本机系统 Node 版本不同时不要用旧模块强跑。
- **PowerShell 引号**：含单引号/中文/JSON 的命令用 here-string 或临时脚本，避免 quoting 错导致检查误报。
- **端口**：本地前端 8791/8792/8793/8794、后端 3001；先用 `Get-NetTCPConnection` 查端口，不要重复启动占端口服务。
- **Docker**：Railway 不接受 Dockerfile `VOLUME`；compose 的 `migrate/backup` 一次性服务需 `entrypoint: []` 避免先跑迁移；备份挂载 `:ro` 会触发只读错误。
- **缓存**：`index.html` 的 HTML 缓存与资源 `?v=` 是两个问题；发布后必须核对线上文件内容并给用户新 `?r=` 参数。
- **前端搜索**：不要把 `maas.aliyuncs.com` 留在前端文件；Key 只进环境变量。
- **安全**：Cookie 跨站必须 `SameSite=None; Secure`；`TRUST_PROXY=1` 不要 true；AI/登录限流；错误不泄露堆栈。
- **部署凭据**：Railway CLI 授权走浏览器 OAuth；授权完成后 `railway whoami` 应返回账号；不要反复在“浏览器已登录”和“CLI 未授权”之间误判。
- **UI 回归**：先看首屏/首次打开，再看切模块返回；卡片/雷达/播报/错题/小测逐项检查，改一处只 bump 一个版本号。

---

## 10. 当前状态与待办

- [x] 前端静态站、hero、词汇小测、阅读查词、AI 错题情报、演示数据、云端同步联调
- [x] 后端 MVP、测试 10/10、Docker/Railway 配置、Railway 生产部署、持久卷、HTTPS
- [x] Railway 环境变量与 `DASHSCOPE_API_KEY` 配置、AI coach 返回 `source:agent` 验证
- [x] 当前前端 Key 暴露检查：未在浏览器前端文件发现 Key；Key 仅在后端环境变量和聊天记录
- [x] 本知识体系文档（本文件）
- [x] WorkBuddy 资料库已上传本完整体系（我的资料/yanbian-english-website-system.md，2026-12-15 15:14；现有「砚边英语网站 · 知识库」文件夹内另有 00–09 及部署协作条目）
- [ ] 聊天中暴露的 Key 轮换并更新 Railway 环境变量
- [ ] 可选：后台管理面板（见 5.7）
- [ ] 可选：sessions/state_revisions 定时清理、409 冲突 UI 文案优化
- [ ] 可选：Qoder 旧临时站清理/停止使用，统一 GitHub Pages
