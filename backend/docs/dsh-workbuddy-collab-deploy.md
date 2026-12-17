# DSH × WorkBuddy 生产部署上线协作知识条目

> 适用范围：砚边英语网站后端 MVP（Node 22 / Express 4 / better-sqlite3）与前端云端同步上线准备
> 最后整理：2026-12-15；状态：部署文件已就绪，公网部署被平台登录凭据阻塞

## 1. 角色与改动边界

- DSH 侧：策划、修改、验收；WorkBuddy 侧：部署执行、交叉审核、配置修正、知识沉淀。
- 部署执行方只改 `backend/` 与部署配置文件；前端最多改配置注入点（`window.YANBIAN_API_BASE`）与改动脚本的 `?v=` 版本号。
- 严禁顺手改 HTML 结构、页面文字、朗读逻辑、搜索筛选、文章判分、答题记录与错题本逻辑。
- 不提交真实密钥；密钥只通过平台环境变量或本地 `.env` 注入，仓库内只留占位。
- 不运行危险命令；不因无凭据反复尝试同一平台。

## 2. 协作经验

1. **一条主对话走到底**：继续沿用「生产部署上线准备」主对话，不新建任务、不切模型。模型切到「均衡」后不要再切回 Hy4 flash。
2. **固定回报格式**：已改文件 / 部署结果或阻塞 / 命令与 URL / 验收命令 / 未完成项。中间工具输出会被折叠，最终回复必须自带关键结论。
3. **并行提交处理**：DSH 与 WorkBuddy 可能同时提交。推送前先 `git fetch origin`，若被拒用 `git merge --no-edit origin/main` 合并远端再推，不要 `reset --hard`，不要覆盖对方未提交的 `index.html` / `intel-ai.js`。
4. **只提交自己范围内的文件**：`git add backend`、`git add <指定配置脚本>`，避免把大量调试脚本与临时产物带进提交。
5. **缓存刷新**：改了某个前端脚本，只 bump 该脚本的 `?v=`，并用新的 `?r=` 打开线上站；绝不清空 localStorage 或学习数据。
6. **资料库**：个人资料库 /「砚边英语网站 · 知识库」是既有约定入口，重要约定同时写入用户级长期记忆与工作区日志，便于后续对话直接遵守。

## 3. 模型切换踩坑

- 切换模型后上下文会被压缩或隐藏工具输出，不能假设新模型看得见之前的完整路径、commit 与凭据结论。**必须在任务里显式给出绝对工作仓库路径、后端目录、本地后端地址、当前 commit 列表**。
- 模型切换后容易出现「重复体检、重复安装 CLI、重复尝试无凭据平台」。先把环境结论写死：无 Railway/Vercel/Render/Fly 登录凭据，公网部署只能停在「文件就绪」。
- 长任务里会出现多轮「请继续执行任务」；每次继续都先 `git log`/`git status` 对齐最新提交，再动手，避免基于旧版本改文件。
- 不把聊天里的占位符当成真实凭据；`<你的百炼Key>`、`REPLACE-WITH-BACKEND-HTTPS-DOMAIN` 一类必须保留为占位。

## 4. 部署排障

### 4.1 环境体检结论（2026-12-15）

| 项 | 结论 |
| --- | --- |
| 可用 | Node 22.23.4、npm、git（`origin` 推送凭据已缓存）、本地 `http://127.0.0.1:3001/healthz`、`npm test` 10/10 |
| 不可用 | vercel / wrangler / railway / fly / docker / cloudflared / caddy / nginx CLI，无任何平台 token 或登录目录 |
| 已补充 | Railway CLI 5.84.0（`railway whoami` = Unauthorized，仅差登录授权） |
| 排除 | WorkBuddy 站点发布（单端口 HTTP、无持久卷，SQLite 会丢）；Vercel / Cloudflare Workers / Render Free / Koyeb Free（只读盘或无持久盘或无法常驻 better-sqlite3） |

### 4.2 平台选型

- **Railway Free**：$0/月、免信用卡、每月 $5 用量、1 个 0.5GB 卷、`*.up.railway.app` 自动 HTTPS、空闲 5–10 分钟休眠后按请求唤醒；是唯一兼顾「常驻 Node + 可写 SQLite 卷 + 免卡」的低门槛方案。
- 备选：自有 VPS / OCI Always Free VM + Docker Compose + Caddy（成本最低但需一台机器）；Fly.io Free（需绑卡，5GB 卷）。
- SQLite 是单进程单副本 + WAL，禁止多副本；卷只能挂在 `/data`，`DB_PATH=/data/yanbian.db`。

### 4.3 部署文件职责

| 文件 | 作用 |
| --- | --- |
| `backend/Dockerfile` | 两阶段构建原生模块、`dumb-init` 转发信号、`/data` 卷、健康检查、`docker-entrypoint.sh` 先迁移再启动 |
| `backend/docker-entrypoint.sh` | `node src/migrate.js` → `exec "$@"`；server.js 内的 migrate 是幂等兜底 |
| `backend/docker-compose.yml` | `migrate` 一次性服务 → `api`（`service_completed_successfully`）、命名卷、`stop_grace_period: 10s`、健康检查、`backup`/`caddy` profile |
| `backend/railway.json` | Dockerfile 构建、`/healthz`、`ON_FAILURE` 重启 |
| `backend/Caddyfile` | VPS 方案自动 HTTPS 反代（profile `proxy`） |
| `backend/scripts/backup.mjs` | `better-sqlite3` 在线一致性快照 + `BACKUP_KEEP` 保留策略 |
| `backend/.env.example` / `frontend-config.example.js` | 环境变量清单、前端注入点样例 |

### 4.4 已踩过并修掉的坑

1. **DB_PATH 拼写**：早期 Dockerfile / compose 里误写 `yansbian.db`，统一改为 `/data/yanbian.db`，与卷挂载一致。
2. **一次性服务的 entrypoint**：镜像固定 `ENTRYPOINT` 会先跑迁移。`migrate` 与 `backup` 两个服务必须 `entrypoint: []` 绕过；尤其 `backup` 把 `/data` 以 `:ro` 挂载，若再跑迁移会 `SQLITE_READONLY`。
3. **TRUST_PROXY 用跳数而不是 true**：`true` 会让 Express 信任整条 `X-Forwarded-For`，链路上有伪造值时注册/登录限流可被绕过。Caddy / 平台网关是单跳，用 `TRUST_PROXY=1`（取最右一跳真实 IP）。`config.js` 已支持 `true|false|整数`。
4. **Railway 卷权限**：卷以 root 挂载，而镜像用非 root `node` 用户，必须设 `RAILWAY_RUN_UID=0`。
5. **PORT 不要手写**：Railway 自动注入 `PORT`，服务端读 `process.env.PORT`；Dockerfile 的 `PORT=3001` 只是默认值。
6. **跨站 Cookie**：GitHub Pages 前端 + Railway 后端必须 `COOKIE_SAMESITE=None` + `COOKIE_SECURE=true` + `ALLOWED_ORIGINS` 含前端域名；`cloud.js`/`intel-ai.js` 已带 `credentials: 'include'`。同源反代时可回到 `Lax` 且 `YANBIAN_API_BASE=''`。
7. **SQLite 备份**：用 `db.backup(dest)` 生成一致性快照，不要直接 `cp .db`（WAL 未 checkpoint 会丢数据）；`backend/data/` 已被 `.gitignore`/`.dockerignore` 排除。
8. **AI 代理降级**：`DASHSCOPE_API_KEY` 为空时 `/api/ai/coach` 返回 `source:none / no-key`，前端保留本地兜底文案，不影响阅读判分。
9. **前端重复请求**：`intel-ai.js` 在后端返回 `source:none`、未登录 401、网络失败时 `raw=null`，原先仍会发起第二次 `/api/ai/coach`，白白消耗限流并多写 `ai_reports`。已改为仅当服务端确实返回 agent 报告但数字校验失败时才重试一次。
10. **本机模式保护**：`cloud.js`/`intel-ai.js` 在非 localhost 且 `YANBIAN_API_BASE=''` 时零请求；localhost/127.0.0.1 才回落到 `http://127.0.0.1:3001`，失败一律回落本地文案。

### 4.5 命令速查

```bash
# 本地回归
cd backend && npm test
docker compose config            # 有 docker 时；无 docker 用 YAML 解析器校验

# Railway（唯一剩余凭据：railway login）
cd backend
railway login && railway init
railway volume add --mount-path /data
railway variables set NODE_ENV=production HOST=0.0.0.0 DB_PATH=/data/yanbian.db \
  RAILWAY_RUN_UID=0 TRUST_PROXY=1 ALLOWED_ORIGINS=https://asford-hhu.github.io \
  COOKIE_SECURE=true COOKIE_SAMESITE=None ALLOW_MISSING_ORIGIN=false LOG_LEVEL=warn
railway up --detach && railway domain

# VPS / 本机容器
cp .env.example .env
docker compose up -d --build
docker compose --profile backup run --rm backup
SITE_DOMAIN=api.example.com docker compose --profile proxy up -d
```

## 5. 验收清单

### 本地与配置
- [ ] `cd backend && npm test` → 10/10 通过
- [ ] `node --check cloud.js` / `node --check intel-ai.js` / `sh -n docker-entrypoint.sh` 通过
- [ ] `railway.json` 是合法 JSON；`docker-compose.yml` 是合法 YAML 且锚点/插值可解析
- [ ] `TRUST_PROXY=1 COOKIE_SAMESITE=None COOKIE_SECURE=true` 下 `Set-Cookie` 含 `SameSite=None` 与 `Secure`
- [ ] 备份脚本实跑生成 `yanbian-<UTC>.db` 快照

### 接口
- [ ] `GET /healthz` → 200 `{ok:true}`
- [ ] 带白名单 `Origin` 的 `/api/auth/me` → 401 且返回 `Access-Control-Allow-Origin` / `Access-Control-Allow-Credentials`
- [ ] `OPTIONS /api/state` → 204 且允许 `PUT`
- [ ] 注册 → 登录 → `GET/PUT /api/state` → 409 冲突 → `/api/state/export` 全链路
- [ ] 无 Key 时 `/api/ai/coach` → `source:none / no-key`

### 浏览器与发布后
- [ ] 生产域名且未注入 API 时零网络请求，站点保持纯本机模式
- [ ] `index.html` 第 66 行在 `cloud.js` 之前注入 `window.YANBIAN_API_BASE` 为 HTTPS 后端地址
- [ ] 数据管理弹窗可注册/登录/立即同步；演示数据不上传；409 显示「已合并云端更新」
- [ ] 手机端只确认未被影响，不主动适配
- [ ] 用 `?r=<版本号>` 打开线上站；改过脚本后 bump 对应 `?v=`；验证线上脚本版本生效后再汇报完成

## 6. 仍阻塞项

- 部署凭据已解决（见第 8 节）：Railway 已上线，前端已注入公网 HTTPS 地址，无剩余登录凭据阻塞。
- 可选 `DASHSCOPE_API_KEY` 未配置（不设即 AI 降级）；配置前 `/api/ai/coach` 立即返回 `no-key`。
- 会话清理、`state_revisions` 保留策略只建表，未做定期裁剪；409 冲突当前为「服务端优先」。

## 7. 相关链接

- 正式线上站：https://asford-hhu.github.io/yanbian-english/
- 公网后端：https://yanbian-english-backend-production.up.railway.app
- 知识库总览：https://www.workbuddy.cn/space/d/Ui34d5E9eLhneR0cug0CL2
- 后端部署说明：`backend/README.md`

## 8. 2026-12-15 部署完成记录

- Railway CLI 通过浏览器 OAuth 登录；Railway CLI 登录态仅在本地，不写入仓库。
- 首次部署失败原因：`Dockerfile` 第 24 行 `VOLUME ["/data"]` 不被 Railway 接受；删除后重新部署成功。
- Railway 项目：`yanbian-english-backend`；持久卷挂载 `/data`；部署日志显示 `[migrate] schema ready: /data/yanbian.db`。
- 生产环境变量：`NODE_ENV=production`、`HOST=0.0.0.0`、`DB_PATH=/data/yanbian.db`、`RAILWAY_RUN_UID=0`、`TRUST_PROXY=1`、`COOKIE_SECURE=true`、`COOKIE_SAMESITE=None`、`ALLOW_MISSING_ORIGIN=false`、`ALLOWED_ORIGINS=https://asford-hhu.github.io,https://yanbian-english-notebook-cvatk389l03.qoder.website`。
- 验收通过：`/healthz` 200；CORS/预检通过；注册/登录/状态读写/409 冲突/AI no-key 降级通过；后端测试 10/10。
- 前端 GitHub Pages `index.html` 已注入 `window.YANBIAN_API_BASE`；Qoder 临时站仍为旧静态版本，云同步以 GitHub Pages 生产站为准。

## 9. 「30 秒超时」真实来源诊断（2026-12-15）

**结论：不是业务代码的 30 秒超时，不需要定时保活。**

- 全仓唯一的 `30s` 常量是容器健康检查的**间隔**：`Dockerfile` 的 `HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3` 与 `docker-compose.yml` 的 `interval: 30s`。单次探测的真实超时是 5s，30s 只是两次探测之间的间隔，容易被误读成「请求 30 秒超时」。
- 代码里真正的请求超时上限：`intel-ai.js` 前端 `CFG.timeout=20000`、后端 `DASHSCOPE_TIMEOUT_MS` 默认 20000（上游百炼）、旧 Vercel Edge `api/intel.js` 12000。串起来观察时，AI 教练链路最长约 20s 前端 + 20s 上游，叠加跨境 TLS/预检会接近半分钟，是最接近「30 秒」的等待来源；未配置 Key 时后端立即返回 `source:none / no-key`，不产生等待。
- 线上实测（`https://yanbian-english-backend-production.up.railway.app`）：`/healthz` 连续 6 次 1.08–1.27s（DNS 0.01–0.12s、connect 0.31–0.43s、TLS 0.63–0.78s、TTFB 1.08–1.27s）；`/api/auth/me` 1.41s；`OPTIONS` 预检 2.04s。服务在线，没有冷启动 30s 或平台网关 30s 阻塞；主要耗时是跨境 TLS/建连（约 0.7s/次）。
- 因此「不要盲目加定时保活」：健康探针改用 `GET /api/health`（与 `/healthz` 同一 handler）即可低成本确认存活；前端按「401 明确提示登录后启用 AI / 超时或不可达保留本地降级」处理，不加 ping 定时器。
- 若后续出现实测 30s 级等待，优先复测 `curl -w 'dns=%{time_namelookup}s connect=%{time_connect}s tls=%{time_appconnect}s ttfb=%{time_starttransfer}s total=%{time_total}s'` 分解各阶段，再判断是平台休眠唤醒、上游模型还是跨境链路，避免直接改超时常量。

## 10. 进入模块弹一次登录/注册弹窗（2026-12-15）

- `hero-deck.js` 在 `openPanel` 成功后派发 `yanbian:panel-open`；`auth-modal.js` 监听并延时 400ms 调 `/api/auth/me`，401 且本会话未跳过时弹窗。
- 单一登录状态：`cloud.js` 新增 `applyUser()` 与 `yanbian:auth-change` 事件，登录/登出/会话过期统一广播；弹窗成功提交后只调 `applyUser()`，**不调用 `pull()`/`pushNow()`**，不覆盖本地学习数据，同步仍手动。
- 本会话跳过标记 `sessionStorage.yansbian_auth_skip`；关闭 / 稍后再说 / ESC / 点遮罩写入，登出事件清除。仅桌面 ≥721px 注入脚本与样式，移动端零 DOM。
- `index.html` 相关脚本统一 bump 到 `?v=20261215c`：`cloud.js`、`intel-ai.js`、`hero-deck.js`、新 `auth-modal.js` / `auth-modal.css`。
- 验收修复：`intel-ai.js` 的 `boot()` 原为「20 次 × 400ms」有限轮询，页面加载 20 秒后才打开错题本便不再触发。改为常驻触发：`yanbian:panel-open`（`detail.view === 'mistakes'`）+ `MutationObserver` 观察 `.il__summary` 出现/重绘，节流 60ms；按 `keyOf`（今天 + 错题数）记录 `attempted`，首次打开 / 切换面板 / 重复打开 / 手动 `run()` 都不重复请求，401 提示幂等补回，缓存、数字校验、本地降级不变。`intel-ai.js?v=20261215d`。
- 可复现验证：`node verify/intel-ai-trigger.mjs`（自包含拉起临时静态站 / 后端 / 无头 Chrome，等待 22 秒后打开错题本，统计 `/api/ai/coach` POST 次数与 401 提示）。

## 11. AI 401 后弹窗登录的重试边界（2026-12-15）

- 验收发现：`intel-ai.js` 首次 401 后写入 `attempted=true / unauthorized=true` 并插入 `.il__auth-hint`；登录弹窗成功只走 `cloud.js` 的 `applyUser()`，派发 `yanbian:auth-change`，但 intel-ai 没有监听，永远不会重试；即便之后拿到报告，`applyToDom` 也不清提示，残留「登录后启用 AI」。
- 修复：`boot()` 增监听 `yanbian:auth-change`。登录（`detail.user` 非空）→ 重置 `attempted / attemptKey / unauthorized` → `clearAuthHint()` 撤掉提示 → `trigger()` 重发一次；登出也重置状态但不主动发请求，下次登录可再触发。与 `clearAuthHint` / `applyUser` 引发的 MutationObserver 回调由 60ms 节流合并，`run()` 同步置 `attempted=true`，因此只发一次。
- `applyToDom()`（含读缓存命中）开头清 `.il__auth-hint` 与 `data-kind=auth`，随后写 `AI 生成 · HH:MM` 与 `data-kind=ai`；`showAuthHint()` 幂等条件改为同时检查文本与 `data-kind`，避免被清过角标后补不回来，也不制造 observer 自循环。
- 语义不变：同一数据快照（`keyOf` = 今天 + 错题数）只尝试一次；401 / no-key / 网络失败 / 无效报告都不解锁，只有 `auth-change` 或数据变化才允许下一轮；缓存命中读缓存不发请求。
- `intel-ai.js?v=20261215e`。新增 `node verify/intel-ai-auth-change.mjs`：临时静态站 8794 + 可控假后端 3012（`/test/login` 切换 401 ↔ 有效 agent 报告）+ 无头 Chrome 9225，16/16 断言覆盖 401 只提示、登录后恰好一次重试、提示清除与角标、登出再登录重新触发。

## 12. 演示数据下线 + 手机端登录弹窗（2026-12-16）

- 背景：GitHub Pages 站点由 Qoder 临时站同步而来，携带了评委展示用的虚拟演示数据。
- `demo-seed.js` 原为 207KB 演示样本种子（首次访问自动灌入 `yansbian_study_v1` / `yansbian_mock_exam_v1`，并写 `yansbian_demo_on=1`、`data-demo`、演示条）。重写为 2.7KB 清理器：永久写 `yansbian_demo_off=1`，仅在命中演示标记（`yansbian_demo_on` / `data-demo`）或内容指纹（连续 26 天 2026-11-04 起的打卡串、模考 `CET4-2` ts 1795862087670）时删除演示存档、`sessionStorage.yansbian_demo_purged` 保证只重载一次，由 `app.js` 的 `DEFAULT_STATE` 渲染全 0；**真实学习数据一律保留**。`cloud.js` 的 `isDemo/leaveDemo` 与 `dash-home.js` 的死代码 `?demo=1` 保留但不再生效。
- `auth-modal.js` 去掉两处 `min-width:721px` 限制；桌面仍监听 `yanbian:panel-open`，手机端新增 `MutationObserver` 观察 `.view.is-active` 的 class 变化作为「进入模块」hook（不改 `app.js` 的 `navigate`）。`onAuthChange` 登出时重置 `activeView`。弹窗 DOM 在两端都注入但默认 hidden；`auth-modal.css` 加 `@media (max-width:720px)` 仅作用于 `.ybam*`：输入框 16px 防 iOS 缩放、`100dvh`/safe-area、`24px 20px` 内边距。
- `index.html`：`auth-modal.css` 与 `auth-modal.js` 移出桌面条件注入块，`demo-seed.js` / `auth-modal.css` / `auth-modal.js` 统一 `?v=20261216a`，访问用 `?r=20261216a`。
- 可复现验证 `node verify/mobile-auth-and-demo.mjs`：静态站 8795 + 假后端 3013 + Chrome 9227，手机 375×812 与桌面 1440×900 双视口，26/26 通过，覆盖演示数据归零/真实数据保留/首屏不弹/进模块弹一次/跳过与切模块不重复/登录状态同步且不覆盖本地数据/登出后再弹/桌面回归/零 JS 异常。

## 13. 桌面首屏消失 / 加载慢（2026-12-16）

- 现象：桌面端有时只看到普通概览页、没有 Hero 首屏；即使出现也要等到十几份模块脚本全部执行完才显示。
- 根因：`index.html` 把所有 `defer` 脚本按顺序列在末尾，`hero-deck.js` 原本排在最后，必须等 `news-data.js` / `app2.js` / `picker.js` 等全部下载执行才挂载；同时 `dash-home.js` 会**覆盖** `RENDERERS.dashboard` 并用 `root.innerHTML` 重写 `#view-dashboard`，因此不能把 `hero-deck.js` 简单提前到 `app.js` 之后——那样 Hero DOM 会被 dash-home 清掉（`vd-ready` 存在但 `.vd-hero` 不存在）。
- 修复：`hero-deck.js` 注入位置移到 `dash-home.js` **之后**、其余模块脚本之前，版本 bump 到 `?v=20261216b`；同时在桌面条件块里 `preload as=script` 同一 URL，让下载与前面脚本并行、不牺牲接管顺序。`auth-modal.js` 仍留在末尾。这样 Hero 在 dash-home 完成渲染后接管，本地 1.5s 内解除 `vd-boot` 并显示首屏，不必等后面十几份脚本。
- 诊断方法：CDP 在 1.5s / 4s / 9s 抓 `.vd-hero` 是否存在、`html.vd-boot` / `body.vd-ready` 状态与资源时序；「`vdReady=true` 但 `hero=false`」即典型的渲染器接管顺序错误，不是 CSS 丢失。
- 回归：`node verify/mobile-auth-and-demo.mjs` 26/26；本地静态站 CDP 在 1.5s 时 `.vd-hero` 1440×900 可见、图谱正常渲染。

## 14. 管理面板「服务与存储」进度条恒满（2026-12-17）

- 现象：管理面板「服务与存储」里"数据库占用"进度条几乎满格，看起来像存储快爆。
- 根因：旧前端用 `dbPct = share(dbBytes, dbBytes + walBytes)`、`walPct = 100 - dbPct` 画条，两段相加**恒为 100%**。它表达的是「主库 vs WAL 文件构成」，不是容量占用率；后端 overview 也没有读取磁盘配额，面板无从显示真实占用。
- 修复：`backend/src/routes/admin.js` 的 overview 增加 `volume:{totalBytes,freeBytes,usedBytes}`，用 `fs.statfsSync(config.dbPath)` 读取数据库所在卷的真实配额（不落盘新字段、不改现有字段）。前端 `admin.js` 拆成两条：上条「磁盘占用」用 `used/total` 按真实值绘制，下条「数据库文件构成」保留主库/WAL 构成并加注"相加恒为 100%，非容量占用"。`admin.css` 加 `.adx-storage__note`。版本 bump 到 `?v=20261217d`。
- 线上实测：`railway metrics` 显示卷 418/500MB（84%），新接口返回 433MB 卷、已用 361MB（83.4%），两者一致；浏览器验证 7/7（磁盘条 89.8%、文件构成条仍 98.91%/1.09%、零 JS 异常）。commit `ec77ad8` 并重新 `railway up --detach`。
- 容量真值：生产卷仅 500MB，7 用户、`user_state` 合计约 207KB，磁盘大头是数据库主库约 356–379MB。根因是 `state.js` 每次 `PUT /api/state` 都向 `state_revisions` 写一份**全量 state_json 快照**且**从不清理**（maxVersion 已 1700+，平均每条约 29KB）。按此速度卷会继续增长，属于真实容量风险，建议后续加 revision 保留策略 + 定期 VACUUM；本轮只修显示，未删任何历史数据。
