# Corrections Flashcard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The corrections page centres on one flashcard:
- the front shows 我说的;
- a click anywhere on the card flips it to 正确说法 (with 要点 and 例句);
- arrows on the card's left and right edges move to the previous or next record.

The table moves into a closed 全部记录 section under the card.

**Architecture:** Only the static page changes:
- `cekydelearningnotebook/index.html` (markup)
- `cekydelearningnotebook/app.js` (deck state, card rendering, flip, keys, swipe, shuffle; same IIFE and same `records` array the table uses)
- the notebook section of `style.css`, plus its lines in the `@media (max-width: 768px)` block

The Worker, D1 and the API stay as they are.

**Tech Stack:** Jekyll page, vanilla JS, CSS 3D transforms. Tests: Playwright, through the scratch harness:
- `check_app.py` builds the site, runs the Worker locally and drives `app_e2e.js`;
- `app_e2e.js` runs in the modes `main`, `phone`, `pwchange` and `unconfigured`.

**Spec:** `docs/superpowers/specs/2026-12-23-flashcard-design.md`

## Global Constraints

- **Front:** `said` only, in plain black. It is not struck through.
- **Back:** `correct`, then `note`, then `example`. An empty note or example is left out (`hidden`).
- **Both faces:** the language (as `span.nb-lang`, only when set) and the position `N / M`, at the top.
- **A click anywhere on the card flips it, both ways.** A click on an arrow changes the card and never flips it. A changed card always shows its front.
- **Arrows:** `‹` with `aria-label="上一张"` on the left, `›` with `aria-label="下一张"` on the right. They wrap around: next on the last card goes to the first, and previous on the first goes to the last. Both are hidden when the deck has fewer than 2 cards.
- **Order:** newest first, as the server sends it. The language filter applies to both the deck and the table. Changing the filter shows the deck's first card.
- **Keys:** Space or Enter flips, ← is the previous card, → is the next card. Keys are ignored while:
  - focus is in an `input`, `textarea`, `select`, `button`, `summary` or `a`, or anywhere in `#nb-panel`;
  - a modifier (Ctrl, ⌘, Alt) is held;
  - the deck is hidden.
  Space must not scroll the page.
- **Table:** sits inside `details#nb-all` (closed at start), whose summary reads `全部记录（N）`, with full-width parentheses. N is the number of rows shown under the current filter. Its columns, blur, click-to-reveal and 删除 are unchanged.
- **Save:** the card jumps to the new record, front up.
- **Delete:** if the deleted record was the current card, the card takes the next one in the deck. If it was the last card, the card wraps to the first.
- **Empty deck** (after records have loaded): the card front reads `还没有记录，点 ＋ 添加第一条。`, a click doesn't flip it, and the arrows are hidden. `#nb-list-status` no longer shows that line. It keeps 加载中…, error messages and delete errors.
- **Before the first load,** and after signing out, `#nb-deck` is hidden.
- **Flip:** a `rotateY(180deg)` transition of `0.4s`. Under `@media (prefers-reduced-motion: reduce)` the transition is `none`.
- **Faces:** both use `backface-visibility: hidden` and `-webkit-backface-visibility: hidden` (Safari on iPhone), and both have an opaque white background. The face not showing has `aria-hidden="true"`.
- **Text:** all user text goes in via `textContent` and keeps its line breaks (`white-space: pre-wrap; overflow-wrap: anywhere`).
- **Sizes:**
  - 我说的 and 正确说法 on the card: `24px`.
  - Meta, 要点 and 例句: `12px`, with 例句 in `#555555`.
  - Card: `min-height: 220px`. It grows with its text.
- **Swipe** (touch, Task 2): a horizontal move of more than 40px, larger than the vertical move, changes the card (left is next, right is previous). The click that may follow within 500ms doesn't flip.
- **打乱** (Task 2): `button#nb-shuffle` with `aria-pressed` and class `active` while on.
  - Turning it on makes a fresh Fisher–Yates order of all record ids (taken from `records`, newest first) and shows the first card.
  - Turning it off goes back to newest first and shows the first card.
- **Unchanged:** ＋, the entry panel and its keys, 锁上, the login, the error messages and the token handling.

## Review Focus

1. **A 300-character sentence with no spaces** must wrap inside the card. The card grows, and neither the card nor the page scrolls sideways, on desktop or phone. Test: Task 1 "arrows" step and the phone layout step.
2. **Space on a focused button** (an arrow, a filter button, 打乱, the 全部记录 summary) must only press that button, not flip the card as well. Test: Task 1 keys step, with Space on a focused `#nb-next`.
3. **Typing in the entry panel** (Space, the arrow keys) must never flip or change the card. Test: Task 1 keys step.
4. **A tap on an arrow on a touch phone** must change the card without a ghost click flipping it. Test: Task 2 phone touch step.
5. **HTML and line breaks in a record** must show literally on the card. Test: Task 1 "arrows" step, on the `<b>x</b>\nline2` card.

---

### Task 1: Card with flip and arrows, table folded into 全部记录

**Files:**
- Modify: `cekydelearningnotebook/index.html`, `cekydelearningnotebook/app.js`, `style.css` (the notebook section's header comment and rules, plus the notebook lines in the mobile block), `CONTENT.md` ("Using it")
- Test: `/tmp/claude-0/s/449377583185/scratchpad/app_e2e.js`

**Interfaces:**
- **Markup inside `div.nb-main`, in this order:**
  1. `div.nb-toolbar` holding the existing `#nb-filter`. Task 2 adds `#nb-shuffle` here.
  2. `p#nb-list-status`.
  3. `div#nb-deck.nb-deck[hidden]` (`position: relative`), holding:
     - `button#nb-prev.nb-arrow`
     - `div#nb-card.nb-card` with `role="button"` and `tabindex="0"`. Inside it is `div.nb-card-inner`, which holds `div.nb-face.nb-front` and `div.nb-face.nb-back`.
     - `button#nb-next.nb-arrow`

     The arrows are siblings of the card, not children, so their clicks never reach the card's click handler. They are positioned over the card's left and right edges, vertically centred, and above it (`z-index: 2`).
  4. `details#nb-all.nb-all`, holding `summary#nb-all-label` and then the existing `div.nb-table-wrap` and table, unchanged.
- **Faces:**
  - Each face starts with `p.nb-card-meta`, holding `span.nb-lang` (when set) and `span.nb-card-pos`.
  - The front then has `p#nb-card-said`.
  - The back then has `p#nb-card-correct`, `p#nb-card-note` and `p#nb-card-example`.
  - `#nb-card` gets class `nb-flipped` while showing its back.
- **Deck state in `app.js`:**
  ```
  var loaded, currentId, lastIndex, flipped, shuffled, shuffleOrder
  ```
  - `shuffled` stays `false` until Task 2.
  - `refresh()` sets `loaded = true` on success.
  - `signOut()` resets all of them: not loaded, no card, front up.
- **New functions in `app.js`:**
  - `deck() -> record[]`: the filtered records, newest first, or in `shuffleOrder` when `shuffled` is on.
  - `renderCard()`: called at the end of `render()`.
    - It finds `currentId` in `deck()`. If it's missing, it uses `lastIndex`, wrapped to 0 when it is past the end, and that gives the "next card after a delete" rule.
    - It keeps `flipped` only when the card's id is unchanged.
    - It fills both faces, toggles the arrows and `aria-hidden`, and updates `#nb-all-label`.
  - `showCard(index: number)`: wraps the index, sets `currentId` and `lastIndex`, sets `flipped = false`, then calls `renderCard()`.
  - `move(delta: number)`: calls `showCard(lastIndex + delta)`.
  - `setFlipped(on: boolean)`: does nothing on an empty deck.
- **Hooks in existing code:**
  - A filter click sets `currentId = null; lastIndex = 0` before calling `render()`.
  - A successful save sets `currentId = res.data.id`.
- **The existing document `keydown` listener** keeps its Esc branch and gains the Space, Enter, ← and → handling under the ignore rules in Global Constraints.

- [ ] **Step 1: Write the failing tests** in `app_e2e.js`

  1. Add these helpers:
     ```js
     const openAll = async (page) => { if (!(await page.locator('#nb-all').evaluate((d) => d.open))) await page.click('#nb-all-label'); };
     const pos = (page) => page.locator('#nb-card .nb-front .nb-card-pos').innerText();
     const flippedNow = (page) => page.locator('#nb-card').evaluate((el) => el.classList.contains('nb-flipped'));
     const cardSaid = (page) => page.locator('#nb-card-said').innerText();
     ```
  2. Call `await openAll(page)` first in each of these steps, which need the table visible:
     - `long unbroken text wraps inside the table`
     - both blur steps
     - `删除 asks first…`
     - `scrolled down a long table…`
     - phone `table scrolls sideways`
     - phone touch blur (on `tp`)

     The "long unbroken text" step also adds the assertion `scrollWidth > 0`, so a hidden table can't pass by accident.
  3. Change `entry panel is hidden until ＋; table has the six columns`:
     - Drop the `#nb-list-status` 还没有记录 check.
     - Instead, `#nb-card-said` includes `还没有记录` and `#nb-next` is not visible.
     - After a click on `#nb-card` and 500ms, `flippedNow` is `false`.
     - Rename the step to `…; empty card says 还没有记录`.
  4. Insert these steps right after `例句 shows in its own column`. The deck has 5 records at that point, newest first: `example said`, `x×300`, `<b>x</b>\nline2`, `He don't like it`, `I go there yesterday`.
     - `'card front shows the newest 我说的; back hidden; 全部记录 starts closed'`:
       - `cardSaid` is `'example said'` and `pos` is `'1 / 5'`.
       - `#nb-all` `.open` is `false`.
       - `#nb-all-label` text is `'全部记录（5）'`.
       - `.nb-back` has `aria-hidden` `'true'`.
       - `elementFromPoint` at the card centre is inside `.nb-front`.
       - The front `#nb-card-said` has computed `text-decoration-line` `'none'`.
     - `'clicking the card flips it, clicking again flips back'`:
       - Click `#nb-card` and wait 500ms. Then `flippedNow` is `true`, `elementFromPoint` at the card centre is inside `.nb-back`, `#nb-card-correct` is `'example correct'`, `#nb-card-example` is `'An example.'`, and `.nb-front` has `aria-hidden` `'true'`.
       - Click `#nb-card` at `{ x: 60, y: 8 }` (top-left area, not an arrow) and wait 500ms. Then `flippedNow` is `false`.
     - `'arrows change the card without flipping; wrap at both ends'`:
       - Flip, then click `#nb-next`. Now `pos` is `'2 / 5'` and `flippedNow` is `false`.
       - On this x×300 card, `#nb-card` `scrollWidth <= clientWidth + 1`, and the document doesn't scroll sideways.
       - Click `#nb-next`. Now `#nb-card-said` `textContent` is `'<b>x</b>\nline2'`, and there are 0 `b` elements inside `#nb-card`.
       - Click `#nb-prev` twice. Now `pos` is `'1 / 5'`.
       - Click `#nb-prev`. Now `pos` is `'5 / 5'` and `cardSaid` is `'I go there yesterday'`.
       - Flip. Now `#nb-card-note` is `'past tense'`, `#nb-card-example` is hidden, and the back's `.nb-lang` is `'English'`.
       - Click `#nb-next`. Now `pos` is `'1 / 5'` and the card is not flipped.
     - `'keys: → / ← change the card, Space flips; not while typing or on a button'`:
       - Blur the active element and record `scrollY`.
       - Press `ArrowRight`. Now `pos` is `'2 / 5'`.
       - Press `Space`. Now `flippedNow` is `true` and `scrollY` is unchanged.
       - Press `ArrowLeft`. Now `pos` is `'1 / 5'` and `flippedNow` is `false`.
       - Focus `#nb-next` and press `Space`. Now `pos` is `'2 / 5'` and `flippedNow` is `false`.
       - Open the panel and type `'a b'` into `#nb-said`, then press `ArrowRight`. Now `pos` is still `'2 / 5'`, `flippedNow` is `false`, and `#nb-said` is `'a b'`.
       - Clear `#nb-said` and press `Escape`.
  5. Extend these existing steps:
     - `saving another language while filtered…`:
       - Before filling, flip the card.
       - At the end, assert `cardSaid` is `'filtered save'`, `pos` is `'1 / 7'` and `flippedNow` is `false`.
     - `language filter shows only that language…`:
       - While 日本語 is on, `pos` is `'1 / 1'` and `#nb-next` is not visible.
       - After 全部, `pos` is `'1 / 6'`.
     - `删除 asks first…`:
       - After the accepted delete and `waitCount(page, 6)`, but before the reload, `cardSaid` is `'彼は学生がです'` and `#nb-all-label` is `'全部记录（6）'`.
     - The last `main` step becomes `'signing in again starts with the panel closed and the card on its first front'`:
       - The panel is hidden, `pos` is `'1 / 7'` and `flippedNow` is `false`.
       - Before `锁上` in the step just above it, flip the card.
  6. Add phone step `'phone: the card fits the screen with both arrows on it'`:
     - The `#nb-card` box width is ≤ 375 − 32 + 1.
     - Each `.nb-arrow` box is inside the `#nb-deck` box and is ≥ 32px wide and tall.
     - Press `#nb-next` until `cardSaid` starts with `xxxx` (the x×300 card). There, `#nb-card` `scrollWidth <= clientWidth + 1` and the document doesn't scroll sideways.

- [ ] **Step 2: Run the tests and see them fail**

  Run: `python3 /tmp/claude-0/s/449377583185/scratchpad/check_app.py /home/user/ce-ky.github.io`

  Expected: FAIL on the new card steps (`#nb-card` not found) and on the steps that call `openAll`.

- [ ] **Step 3: Markup in `index.html`**

  Write the structure from the Interfaces block. The faces' text nodes start empty. The table markup moves into `#nb-all` unchanged.

- [ ] **Step 4: Deck logic in `app.js`**

  Write the state, `deck`, `renderCard`, `showCard`, `move` and `setFlipped`, and hook them into `render`, `refresh`, `signOut`, the filter click and `save`.
  - Card click: `setFlipped(!flipped)`.
  - Arrow clicks: `move(-1)` and `move(1)`.
  - Extend the keydown listener.
  - Update the comment at the top of `app.js` so it mentions the card.

- [ ] **Step 5: Styles in `style.css`**

  - Add the card and arrow rules with the values from Global Constraints. Faces share one grid cell (`grid-area: 1 / 1`), so the card is as tall as its taller face. The card is `perspective: 1000px`, and `.nb-card-inner` is `transform-style: preserve-3d`.
  - Card: border `1px solid #000000`, cursor `pointer`, and padding that keeps text clear of the arrows. Focus ring `2px solid #00ffaa`, as the inputs have.
  - Style `.nb-all summary` like the existing `summary`.
  - Add the reduced-motion rule.
  - In the mobile block, the card is full width and the arrows keep ≥ 32px boxes.
  - Update the section's header comment ("a flashcard, with the table under 全部记录").

- [ ] **Step 6: Update `CONTENT.md` "Using it"**

  Replace the table bullet and the blur bullet with:
  - the card: click to flip, the arrows or ← → to move, Space to flip;
  - the table under **全部记录** (still blurred, with **删除**).

- [ ] **Step 7: Run the tests and see them pass**

  Run: `python3 /tmp/claude-0/s/449377583185/scratchpad/check_app.py /home/user/ce-ky.github.io`

  Expected: every check passes (`N/N checks passed`).

- [ ] **Step 8: Commit**

  ```bash
  git add cekydelearningnotebook/index.html cekydelearningnotebook/app.js style.css CONTENT.md
  git commit -m "Notebook page: flashcard with flip and arrows, table under 全部记录"
  ```

### Task 2: 打乱 and swipe

**Files:**
- Modify: `cekydelearningnotebook/index.html`, `cekydelearningnotebook/app.js`, `style.css`, `CONTENT.md`
- Test: `/tmp/claude-0/s/449377583185/scratchpad/app_e2e.js`

**Interfaces:**
- Consumes from Task 1:
  - `deck()`, `showCard(index)`, `move(delta)`, `setFlipped(on)`, `renderCard()`;
  - the state `shuffled`, `shuffleOrder`, `currentId`;
  - `div.nb-toolbar`.
- Produces:
  - `button#nb-shuffle.nb-shuffle` (`打乱`, `aria-pressed="false"`), placed in `div.nb-toolbar` after `#nb-filter`.
  - `shuffleIds(ids: number[]) -> number[]`, called on `records`' ids in newest-first order, with exactly this loop on a copy:
    ```js
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    ```
  - Saving while shuffled puts the new id at the front of `shuffleOrder`.
  - A deleted id is removed from `shuffleOrder`.
  - `signOut()` turns shuffle off.

- [ ] **Step 1: Write the failing tests** in `app_e2e.js`

  1. In `main`, insert this step right before `删除 asks first…` (the deck has 7 records, newest first):

     `'打乱 shuffles all cards; pressing it again goes back to newest first'`

     - Collect `cardSaid` for the 7 cards in order with `#nb-next`, giving `before`.
     - Run `page.evaluate(() => { window.__rnd = Math.random; Math.random = () => 0; })`, then click `#nb-shuffle`.
     - `#nb-shuffle` has `aria-pressed` `'true'` and `pos` is `'1 / 7'`.
     - Collect the 7 cards again, giving `after`. It must equal `before.slice(1).concat(before[0])`: the loop above with `Math.random() = 0` moves the first id to the end and shifts the rest forward.
     - Restore `Math.random = window.__rnd` and click `#nb-shuffle`.
     - `aria-pressed` is `'false'`, `pos` is `'1 / 7'` and `cardSaid` is `before[0]`.
  2. In `phone`, add `'phone (touch): swipe left / right changes the card without flipping; tapping an arrow doesn't flip'`. Use a touch context (`isMobile: true, hasTouch: true`) and `tctx.newCDPSession(tp)`.
     - Start with `pos` `'1 / 7'`.
     - Swipe left across the card: `Input.dispatchTouchEvent` `touchStart` at (card centre x + 80, centre y), `touchMove` to x − 80, then `touchEnd`. Wait 600ms. Now `pos` is `'2 / 7'` and `flippedNow` is `false`.
     - Swipe right the same way. Now `pos` is `'1 / 7'`.
     - Tap `#nb-next` and wait 600ms. Now `pos` is `'2 / 7'` and `flippedNow` is `false`.
     - Tap `#nb-card` and wait 600ms. Now `flippedNow` is `true`.

- [ ] **Step 2: Run the tests and see them fail**

  Run: `python3 /tmp/claude-0/s/449377583185/scratchpad/check_app.py /home/user/ce-ky.github.io`

  Expected: FAIL on the 打乱 step (`#nb-shuffle` not found) and on the swipe step (`pos` stays `1 / 7`).

- [ ] **Step 3: Implement 打乱 and swipe**

  - Add the `#nb-shuffle` markup, `shuffleIds`, and the toggle handler. Make `deck()` honour `shuffleOrder`, and add the save, delete and sign-out hooks from Interfaces.
  - Add `touchstart` and `touchend` listeners on `#nb-card` (`passive: true`) with the 40px threshold. Record `swipedAt` there, and have the card's click handler ignore clicks within 500ms of it.
  - Style: `.nb-toolbar` is a flex row (filter buttons, then 打乱) using the margins `.nb-filter` has today. `#nb-shuffle.active` uses the existing `.nb button.active` look.
  - Add to `CONTENT.md`: 打乱 turns the random order on and off, and on a phone you can swipe the card left or right.

- [ ] **Step 4: Run the tests and see them pass**

  Run: `python3 /tmp/claude-0/s/449377583185/scratchpad/check_app.py /home/user/ce-ky.github.io`

  Expected: every check passes.

- [ ] **Step 5: Commit**

  ```bash
  git add cekydelearningnotebook/index.html cekydelearningnotebook/app.js style.css CONTENT.md
  git commit -m "Notebook page: 打乱 and swipe for the flashcard"
  ```
