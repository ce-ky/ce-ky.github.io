# 外语学习笔记区（cekydelearningnotebook）设计

日期：2026-12-16 · 状态：已确认

## 目的

在 ce-ky.github.io 内加一个只给自己用的外语学习笔记区，地址
`/cekydelearningnotebook/`。不挂入口，路过网站的人看不到。

## 目标 / 不做的事

- 目标：入口页按时间倒序列出笔记（日期、语言标签、标题）；每条笔记有
  自己的页面（Markdown 正文，可写表格、列表、例句）；能在 `/admin`
  后台或 GitHub 上直接新建笔记。
- 不做：密码保护、登录访问。仓库是公开的，GitHub Pages 做不到真正
  加密（已和 Ceky 确认，"偷偷" = 不挂入口 + 不被搜索引擎收录）。
- 反目标：任何会主动暴露这个路径的东西：侧边栏链接、robots.txt
  条目、站点地图条目。

## 约束

- 站点是 GitHub Pages 上的 Jekyll（github-pages gem），沿用现有
  字体、样式和 default 布局。
- 仓库公开：笔记原文在 GitHub 上可见，这是已知且接受的。
- GitHub Pages 默认开启 jekyll-optional-front-matter，没有 front
  matter 的 `.md` 也会被渲染成页面，所以 `docs/` 要加进 exclude，
  否则这份设计文档本身会被发布出去。

## 方案

1. **Jekyll collection（选用）**：新增 `_cekydelearningnotebook/`
   集合，permalink 到 `/cekydelearningnotebook/`。和 Games/Log
   完全同一套机制，`/admin` 后台能直接加一个分类，入口页自动列出。
2. 普通文件夹 + 手写入口页：每加一条笔记都要手动改入口页，后台也
   不好接，不选。
3. 独立的单页应用（JS 读数据）：对"记笔记"来说太重，和网站现有
   做法不一致，不选。

## 设计

- `_config.yml`：新增 collection `cekydelearningnotebook`，
  `output: true`，permalink `/cekydelearningnotebook/:path.html`；
  defaults 里给它设 `layout: notebook-entry`、`noindex: true`、
  `sitemap: false`；exclude 加 `docs`。
- `_layouts/default.html`：`page.noindex` 为真时输出
  `<meta name="robots" content="noindex, nofollow">`。
- `cekydelearningnotebook/index.html`：入口页，permalink
  `/cekydelearningnotebook/`，`noindex: true`，按 `date` 倒序列出。
- `_layouts/notebook-entry.html`：标题、日期 · 语言、正文、返回入口页。
- `style.css`：列表行、元信息行、Markdown 表格的少量样式。
- `admin/config.yml`：新增"学习笔记 Notebook"分类（标题、日期、
  语言、正文），文件名用时间戳，网址不暴露标题。
- `CONTENT.md`：补一段使用说明。
- 一条示例笔记，之后可删。

## 留给实现者

样式细节、示例笔记内容，以及语言标签用自由填写（不做下拉）。
