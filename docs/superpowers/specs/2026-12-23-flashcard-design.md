# Corrections page: flashcard — design

Short design (small change). Builds on
`2026-12-16-corrections-table-layout-design.md` and the blur change (PR #28).
Only the page changes.

## Intent

Ceky wants the main part of `/cekydelearningnotebook/` to be a flashcard
for recall practice. The front shows what Ceky said; Ceky tries to recall
the better expression, then flips the card to check. The table stays, folded
away under the card, for looking things up and deleting.

## Goals

- **One card, in the middle of the page.**
  - **Front:** 我说的 (`said`), in large type.
  - **Back:** 正确说法 (`correct`) in large type, with 要点 (`note`) and
    例句 (`example`) in smaller type below. A note or example that is empty
    is left out.
  - Both sides show the language and the position (`3 / 89`) in small type
    at the top.
- **Flip (Ceky's rule):** a click anywhere on the card flips it, from front
  to back and back to front. Space flips too.
- **Arrows (Ceky's rule):** one arrow on the left edge of the card and one on
  the right. Left is the previous card, right is the next card. A click on an
  arrow changes the card and does **not** flip it. The new card always shows
  its front.
- **Order:** newest first, the same order as the table.
- **Language filter:** keeps its place above the card. It filters both the
  card deck and the table.
- **The table goes under the card**, in a section called 全部记录 that can be
  opened and closed (picked A). The table keeps everything it does today:
  its columns, blurred answers, and 删除.
- **＋ and the entry panel:** unchanged. After a save, the card jumps to the
  new record, front side up.

## Non-goals

- No change to the Worker, D1, the password, or the login screen.
- No scoring, no "got it / missed it" buttons, no spaced repetition.
- Position and shuffle aren't remembered between visits.

## Anti-goals

- The back must not be readable before the card is flipped. That includes
  text showing through the card, and text a screen reader announces early.
- An arrow click must never flip the card.

## Approaches

1. **Build the card into the existing page with plain JS and a CSS 3D flip**
   (picked). The page already runs on plain JS with no libraries, and the
   card reuses the records the table already loads.
2. A flashcard library. It adds a dependency for one card, and it would have
   to be restyled to match the site.
3. A separate practice page. That moves the card away from the records, but
   Ceky asked for the card as the main part of this page.

## Kept as is

- 锁上, ＋, the entry panel and its keys.
- Language filter.
- 删除 asks before deleting.
- Error and "not set up" messages.

## Left to the builder (my calls)

- **Arrows** wrap around: next on the last card goes to the first.
- **Keyboard:** ← and → also change the card, and Space flips. They work
  only when focus isn't in a text field.
- **Phones:** swipe left or right on the card to change it. The card is full
  width and the arrows stay on its edges.
- **打乱:** a small button next to the filter turns a shuffled order on and
  off. Off is newest first.
- **全部记录** starts closed, and its heading shows the count:
  `全部记录（89）`.
- **Front text:** plain, without the table's strike-through. On the card,
  the sentence is the question.
- **Flip motion:** about 0.4s. With `prefers-reduced-motion` the card
  switches sides without the motion.
- **Card size:** fixed minimum height. The card grows for long text.
- **Delete:** if the deleted record is the current card, the card moves to
  the next one.
- **Empty deck:** the card shows `还没有记录，点 ＋ 添加第一条。`. With a
  filter on, nothing in that language can't happen, because the filter only
  lists languages that have records.
