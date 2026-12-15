# 砚边后端 MVP

独立可部署的 Node.js 22+ 后端：账号注册登录、云端学习状态（乐观并发）、学习状态导出、AI 教练服务端代理。核心代码位于 `backend/`；前端 `cloud.js`、`cloud.css` 已把数据管理弹窗接到本后端，`intel-ai.js` 已改为经 `/api/ai/coach` 代理，不再携带前端密钥。

## 快速开始

```bash
cd backend
npm install
cp .env.example .env        # 按需修改；真密钥只写这里，别提交
npm run migrate             # 初始化 SQLite 表
npm run dev                 # 开发（node --watch）
npm start                   # 生产
npm test                    # 自动化测试
```

默认监听 `127.0.0.1:3001`。健康检查：`curl http://127.0.0.1:3001/healthz`。

Docker 部署：

```bash
cd backend
docker compose up -d --build
```

## 技术栈与分层

- Node.js 22+ / ESM / Express 4 / better-sqlite3 13 / zod / helmet
- `src/config.js` 环境变量；`src/db.js` schema 与迁移；`src/lib/*` 认证、校验、限流、安全、AI 代理、日志脱敏；`src/routes/*` 路由；`src/app.js` 组装；`src/server.js` 入口；`src/migrate.js` 迁移入口。

数据库表：`users`、`sessions`、`user_state`（version 乐观锁）、`state_revisions`、`ai_reports`、`audit_log`、`rate_limits`。

## 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `NODE_ENV` | development | production 时 Cookie 自动加 Secure |
| `HOST` | 127.0.0.1 | 监听地址；Docker 用 0.0.0.0 |
| `PORT` | 3001 | 端口 |
| `DB_PATH` | `./data/yanbian.db` | SQLite 文件；容器/Railway 卷用 `/data/yanbian.db` |
| `TRUST_PROXY` | false | 平台网关/Caddy 后设 `1`（单跳，避免伪造 XFF）或 `true`；直连保持 false |
| `ALLOWED_ORIGINS` | 见 `.env.example` | CORS 白名单，逗号分隔；默认含两个线上域名与 localhost |
| `COOKIE_NAME` | ybsid | 会话 Cookie 名 |
| `SESSION_TTL_HOURS` | 720 | 会话有效期（小时） |
| `COOKIE_SECURE` | production 下 true | 强制覆盖 Secure 行为 |
| `COOKIE_SAMESITE` | Lax | 同源部署 Lax；前后端跨站部署设 None（同时 `COOKIE_SECURE=true`） |
| `ALLOW_MISSING_ORIGIN` | false | 仅本地脚本/测试允许无 Origin/Referer 的带 Cookie 写请求；线上保持 false |
| `RATE_*_MAX/WINDOW_SEC` | 见 `.env.example` | 注册/登录/AI 限流阈值与窗口 |
| `DASHSCOPE_API_KEY` | 空 | 百炼密钥，**只放服务端**；为空时 AI 接口返回 `{"source":"none","reason":"no-key"}` |
| `ADMIN_TOKEN` | 空 | 管理面板口令；设置后 `/api/admin/*` 用 `Authorization: Bearer <口令>` 访问，未设置返回 503 |
| `DASHSCOPE_BASE_URL` | 百炼北京兼容端点 | OpenAI 兼容 base URL |
| `DASHSCOPE_MODEL` | qwen-plus | 模型名 |
| `DASHSCOPE_TIMEOUT_MS` | 20000 | 上游超时 |
| `LOG_LEVEL` | info/debug | 日志级别；日志自动脱敏 |

## API

所有 `/api/*` 需要会话 Cookie（除 register/login）。Cookie：`HttpOnly; SameSite=Lax; Path=/`（同源部署）；前后端分域部署时设 `COOKIE_SAMESITE=None` 且生产 HTTPS 开启 `COOKIE_SECURE=true`，并在 `ALLOWED_ORIGINS` 加入前端域名。写操作带 Origin/Referer 同源或白名单校验，拒绝跨站。

- `GET /healthz` / `GET /api/health`（同一 handler 的别名）→ `{ok:true,...}`，均无需认证
- `POST /api/auth/register` `{username,password}` → 201 `{user}`，下发 Cookie
- `POST /api/auth/login` `{username,password}` → 200 `{user}`，下发 Cookie
- `POST /api/auth/logout` → 200 `{ok:true}`，撤销会话并清 Cookie
- `GET /api/auth/me` → `{user}`
- `GET /api/state` → `{version,state,updatedAt}`，新用户返回与 `yansbian_study_v1` DEFAULT_STATE 同构的默认值
- `PUT /api/state` `{baseVersion,state}` → 200 `{version,state,updatedAt}`；版本不匹配 → 409 `{error,version,state,updatedAt}`（带服务端最新版本）
- `GET /api/state/export` → 下载 JSON 快照 `{exportedAt,version,state}`
- `POST /api/ai/coach` `{facts}` → 200 `{source:'agent',model,report}` 或 `{source:'none',reason}`；`facts` 严格校验（与 `intel-ai.js buildFacts` 的 12 字段一致）
- `GET /api/admin/overview`（只读，需 `ADMIN_TOKEN`）→ 用户/状态/AI/会话/审计聚合
- `GET /api/admin/users?limit=60`（只读）→ 用户与学习摘要（不返回状态原文、密码哈希、token）
- `GET /api/admin/audit?limit=80`（只读）→ 最近审计，IP 脱敏
- `GET /api/admin/ai?limit=30`（只读）→ 最近 AI 调用记录

错误统一格式：`{"error":{"code":"...","message":"..."}}`，不返回堆栈。

### curl 示例

```bash
BASE=http://127.0.0.1:3001
curl -c jar.txt -H "Origin: $BASE" -H 'Content-Type: application/json' \
  -d '{"username":"demo01","password":"demo-pass-123"}' $BASE/api/auth/register
curl -b jar.txt -H "Origin: $BASE" $BASE/api/state
curl -b jar.txt -H "Origin: $BASE" -H 'Content-Type: application/json' -X PUT \
  -d '{"baseVersion":0,"state":{"theme":"dark","checkins":["2026-12-14"]}}' $BASE/api/state
```

## 前端接入示例（现有 localStorage 兼容）

```js
const API = 'https://your-backend.example.com'; // 部署地址
const KEY = 'yansbian_study_v1';
const cookie = () => ''; // fetch 自动带凭证即可，见下

async function pull() {
  const r = await fetch(`${API}/api/state`, { credentials: 'include' });
  if (r.status === 401) return null;
  const { version, state } = await r.json();
  localStorage.setItem(KEY, JSON.stringify(state));
  return { version, state };
}

async function push(state, baseVersion) {
  let r = await fetch(`${API}/api/state`, {
    method: 'PUT', credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ baseVersion, state })
  });
  if (r.status === 409) {           // 冲突：用服务端最新版本覆盖本地，提示用户后重试
    const fresh = await r.json();
    localStorage.setItem(KEY, JSON.stringify(fresh.state));
    return { conflict: true, ...fresh };
  }
  return { conflict: false, ...(await r.json()) };
}
```

要点：

1. 前端 `fetch` 必须带 `credentials: 'include'`，跨域时后端 CORS 白名单需包含前端域名且返回 `Access-Control-Allow-Credentials: true`。
2. 本地存档结构就是 `state`，无需字段映射；首次拉取得到与 `DEFAULT_STATE` 同构的默认值。
3. 保存永远带 `baseVersion`；收到 409 时以响应里的 `state` 覆盖本地后重试，避免多设备互相覆盖。
4. 密钥不再放前端：把 `intel-ai.js` 直连百炼的逻辑改为调用 `POST /api/ai/coach`；失败时保留本地兜底文案，不影响现有阅读判分。

## 安全说明

- 密码：`crypto.scrypt` 随机盐哈希，校验 `timingSafeEqual`；登录失败也做等价哈希避免时序枚举。
- 会话：32 字节随机 token，数据库只存 SHA-256 哈希；注销撤销会话。
- Cookie：HttpOnly + SameSite=Lax + Path=/，生产 HTTPS 加 Secure。
- CSRF：非安全方法校验 `Sec-Fetch-Site`、Origin、Referer（白名单或同源）。
- CORS：仅白名单回显 Origin 并允许凭证。
- 限流：注册/登录/AI 按 scope+bucket 固定窗口计数，落库 `rate_limits`。
- body：JSON 上限 2MB+余量，`/api/state` 再做 state 本身 2MB 校验。
- 错误：统一错误对象，不泄露堆栈；日志脱敏（密码/token/密钥/Authorization）。
- 密钥：仅通过环境变量注入，仓库内只有 `.env.example` 占位，无真实密钥。

## 测试

```bash
npm test
```

覆盖：注册/登录/登出/me、状态读取/保存/409 冲突/导出/超限、未认证拒绝、限流 429、AI facts 严格校验、AI mock 转发与 no-key、CORS/CSRF、错误不泄露堆栈。AI 网络调用通过注入 `fetchImpl` mock，不访问真实上游。

## 前端接入（已实现）

`cloud.js` + `cloud.css` 已接入 `index.html`：

- 数据管理弹窗底部新增「云端同步」：注册/登录/退出、立即同步、状态提示。
- 未设置 `window.YANBIAN_API_BASE` 时不请求后端，站点保持纯本机模式；本地开发默认连 `http://127.0.0.1:3001`。
- 登录后拉取云端状态；云端为空且本机有真实数据时自动上传；本机保存自动防抖同步。
- 演示数据（`yansbian_demo_on=1`）不会上传云端。
- 409 冲突时载入服务端最新状态并提示「已合并云端更新」。
- `intel-ai.js` 已改为 `POST ${YANBIAN_API_BASE}/api/ai/coach`，浏览器不再持有百炼 Key。

## 生产部署（推荐：Railway Free + 前端 GitHub Pages）

- 生产后端已上线：`https://yanbian-english-backend-production.up.railway.app`
- Railway 项目：`yanbian-english-backend`；服务已挂载 `/data` 卷；环境变量已配置（`TRUST_PROXY=1`、`COOKIE_SECURE=true`、`COOKIE_SAMESITE=None`、`ALLOWED_ORIGINS` 含 GitHub Pages 与 Qoder 站点）。
- 验收通过：`/healthz` 200、CORS/预检通过、注册/登录/状态读写/409 冲突/AI no-key 降级；后端测试 10/10。
- 未配置 `DASHSCOPE_API_KEY`（AI 返回 `source:none / no-key`，不影响本地功能）。
- 当前环境不可用：`vercel` / `wrangler` / `fly` / `docker` / `cloudflared` / `caddy` / `nginx` CLI；Railway CLI 已登录。
`workbuddy` 的站点发布只能跑单端口 HTTP 服务且不提供持久卷，SQLite 会在重启/重部署后丢失，**不作为生产后端**。
Vercel/Cloudflare Workers/Render Free/Koyeb Free 均无持久盘或不能跑常驻 `better-sqlite3` 进程，排除。

**唯一可执行低门槛方案：Railway Free**（$0/月、无需信用卡、每月 $5 用量额度、1 个 0.5GB 卷、自动 HTTPS `*.up.railway.app`、空闲 5–10 分钟休眠后按请求唤醒）。
备选：自有 VPS/OCI Always Free VM + Docker Compose + Caddy（见下，成本最低但需一台机器）；Fly.io Free（需绑卡，5GB 卷）。

### 上线前清单（都已在仓库里，不含真实密钥）

| 文件 | 作用 |
| --- | --- |
| `Dockerfile` | 两阶段构建原生模块、`dumb-init` 转发信号、`/data` 卷、健康检查、`docker-entrypoint.sh` 先迁移再启动 |
| `docker-compose.yml` | `migrate` 一次性服务 → `api`（`service_completed_successfully`）、命名卷、`stop_grace_period: 10s`、`healthcheck`、`backup`/`caddy` profile |
| `railway.json` | Dockerfile 构建、`/healthz` 健康检查、`ON_FAILURE` 重启 |
| `Caddyfile` | VPS 方案的自动 HTTPS 反代（profile `proxy`） |
| `scripts/backup.mjs` | `better-sqlite3` 在线一致性快照 + 保留策略 |
| `.env.example` / `frontend-config.example.js` | 环境变量清单、前端注入点样例 |

### 一次性命令（拿到 Railway 登录后执行）

```bash
cd backend
npm i -g @railway/cli
railway login
railway init                      # 新建项目，或从已有项目 link
railway volume add --mount-path /data
railway variables set \
  NODE_ENV=production HOST=0.0.0.0 DB_PATH=/data/yanbian.db \
  RAILWAY_RUN_UID=0 TRUST_PROXY=1 \
  ALLOWED_ORIGINS=https://asford-hhu.github.io,https://yanbian-english-notebook-cvatk389l03.qoder.website \
  COOKIE_SECURE=true COOKIE_SAMESITE=None ALLOW_MISSING_ORIGIN=false \
  LOG_LEVEL=warn
railway variables set DASHSCOPE_API_KEY=<你的百炼Key>   # 可选：不设即 AI 返回 no-key
railway up --detach
railway domain                    # 生成 https://xxx.up.railway.app
```

要点：`RAILWAY_RUN_UID=0` 是因为卷以 root 挂载；`DB_PATH` 必须落在卷的 `/data` 内；
`PORT` 由 Railway 自动注入，服务端已读 `process.env.PORT`，不要手动覆盖；
服务是单实例 + WAL，别开多副本。密钥只通过 `railway variables set` / 控制台注入，不进 Git。

### 前后端跨域配置（推荐路径）

前端继续在 `https://asford-hhu.github.io/yanbian-english/`，不搬家、不改静态功能。
`index.html` 第 66 行已有唯一配置注入点，把域名填进去即可（**必须在 `cloud.js` 之前**）：

```html
<script>window.YANBIAN_API_BASE = 'https://xxx.up.railway.app';</script>
```

对应后端：`ALLOWED_ORIGINS` 含前端域名、`COOKIE_SAMESITE=None`、`COOKIE_SECURE=true`；
`cloud.js` / `intel-ai.js` 已带 `credentials: 'include'`，无需改代码。
备选（更省心但要动前端托管）：把前端也放到同一域名，Caddy/网关把 `/api` 反代到后端，
此时 `window.YANBIAN_API_BASE=''`、`COOKIE_SAMESITE=Lax`，无跨域、无 SameSite=None 限制。
本任务不改这一路径。

### Docker / VPS 方案

```bash
cd backend
cp .env.example .env            # 真密钥只写这里
# Compose 已默认按「GitHub Pages / Qoder 前端 + API 跨站」配置：
# TRUST_PROXY=1、COOKIE_SAMESITE=None、COOKIE_SECURE=true、ALLOWED_ORIGINS 自动合并两个线上域名。
# 直连本机调试时才覆盖为 COOKIE_SECURE=false COOKIE_SAMESITE=Lax TRUST_PROXY=false。
docker compose up -d --build
docker compose --profile backup run --rm backup
SITE_DOMAIN=api.example.com docker compose --profile proxy up -d
```

Caddy 自动申请 Let's Encrypt 证书；`api` 端口只绑定到宿主机回环 `127.0.0.1`，公网只暴露 80/443；容器内 Caddy 通过 `api:3001` 访问。
`docker-entrypoint.sh` 固定先迁移再启动；`migrate` 与 `backup` 两个一次性服务用 `entrypoint: []` 绕过它（备份只读挂载 `/data`，不能再跑迁移写库）。
`stop_grace_period` 覆盖 `server.js` 的 SIGTERM 优雅关闭（5s 兜底退出前先 `server.close()` → `db.close()`）。

### SQLite 备份

- 在线快照：`docker compose --profile backup run --rm backup`，输出到 `backend/backups/yanbian-<UTC>.db`，默认保留 14 份（`BACKUP_KEEP`）。
- Railway：`railway volume files download /yanbian.db ./yanbian.db` 前先在卷内生成快照，或直接用平台卷备份；不要把 `.db`/`.db-wal` 用普通 `cp` 当备份（WAL 未 checkpoint 会丢数据）。
- `backend/data/` 已被 `.gitignore` / `.dockerignore` 排除，本地库不进 Git、不进镜像。

### 验收命令

```bash
BASE=https://xxx.up.railway.app
curl -i $BASE/healthz
curl -i -H 'Origin: https://asford-hhu.github.io' $BASE/api/auth/me   # 401 + ACAO/ACAC
curl -i -X OPTIONS -H 'Origin: https://asford-hhu.github.io' \
  -H 'Access-Control-Request-Method: PUT' $BASE/api/state             # 204 + 允许头
curl -c jar.txt -H "Origin: https://asford-hhu.github.io" -H 'Content-Type: application/json' \
  -d '{"username":"deploy-check","password":"deploy-pass-123"}' $BASE/api/auth/register
curl -b jar.txt -H "Origin: https://asford-hhu.github.io" $BASE/api/state
```

浏览器验收：带 `?r=<版本号>` 打开线上站，确认 `window.YANBIAN_API_BASE` 已指向 HTTPS 后端，
数据管理弹窗可注册/登录/立即同步，AI 教练在无 Key 时返回 `source:none / no-key` 且不影响阅读判分。

## 未完成项

- 公网后端已上线并注入前端 `window.YANBIAN_API_BASE`；Qoder 临时站仍为旧静态版本，请以 GitHub Pages 生产站为准。
- 尚无真实 `DASHSCOPE_API_KEY`；不提交任何真实密钥。
- 会话清理、revision 保留策略只建表，未做定期裁剪任务。
- 409 冲突当前采用「服务端优先」，前端本地未同步的改动会被服务端最新状态覆盖。
