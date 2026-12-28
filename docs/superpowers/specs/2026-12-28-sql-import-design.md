# Corrections page: import an SQL file — design

Short design (small change), approved by Ceky on 2026-12-28. It builds on
`2026-12-16-corrections-on-cloudflare-design.md` and the flashcard page
(PR #29). Both the page and the notebook Worker change.

## Intent

Ceky gets practice records from Claude as import files: one
`INSERT INTO corrections (...) VALUES (...);` per batch, like
`english-chunks-2026-12-23.sql`. Until now Ceky signed in to the Cloudflare
dashboard and ran each file in the D1 console. Ceky wants to import the file
on the notebook page instead and stop signing in to Cloudflare.

## Goals

- **Where:** the ＋ panel gets a switch at the top, 新记录 | 导入. 导入 shows:
  - a 选择文件 button for a `.sql` file;
  - a text box to paste the file's text into. A chosen file's text also goes
    into the box, so Ceky sees what will be read.
- **What it reads:** the files Claude makes. That is one or more
  `INSERT INTO corrections (<columns>) VALUES (...), (...);` statements, with
  `--` and `/* */` comments allowed.
  - The columns can be any of `said, correct, note, example, language,
    created_at`, in any order. `said` and `correct` must be there.
  - Each value is a `'...'` string, with `''` for a quote, or `NULL` (read as
    empty).
  - **Anything else** (another statement, another table, another kind of
    value, a row with the wrong number of values) means nothing is imported.
    The page says which statement it was.
- **Check before import:** as soon as the text changes, the page shows:
  - how many records it read;
  - their dates;
  - how many are already on the page.

  Example: 读到 39 条（2026-12-21），3 条已经有了，会跳过. The button reads
  导入 36 条, and it is disabled while nothing new can be imported.
- **Dates:** each record keeps the file's `created_at`. A record with none
  gets the import time. So the page lists the records in the same order as
  after a D1-console import.
- **Duplicates:** a record whose 我说的 and 正确说法 both match a record
  already saved, or an earlier record in the same file, is skipped. This
  means an import run twice adds nothing the second time. After the import
  the page says 导入 36 条，跳过 3 条重复.
- **All or nothing:** a failed import writes nothing. The text stays in the
  box, so Ceky can press the button again.
- **After it works:**
  - the box empties;
  - the new records show in the card deck and in 全部记录;
  - the card Ceky was on stays.
- **Size:** at most 500 records and 1 MiB per import. Each field keeps the
  existing 2000-character limit.

## Non-goals

- Other formats, such as JSON, tab-separated rows or Markdown tables. These
  can be added later.
- Editing records before import. Ceky fixes the text in the box, or asks
  Claude for a new file.
- Any change to the single-record form, the card or the table, apart from
  the panel switch.

## Anti-goals

- **The Worker never runs SQL text from the page.** The page turns the file
  into records, and the Worker writes them through its own fixed query. A
  file with `DELETE` or `DROP` in it can't touch the database. It isn't even
  sent.
- The import must not break login, the single-record save, delete, or the
  /admin OAuth routes.

## Approaches

1. **The page reads the file and sends records; the Worker checks them and
   writes them all at once.** Picked. A file can't harm the database, and
   the preview comes from the same reading of the file.
2. **The Worker runs the pasted SQL.** Simplest, but one stray statement can
   wipe the table, and limiting it to INSERTs means checking SQL text on the
   server anyway.
3. **Claude switches to JSON files.** The page would then read JSON instead,
   but Ceky would lose the D1 console as a fallback, since the console runs
   SQL and not JSON.

## How it's built (Claude's calls)

- **Worker:** `POST /notebook/corrections/import` with body
  `{records: [{said, correct, note?, example?, language?, created_at?}]}`.
  - It needs the token and has its own 1 MiB body limit.
  - Each field is checked as in the single save: strings, trimmed, at most
    2000 characters, `said` and `correct` required.
  - `created_at` must look like `2026-12-21T12:00:00.000Z`, and it is
    stored in that form.
  - **Answers:**
    - `200 {imported, skipped}` when the import works;
    - `400 {error: "invalid", index, field}` for a bad record;
    - `413 {error: "too_large"}` when the import is too big.
  - **Duplicates:** the Worker compares against the saved records and
    within the file.
  - **The write:** one `INSERT … SELECT … FROM json_each(?)` statement with
    the records as a single JSON parameter, in file order. It is one D1
    query, so all or nothing, and it stays under D1's per-query limits on
    bound parameters and queries per request.
- **Page:** a small reader in `app.js` that only knows the form above, and
  never `eval`s anything.
  - It works out the "already there" count from the records already loaded.
  - After the import it reloads the list.
- **Tests:** the scratch harnesses get new cases: the API checks and the
  browser checks for the panel.
- `CONTENT.md` "Using it" gets a line on importing.

## Left to the builder

- Exact wording of the messages, which follows the page's existing tone.
- The layout of the switch and the import view, which reuses the panel's
  existing styles.
