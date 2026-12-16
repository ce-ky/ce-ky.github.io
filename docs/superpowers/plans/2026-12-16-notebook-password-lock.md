# Notebook Password Lock Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every page under `/cekydelearningnotebook/` shows a password screen until the right password is entered; Ceky can set and change the password from the page itself.

**Architecture:** A `locked: true` page flag makes `default.html` render the page body inside a hidden container behind a lock screen (`_includes/notebook-lock.html`). `/notebook-lock.js` compares a PBKDF2 fingerprint of the typed password (WebCrypto) with `site.notebook_password`, remembers success in `localStorage`, and generates new fingerprint lines for `_config.yml`.

**Tech Stack:** Jekyll (github-pages gem), Liquid, vanilla JS + WebCrypto, CSS; tests: Python build checks + Playwright (Node) against a locally served build.

**Spec:** `docs/superpowers/specs/2026-12-16-notebook-password-lock-design.md`

## Global Constraints

- Fingerprint format, exactly: `pbkdf2-sha256$600000$<salt base64>$<hash base64>`; PBKDF2-SHA256, 600000 iterations, 16-byte random salt, 32-byte output, standard base64 with padding.
- `_config.yml` key `notebook_password`; `""` means no password set (page stays locked and shows set-up).
- The password itself never appears in any file, URL or request.
- `localStorage` key `notebookUnlocked` holds the fingerprint that was unlocked; it only counts if equal to the current `notebook_password`.
- New passwords: at least 6 characters, typed twice.
- Lock is independent of notebook layouts: only the `locked` flag and `default.html` know about it.

## Review Focus

1. JavaScript disabled → content stays hidden (no flash, no reveal).
2. Password changed in `_config.yml` → a device unlocked with the old one is locked again.
3. Page opened while `notebook_password` is empty → set-up form, content hidden.
4. Malformed `notebook_password` value (hand-edited) → stays locked with a clear message, never reveals.
5. Revealed content still lines up under the sidebar (nav.js alignment) on desktop, and stacks on a 375px phone.

---

### Task 1: Lock screen, unlock, remember, lock again

**Files:**
- Modify: `_config.yml` (`notebook_password: ""`, `locked: true` in the notebook collection defaults)
- Modify: `cekydelearningnotebook/index.html` (`locked: true`)
- Modify: `_layouts/default.html`, `nav.js`, `style.css`
- Create: `_includes/notebook-lock.html`, `notebook-lock.js`
- Test: `$SCRATCH/check_lock.py` + `$SCRATCH/lock_e2e.js`

**Interfaces:**
- Produces: element ids `notebook-lock` (lock `<main class="content">`, `data-password` = fingerprint), `lock-unlock` (form, input `lock-password`, error `lock-error`), `lock-setup` (form, used by Task 2), `locked-content` (hidden wrapper), `lock-bar` with buttons `lock-relock` and `lock-change`. JS functions `fingerprint(password, saltBytes, iterations) → Promise<string>` and `verify(password, stored) → Promise<boolean>`.

- [ ] **Step 1: Failing checks.** `check_lock.py SRC` builds a fixture copy with `notebook_password` set to a fingerprint of `correct horse 42` computed by Python `hashlib.pbkdf2_hmac`, asserts in the HTML: notebook index and entry contain `id="notebook-lock"`, the fingerprint in `data-password`, and the note title inside `id="locked-content"` that carries `hidden`; `about.html` has none of these. Then serves the build and runs `lock_e2e.js`: fresh visit → `#lock-unlock` visible, `示例笔记` not visible; wrong password → `#lock-error` text `密码不对`, content hidden; right password → content visible, `#lock-bar` visible; open the entry page → visible without asking; `#lock-relock` → locked, still locked after reload; JS disabled → `示例笔记` not visible; `localStorage.notebookUnlocked` set to a different fingerprint → locked; malformed `notebook_password` (`nope`) build → locked, unlock attempt shows an error, never reveals.
- [ ] **Step 2: Run, expect FAIL** (no `notebook-lock`).
- [ ] **Step 3: Implement** the files above.
- [ ] **Step 4: Run `check_lock.py` and `check_notebook.py`, expect PASS;** screenshot the lock screen and the unlocked index at 1280px and 375px and look at them.
- [ ] **Step 5: Commit.**

### Task 2: Set and change the password from the page

**Files:**
- Modify: `_includes/notebook-lock.html`, `notebook-lock.js`, `style.css`
- Modify: `CONTENT.md`
- Test: extend `check_lock.py` / `lock_e2e.js`

**Interfaces:**
- Consumes: Task 1 ids and `fingerprint()`.
- Produces: `lock-setup` form with inputs `lock-new`, `lock-confirm`, error `lock-setup-error`, output `lock-line` (readonly textarea), button `lock-copy`, link `lock-edit` → `https://github.com/ce-ky/ce-ky.github.io/edit/main/_config.yml`.

- [ ] **Step 1: Failing checks.** Empty-password build: fresh visit → `#lock-setup` visible, `#lock-unlock` hidden, content hidden; mismatched entries → `#lock-setup-error` says they differ; 5 characters → error mentions 6; matching `new pass 77` twice → `#lock-line` value matches `^notebook_password: "pbkdf2-sha256\$600000\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+"$`, and Python recomputes PBKDF2 from its salt and gets the same hash; `#lock-edit` href is the GitHub edit URL. Set-password build, after unlocking: `#lock-change` → content hidden, `#lock-setup` visible.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** the set-up / change flow and the `CONTENT.md` section (how to set and change the password; what the lock does not protect).
- [ ] **Step 4: Run both check scripts, expect PASS.**
- [ ] **Step 5: Commit.**
