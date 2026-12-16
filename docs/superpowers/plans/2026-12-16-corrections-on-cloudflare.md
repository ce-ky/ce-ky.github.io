# Corrections on Cloudflare Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/cekydelearningnotebook/` becomes a password-protected log of corrections (said → correct, note, example, language) stored in Cloudflare D1 behind the existing Worker.

**Architecture:** The existing OAuth Worker (`admin/oauth-worker/worker.js`) delegates `/notebook/*` to a new module `admin/oauth-worker/notebook.js` (login → HMAC session token; list/create/delete corrections in D1 `NOTEBOOK_DB`; password from secret `NOTEBOOK_PASSWORD`). The Jekyll page is a static shell whose `app.js` talks to that API. The earlier notes collection and client-side lock are removed.

**Tech Stack:** Cloudflare Workers + D1, Wrangler 4 (local `wrangler dev` for tests), Jekyll, vanilla JS, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-16-corrections-on-cloudflare-design.md`

## Global Constraints

- Existing Worker routes `/`, `/status`, `/auth`, `/callback` behave exactly as before.
- Missing `NOTEBOOK_DB` binding or `NOTEBOOK_PASSWORD` → `/notebook/*` answers 503 `{"error":"not_configured"}`; the Worker still deploys and serves login.
- Error bodies are JSON `{"error": "<code>"}` with codes exactly: `not_configured`, `too_many_attempts` (429; ≥10 failures per IP in 15 min), `wrong_password` (401), `unauthorized` (401), `invalid` (400, plus `field`), `not_found` (404).
- Token `v1.<exp>.<sig>`, 180-day expiry, key derived from the password; `Authorization: Bearer`.
- Field limits: `said`, `correct` required after trim; each field ≤ 2000 chars; body ≤ 20 KB.
- CORS origins: `https://ce-ky.github.io`, `http://localhost:<any>`, `http://127.0.0.1:<any>`.
- Page: localStorage key `notebookToken`; all user text rendered with `textContent`; page stays `noindex` and unlinked.
- `wrangler.toml` D1 binding is committed only once Ceky supplies the database_id.

## Review Focus

1. A token issued before a password change → 401, page returns to the password form with 需要重新输入密码.
2. Network failure or 5xx while saving → the typed record stays in the form and an error shows.
3. Text containing `<script>` / HTML / newlines → shown literally, line breaks kept.
4. A filter is active and a record in another language is saved → the new record is still visible (filter switches to 全部).
5. Worker deployed with no D1 binding / no password → `/status`, `/auth` still work; page shows Cloudflare 上还没设置好.

---

### Task 1: Notebook API in the Worker

**Files:**
- Create: `admin/oauth-worker/notebook.js`
- Modify: `admin/oauth-worker/worker.js` (route `/notebook/` prefix to it), `admin/oauth-worker/README.md` (D1 + password setup), `.github/workflows/set-cloudflare-secrets.yml` (put `NOTEBOOK_PASSWORD` when the GitHub secret is non-empty)
- Test: `$SCRATCH/check_api.py` (runs `wrangler dev` on scratch configs)

**Interfaces:**
- Produces: `export async function handleNotebook(request, env, url) → Response` and the HTTP API in the spec.

- [ ] **Step 1: Failing check.** `check_api.py` starts `wrangler dev` three ways — full (binding + password `local test pw 9`), no password, no binding — and asserts: `/status` JSON unchanged and `/auth` 302 to github.com with `client_id` in all three; `/notebook/login` 503 `not_configured` in the two partial ones; full: OPTIONS preflight from `https://ce-ky.github.io` → 204 with that origin echoed, from `https://evil.example` → no allow-origin; wrong password 401 `wrong_password`; 10 wrong then right from the same IP → 429; (fresh IP header) right → token matching `^v1\.\d+\.[A-Za-z0-9_-]+$`, `expires` ≈ now+180d; list without/with tampered/expired-looking token → 401 `unauthorized`; create missing `said` → 400 `invalid`/`said`; 2001-char `note` → 400; 25 KB body → 400; create OK → 201 with id, trimmed fields, ISO `created_at`; list → newest first; delete → 204, again → 404; token signed for a different password → 401.
- [ ] **Step 2: Run, expect FAIL** (`/notebook/login` 404).
- [ ] **Step 3: Implement** `notebook.js`, the route in `worker.js`, workflow step, README section.
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Commit.**

### Task 2: Corrections page replaces the notes

**Files:**
- Rewrite: `cekydelearningnotebook/index.html`; Create: `cekydelearningnotebook/app.js`
- Modify: `_config.yml` (add `notebook_api: https://ce-ky-github-io.xt2236.workers.dev`; remove notebook collection + defaults, `timezone`, `notebook_password`), `_layouts/default.html` (remove `locked` wrapping, keep `noindex`), `admin/config.yml` (remove notebook collection), `nav.js` (revert to single `.content`), `style.css` (drop notes + lock styles, add app styles), `CONTENT.md`
- Delete: `_cekydelearningnotebook/`, `_layouts/notebook-entry.html`, `_includes/notebook-lock.html`, `notebook-lock.js`
- Test: `$SCRATCH/check_app.py` + `$SCRATCH/app_e2e.js` (Jekyll fixture build with `notebook_api` = local worker, served locally)

**Interfaces:**
- Consumes: Task 1 API.
- Produces: ids `nb-login` (form; `nb-password`, `nb-login-error`), `nb-app`, `nb-lock`, `nb-form` (`nb-said`, `nb-correct`, `nb-note`, `nb-more`, `nb-example`, `nb-language`, `nb-save`, `nb-form-error`), `nb-filter` (buttons with `data-language`, `""` = 全部), `nb-list` (items `.nb-item` with `data-id`, `.nb-delete`).

- [ ] **Step 1: Failing checks.** Static: built index has `noindex`, `data-api` = fixture URL, no `<li>`/note markup, no other page mentions the path, `_cekydelearningnotebook`/`notebook-lock` gone, `docs/` unpublished, `admin/config.yml` has no notebook collection. E2E (local worker, fresh D1): password form first; wrong → 密码不对; right → app; save said/correct/note → appears first, form cleared, focus on 我说的; Ctrl+Enter saves; empty 我说的 → error, nothing saved; `<b>x</b>\nline2` shown literally with line break; second language record + filter shows only it, 全部 shows both; saving another-language record while filtered → visible; reload → still logged in, records listed; delete (confirm) → gone after reload; 锁上 → password form, reload stays locked; token from old password (restart worker with new password) → 需要重新输入密码; worker stopped while saving → error, text kept; worker without password → Cloudflare 上还没设置好.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** and remove the listed files/config.
- [ ] **Step 4: Run, expect PASS;** screenshots at 1280px and 375px.
- [ ] **Step 5: Commit.**

### Task 3: D1 binding (when Ceky sends the database_id)

- [ ] Add `[[d1_databases]] binding = "NOTEBOOK_DB", database_name = "ce-ky-notebook", database_id = "<id>"` to `wrangler.toml`; `wrangler deploy --dry-run` parses it; commit; push; Workers Builds check green.
