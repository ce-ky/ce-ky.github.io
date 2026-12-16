# Learning Notebook Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An unlisted, non-indexed notes section at `/cekydelearningnotebook/` with one page per note, writable from `/admin`.

**Architecture:** A new Jekyll collection `cekydelearningnotebook` (folder `_cekydelearningnotebook/`) rendered with a new `notebook-entry` layout; a hand-written index page lists it newest-first. A `noindex` front-matter flag, set by collection defaults and on the index page, makes `default.html` emit a robots meta tag.

**Tech Stack:** Jekyll via the `github-pages` gem, Liquid, plain CSS, Decap CMS config (YAML).

**Spec:** `docs/superpowers/specs/2026-12-16-learning-notebook-design.md`

## Global Constraints

- URL root is exactly `/cekydelearningnotebook/`; entries at `/cekydelearningnotebook/:path.html`.
- Nothing outside the notebook links to or lists it: no navbar link, no robots.txt entry, no sitemap entry (`sitemap: false`).
- Every notebook page carries `<meta name="robots" content="noindex, nofollow">`; no other page does.
- `docs` is added to `_config.yml` `exclude` (GitHub Pages renders front-matter-less `.md`).
- Reuse the existing `default` layout, fonts and colours (`#000`, `#00ffaa` highlight).
- Front matter fields: `title` (required), `date` (required in CMS), `language` (optional, free text), body Markdown.

## Review Focus

1. A note with no `language` → no empty tag and no dangling `·` separator in the list or on its page.
2. Several notes with different dates → listed newest first.
3. A note created on GitHub with no `date` at all → the build still succeeds and the note is still listed.
4. A Markdown table / list / blockquote in the body → visibly formatted despite the global `* { margin:0; padding:0 }` reset.
5. Regular pages (e.g. `/about.html`) → no robots meta added to them.

---

### Task 1: Notebook pages

**Files:**
- Modify: `_config.yml` (collection, defaults, exclude `docs`)
- Modify: `_layouts/default.html` (robots meta when `page.noindex`)
- Create: `_layouts/notebook-entry.html`
- Create: `cekydelearningnotebook/index.html`
- Create: `_cekydelearningnotebook/2026-12-16-example.md`
- Modify: `style.css` (notebook section)
- Test: `$SCRATCH/check_notebook.py` (outside the repo; builds a fixture copy with two extra notes)

**Interfaces:**
- Produces: collection key `cekydelearningnotebook`; front matter `title`, `date`, `language`; CSS classes `notebook`, `notebook-list`, `notebook-date`, `notebook-lang`, `notebook-meta`, `notebook-body`, `notebook-back`.

- [ ] **Step 1: Write the failing check.** `check_notebook.py SRC` copies SRC (minus `.git`, `node_modules`, `proto-proxima`, `_site`) to a temp dir, adds fixtures `_cekydelearningnotebook/2025-01-05-older.md` (title `Older note`, no language) and `_cekydelearningnotebook/undated-note.md` (title `Undated note`, no date), runs `bundle exec jekyll build`, and asserts:
  - `cekydelearningnotebook/index.html` and `cekydelearningnotebook/2026-12-16-example.html` exist and both contain the robots meta;
  - index lists `示例笔记` before `Older note`, and lists `Undated note`;
  - the `Older note` list item has no `notebook-lang` and its page has no `·`;
  - `about.html` and `index.html` contain no robots meta and no `cekydelearningnotebook`;
  - no `robots.txt`/`sitemap.xml` mention it; no `docs/` in output;
  - the example page contains `<table>` and a back link to `/cekydelearningnotebook/`.
- [ ] **Step 2: Run it, expect FAIL** (`index.html` missing).
- [ ] **Step 3: Implement** the files above per the spec's design section.
- [ ] **Step 4: Run it, expect PASS**; screenshot index + example at desktop and 375px widths and look at them.
- [ ] **Step 5: Commit.**

### Task 2: Admin entry and docs

**Files:**
- Modify: `admin/config.yml` (new collection)
- Modify: `CONTENT.md` (notebook section)

**Interfaces:**
- Consumes: folder `_cekydelearningnotebook`, fields `title`, `date`, `language`, `body` from Task 1.

- [ ] **Step 1: Write the failing check:** `ruby -ryaml -e` loads `admin/config.yml` and asserts a collection with `folder == "_cekydelearningnotebook"`, field names `[title, date, language, body]`, `language` not required, and a slug starting with `{{year}}-{{month}}-{{day}}-` (keeps titles out of URLs, and lets Jekyll read the date from the filename).
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Add the collection** (label `学习笔记 Notebook`, slug `{{year}}-{{month}}-{{day}}-{{hour}}{{minute}}{{second}}`) and the `CONTENT.md` section (URL, how to add a note, that it is unlisted but not private).
- [ ] **Step 4: Run, expect PASS;** re-run Task 1's check.
- [ ] **Step 5: Commit.**
