# Corrections page: table layout — design

Short design (small change). Builds on
`2026-12-16-corrections-on-cloudflare-design.md`; only the page changes.

## Intent

Ceky wants `/cekydelearningnotebook/` to open on an overview: every
correction in a table, scannable at a glance. The entry form should stay out
of the way until it's wanted: it appears only after clicking **＋**.
Order is by entry time, **newest first** (Ceky's choice).

## Goals

- Records shown as a table with the columns 日期 | 语言 | 我说的 | 正确说法 | 要点 | 例句 | delete.
  我说的 stays struck through in grey, as now.
- On wide screens the table sits on the left. **＋** (next to the title)
  opens an entry panel on the right, and the table narrows to make room.
- On phones (≤ 768px) the table scrolls sideways. **＋** opens the panel over
  the whole screen.
- The panel has the same fields and keys as today's form:
  - 我说的 / 正确说法 / 要点 always visible; 例句 / 语言 under 更多.
  - 保存 or Ctrl/⌘+Enter saves.
  - After a save the panel **stays open** for the next entry, with the fields
    cleared, focus on 我说的, and the language kept.
  - × or Esc closes it. Closing keeps what was typed, so an accidental close
    loses nothing.
- Newest first: same order as now (server sorts by created_at desc).

## Non-goals

- No change to the Worker, D1, the password, or the login screen.
- No editing of existing records, no column sorting, no export (later, if wanted).

## Anti-goals

- The form must not be visible before ＋ is clicked.
- Saving must never lose the typed text on failure (kept from the current
  page).

## Approaches

1. **Table left, entry panel on the right after ＋** (picked; it is what
   Ceky described). Typing still shows the table, so a new entry can be
   checked against earlier ones.
2. ＋ opens a pop-up dialog over the table. It hides the table while typing,
   and Ceky asked for a left/right split.
3. ＋ adds an editable blank row at the top of the table, spreadsheet style.
   Multi-line text in narrow cells is cramped, and it is awkward on a phone.

## Kept as is

- Language filter above the table.
- 删除 asks before deleting.
- 锁上 top-right.
- Error and "not set up" messages.
- Signed-in token handling.

## Left to the builder (my calls)

- Column widths and wrapping:
  - 日期 doesn't wrap.
  - Text cells wrap and keep the user's line breaks.
- The phone table's minimum width.
- The panel's width on desktop.
- The panel stays in view while a long table scrolls.
- Empty state is a line under the table: 还没有记录，点 ＋ 添加第一条。
- If the panel is already open, ＋ just focuses 我说的.
