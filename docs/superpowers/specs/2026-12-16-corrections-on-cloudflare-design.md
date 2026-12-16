# 学习区：纠正记录（存在 Cloudflare）设计

日期：2026-12-16 · 状态：已确认

取代 `2026-12-16-learning-notebook-design.md` 里的笔记功能，和
`2026-12-16-notebook-password-lock-design.md` 里的前端密码锁。

## 目的

Ceky 在对话练习中被纠正后，要把**说错的句子、正确说法、短语怎么用**
记下来，以后复习，不再犯同样的错。记录要真正私密，所以存在 Ceky 已有的
Cloudflare 上（给 `/admin` 登录用的那个 Worker），不进公开仓库。

## 目标 / 不做的事 / 反目标

- 目标：学习区首页 `/cekydelearningnotebook/` 变成"纠正记录"：输对密码
  后，顶部记录框，下面按时间从新到旧列出记录，可按语言筛选，可删除。
  密码由 Cloudflare 验证，记录只存在 Cloudflare D1。
- 不做（这一轮）：编辑已有记录（写错就删掉重记）；复习/测验；批量导入
  对话；Ceky 还没回答练习场景，先按"当场随手记一条"做。
- 反目标：记录或密码出现在公开仓库或网页源码里；没输密码就能读写；
  改坏 `/admin` 的 GitHub 登录。

## 约束

- 网站是 GitHub Pages 静态站，页面只是一个壳，数据全部来自 Worker API。
- Worker：`admin/oauth-worker/worker.js`，名字 `ce-ky-github-io`，
  `wrangler.toml` 在仓库根目录，Cloudflare Workers Builds 在 main 上自动
  部署，其他分支只上传预览版本。免费计划：每次请求 10ms CPU。
- Claude 连不上 Ceky 的 Cloudflare：D1 数据库由 Ceky 在后台创建并提供
  ID；密码通过 GitHub Actions secret + 已有的
  `.github/workflows/set-cloudflare-secrets.yml` 写进 Worker。
- 没有 D1 绑定或没有密码时，Worker 必须照常提供 `/admin` 登录，新接口
  返回"还没配置"，不能让部署失败。

## 方案

1. **D1 + 同一个 Worker（选用）**：SQL 数据库，写入后立刻能读到，以后加
   复习、筛选方便。和登录共用一个 Worker，不用再配第二个。
2. KV：写入后最长约 60 秒才在别处读到，刚保存的记录可能不显示，不选。
3. 新建第二个 Worker：要再配一套部署和 secret，Ceky 说用已有的，不选。

## 设计

### Worker API（`admin/oauth-worker/notebook.js`，由 worker.js 在
`/notebook/` 路径下调用；原有 `/`、`/status`、`/auth`、`/callback` 不动）

- 绑定：D1 `NOTEBOOK_DB`；secret `NOTEBOOK_PASSWORD`。
- CORS：允许 `https://ce-ky.github.io`，以及 `http://localhost:*`、
  `http://127.0.0.1:*`（本地测试）；处理 `OPTIONS` 预检。
- `POST /notebook/login` `{password}` →
  - 没配置（无绑定或无密码）→ 503 `{"error":"not_configured"}`
  - 同一 IP 15 分钟内失败 ≥ 10 次 → 429 `{"error":"too_many_attempts"}`
  - 密码不对 → 401 `{"error":"wrong_password"}`，记一次失败
  - 对 → 200 `{"token": "...", "expires": <unix 秒>}`
  - 比较方式：两边先 SHA-256，再定长比较。
- 会话令牌：`v1.<过期 unix 秒>.<签名>`，签名 = HMAC-SHA256(以
  `"notebook-session:" + 密码` 的 SHA-256 为钥匙, `"v1.<过期>"`)，
  base64url。有效期 180 天。改密码后所有旧令牌失效。请求头
  `Authorization: Bearer <token>`；无效/过期 → 401
  `{"error":"unauthorized"}`。
- `GET /notebook/corrections` → `{"corrections":[...]}`，新的在前
  （`created_at DESC, id DESC`）。
- `POST /notebook/corrections` `{said, correct, note?, example?, language?}`
  → 201 记录本身。`said`、`correct` 去掉首尾空白后必填；每个字段最多
  2000 字；请求体最多 20 KB。不合格 → 400 `{"error":"invalid", "field": ...}`。
- `DELETE /notebook/corrections/<id>` → 204；不存在 → 404。
- 表（首次请求时 `CREATE TABLE IF NOT EXISTS`，不需要手动迁移）：
  - `corrections(id INTEGER PRIMARY KEY AUTOINCREMENT, said TEXT NOT NULL,
    correct TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', example TEXT NOT
    NULL DEFAULT '', language TEXT NOT NULL DEFAULT '', created_at TEXT NOT
    NULL)`，`created_at` 为 UTC ISO 8601。
  - `login_failures(ip TEXT NOT NULL, at INTEGER NOT NULL)`；失败时顺手
    删掉一天前的行。

### 页面（`cekydelearningnotebook/index.html` + `cekydelearningnotebook/app.js`）

- Worker 地址来自 `_config.yml` 的 `notebook_api`。
- 没有有效令牌：密码框。错误文案：密码不对 / 试错太多次了，15 分钟后
  再试 / Cloudflare 上还没设置好 / 连不上 Cloudflare，稍后再试。
  令牌存在 localStorage `notebookToken`。任何接口返回 401 → 清掉令牌，
  回到密码框并提示"需要重新输入密码"。
- 登录后：标题"纠正记录"，右上角"锁上"（清掉这台设备的令牌）。
  - 记录框：我说的（必填）、正确说法（必填）、要点（选填：为什么错 /
    短语怎么用）；"更多"展开：例句、语言（带之前用过的语言候选，默认上次
    用的语言）。点"保存"或 Ctrl/⌘+Enter 保存；成功后新记录出现在列表
    最上面，清空表单（语言保留），光标回到"我说的"。失败时表单内容保留。
  - 语言筛选：全部 + 出现过的每种语言。
  - 每条：日期（浏览器本地时间 YYYY-MM-DD）· 语言标签；划掉的原句 →
    正确说法；要点；例句。"删除"要先确认。
  - 所有用户文本用 textContent 显示，保留换行。
- 页面继续 noindex，不挂任何入口。

### 去掉的东西（PR #25 里之前加的）

笔记 collection 和示例笔记、`notebook-entry` 布局、`/admin` 的笔记分类、
`timezone`、前端密码锁（`notebook_password`、`locked`、
`_includes/notebook-lock.html`、`notebook-lock.js`、nav.js 的多
`.content` 对齐）以及相关 CSS。

### 部署与设置

- `wrangler.toml` 加 D1 绑定，等 Ceky 给出 database_id 再提交（没有 ID
  时提交会让 Workers Builds 失败）。
- `set-cloudflare-secrets.yml` 加一步：GitHub secret `NOTEBOOK_PASSWORD`
  有值时写进 Worker，没值时跳过。
- `CONTENT.md` 和 Worker README 写清楚：建 D1、设密码、改密码、这个功能
  依赖 Cloudflare。

## 留给实现者

页面样式（沿用网站字体、黑框、#00ffaa 高亮）、具体文案、代码拆分。
