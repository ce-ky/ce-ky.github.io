# Corrections Table Layout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The corrections page opens on a table of all records, newest first. The entry form appears only after clicking ＋:
- on wide screens, as a panel to the right of the table;
- on phones, over the whole screen.

**Architecture:** Only the static page changes:
- `cekydelearningnotebook/index.html` (markup)
- `cekydelearningnotebook/app.js` (rendering and the panel's open/close)
- the notebook section of `style.css`

The Worker API, its responses, and the server's ordering (created_at desc) stay as they are.

**Tech Stack:** Jekyll page, vanilla JS, CSS. Tests: Playwright via the scratch harness. `check_app.py` builds the site, runs the Worker locally, and drives `app_e2e.js`.

**Spec:** `docs/superpowers/specs/2026-12-16-corrections-table-layout-design.md`

## Global Constraints

- Table columns, in this order and with these header texts: `日期 | 语言 | 我说的 | 正确说法 | 要点 | 例句`, plus a last column holding the row's delete button.
- Newest first.
- The entry panel is hidden until ＋ is clicked.
- ≤ 768px: the panel covers the whole screen and the table scrolls sideways.
- The panel keeps today's fields, ids and keys:
  - fields `#nb-said #nb-correct #nb-note`, with `#nb-more` holding `#nb-example #nb-language`
  - `#nb-save`, Ctrl/⌘+Enter, `#nb-form-error`
- After a successful save the panel stays open:
  - 我说的 / 正确说法 / 要点 / 例句 are cleared
  - the language is kept
  - focus goes to `#nb-said`
- × (`#nb-close`) or Esc closes the panel. The typed text stays in the fields.
- If the panel is already open, ＋ (`#nb-add`) just focuses `#nb-said`.
- Empty state, shown in `#nb-list-status`: `还没有记录，点 ＋ 添加第一条。`
- All user text goes in via `textContent`, and line breaks are kept (`white-space: pre-wrap`).
- 我说的 stays struck through in grey.
- Unchanged: the language filter, 删除 with confirm, 锁上, the error messages, and the token handling.

## Review Focus

1. A long sentence or a word with no spaces in a narrow column must wrap inside its cell, not push the table wider than the screen on desktop. Test: a 300-char no-space 我说的 with the panel open at 1280 → the table wrapper's `scrollWidth` ≤ its `clientWidth` + 1.
2. Pressing Esc while a delete confirm is showing must not also close the panel. Native `confirm()` swallows the key, so there is nothing to add. Verified by the existing 删除 test running with the panel open.
3. Signing out with the panel open (锁上, or a 401) then signing back in → the panel starts closed. Test: open panel, 锁上, log in, panel hidden.
4. On a phone, the ＋ panel must sit above the fixed 锁上 button and be scrollable when the keyboard shrinks the viewport. Test: at 375×760 the panel's box covers the viewport, and `elementFromPoint` at the top-right corner hits the panel, not 锁上.
5. After a reload, ＋ still works and the first row is the newest record. This is covered by the reload step plus the newest-first assertion.

---

### Task 1: Table with a ＋ entry panel

**Files:**
- Modify: `cekydelearningnotebook/index.html`, `cekydelearningnotebook/app.js`, `style.css` (the "Learning notebook: corrections" section, plus the `@media (max-width: 768px)` block), `CONTENT.md` ("Using it": records are a table; ＋ opens the entry panel, × / Esc closes it)
- Test: `/tmp/claude-0/s/449377583185/scratchpad/app_e2e.js`, `/tmp/claude-0/s/449377583185/scratchpad/check_app.py`

**Interfaces:**
- Markup (new ids and classes; every other id stays as it is):
  - `button#nb-add` (text `＋`, `aria-label="添加记录"`, `aria-controls="nb-panel"`, `aria-expanded`) next to the `纠正记录` title.
  - `div.nb-body`, a flex row, containing:
    - `div.nb-main`, holding `#nb-filter`, `#nb-list-status`, and `div.nb-table-wrap` > `table.nb-table` > `thead` + `tbody#nb-list`
    - `aside#nb-panel.nb-panel[hidden]`, holding the heading `新记录`, `button#nb-close` (`×`, `aria-label="收起"`) and the existing `form#nb-form`
- Rows: `tr.nb-item[data-id]` with these cells:
  - `td.nb-date` — local date as YYYY-MM-DD
  - a td holding `span.nb-lang` (only when a language is set)
  - a td holding `del.nb-said`
  - `td.nb-correct`
  - `td.nb-note`
  - `td.nb-example` — the example text itself, with no `例：` prefix
  - a td holding `button.nb-delete` (`删除`)
- `app.js` adds `openPanel()` and `closePanel()`. `closePanel()` doesn't touch the field values. `signOut()` calls `closePanel()`.

- [ ] **Step 1: Write the failing tests**

  1. In `app_e2e.js`, `fillRecord` first runs `if (!(await visible(page, '#nb-panel'))) await page.click('#nb-add')`.
  2. Add steps to `main`, inserted right after "right password opens an empty log":
     - `'entry panel is hidden until ＋; table has the six columns'`:
       - `#nb-panel` not visible, `#nb-add` visible
       - `#nb-list-status` text includes `还没有记录`
       - `thead th` texts (first six, trimmed) equal `['日期','语言','我说的','正确说法','要点','例句']`
     - `'＋ opens the panel to the right of the table, focus on 我说的'`:
       - click `#nb-add`; `#nb-panel` is visible; the active element id is `nb-said`
       - `#nb-panel` box `x` ≥ `.nb-table-wrap` box `x + width - 1`
  3. Extend the existing `'保存 adds the record…'` step: also require `#nb-panel` to be visible after the save.
  4. Add steps after the HTML step:
     - `'long unbroken text wraps inside the table'`:
       - save 我说的 = `'x'.repeat(300)`, 正确说法 = `'y'`
       - `.nb-table-wrap`: `scrollWidth <= clientWidth + 1` (at the default 1280 viewport)
     - `'例句 shows in its own column'`:
       - open `#nb-more`, fill 例句 `'An example.'`, save
       - the first row's `.nb-example` text is `'An example.'`
  5. Raise the record counts in the later steps (filter, reload, delete, network, server-error), and in the `pwchange` mode, by **+2** for the two extra records. The filter step's English and 日本語 counts follow from that.
  6. Add steps after the 删除 step:
     - `'Esc closes the panel and keeps the typed text; ＋ brings it back'`:
       - fill 我说的 `'draft'`, press Escape; panel hidden
       - click `#nb-add`; `#nb-said` value is `'draft'`
       - clear it
     - `'× closes the panel'`: click `#nb-close`; panel hidden
  7. Extend the 锁上 step: open the panel before 锁上. After logging in again (the existing tail of `main`), assert `#nb-panel` is hidden.
  8. Add a `phone` mode. It uses a context with `viewport {width:375,height:760}` and `storageState: stateFile`:
     - `'phone: ＋ panel covers the screen and sits above 锁上'`:
       - wait for rows; click `#nb-add`
       - the panel box is x ≤ 1, y ≤ 1, width ≥ 374, height ≥ 759
       - `document.elementFromPoint(360, 30).closest('#nb-panel')` is non-null
       - click `#nb-close`; panel hidden
     - `'phone: table scrolls sideways'`: `.nb-table-wrap` has `scrollWidth > clientWidth`
  9. In `check_app.py`, run `e2e("phone", base, state)` right after `e2e("main", …)`, while the PW1 Worker is still up.

- [ ] **Step 2: Run to verify the new steps fail**

  Run: `timeout 900 python3 /tmp/claude-0/s/449377583185/scratchpad/check_app.py .`

  Expected: FAIL on the new panel, table and phone steps, which find no `#nb-add`, `#nb-panel` or `thead`.

- [ ] **Step 3: Implement**

  **Markup:**
  - Restructure `index.html` as in Interfaces.
  - Move `#nb-form` into `#nb-panel` unchanged.

  **`app.js`:**
  - `renderItem(r)` builds a `tr` with the cells listed in Interfaces.
  - The empty-state text becomes `还没有记录，点 ＋ 添加第一条。`
  - `#nb-add` click: open the panel, or focus `#nb-said` if it's already open.
  - `#nb-close` click: close.
  - A `keydown` Escape on `document` while the panel is open: close. `blur()` the active element first so focus isn't left inside a hidden panel.
  - Keep `aria-expanded` on `#nb-add` in step.

  **CSS:**
  - `.nb-body`: `display:flex; gap:20px; align-items:flex-start`
  - `.nb-main`: `flex:1; min-width:0`
  - `.nb-panel`: `flex:none; width:320px; position:sticky; top:20px`, with `[hidden]{display:none}` restated
  - `.nb-table-wrap`: `overflow-x:auto`
  - `.nb-table`: `width:100%; border-collapse:collapse`
    - th/td: `text-align:left; vertical-align:top; padding:6px 8px; border-bottom:1px solid #000`
    - `.nb-date`: `white-space:nowrap`
  - Text cells keep the existing pre-wrap / `overflow-wrap:anywhere` rule.
  - Drop the old `.nb-list` / `.nb-item` card rules, and `.nb-form`'s `max-width`.
  - In the 768px block:
    - `.nb-panel`: `position:fixed; inset:0; width:auto; z-index:10; background:#fff; overflow-y:auto; padding:16px`
    - `.nb-table`: `min-width:640px`

- [ ] **Step 4: Run to verify everything passes**

  Run: `timeout 900 python3 /tmp/claude-0/s/449377583185/scratchpad/check_app.py . && timeout 900 python3 /tmp/claude-0/s/449377583185/scratchpad/check_api.py .`

  Expected: `N/N checks passed` for both scripts (the API is untouched: 40/40).

- [ ] **Step 5: Screenshots**

  Update `shots_app.js` to click `#nb-add` before filling. Take screenshots at 1280 and 375, with the panel closed and with it open. Look at them before committing.

- [ ] **Step 6: Commit**

```bash
git add cekydelearningnotebook/index.html cekydelearningnotebook/app.js style.css CONTENT.md
git commit -m "Notebook page: table of corrections, entry panel behind ＋"
```
