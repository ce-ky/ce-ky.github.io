# Notebook SQL Import Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ceky can import the `INSERT INTO corrections …` files Claude makes from the notebook page's ＋ panel, without the Cloudflare dashboard.

**Architecture:**
- **The page** reads the pasted or chosen file into records with a small reader that only knows that INSERT form. It shows a preview, then POSTs the records as JSON.
- **The Worker** checks every record, drops duplicates, and writes the rest in one `INSERT … SELECT … FROM json_each(?)` statement. It never runs SQL text from the page.

**Tech Stack:**
- the Cloudflare Worker module `admin/oauth-worker/notebook.js` with D1;
- plain ES5-style JS in `cekydelearningnotebook/app.js`;
- Jekyll page `cekydelearningnotebook/index.html`;
- `style.css`;
- the scratch harnesses `check_api.py` and `check_app.py` + `app_e2e.js` (wrangler dev + local D1, Playwright).

**Spec:** `docs/superpowers/specs/2026-12-28-sql-import-design.md`

## Global Constraints

- **Limits:** at most 500 records and 1 MiB (1,048,576 bytes) per import. Each field is at most 2000 characters. The single-record save keeps its 20 KB body limit.
- **Columns read:** `said, correct, note, example, language, created_at`. `said` and `correct` are required.
- **`created_at`:** must match `YYYY-MM-DDTHH:MM:SS(.sss)?Z` and be a real date, so `2026-02-30…` is refused. It is stored as `new Date(x).toISOString()`. A missing or empty one gets the import time, one timestamp for the whole import.
- **Duplicates:** the key is trimmed `said` + trimmed `correct`, exact match. A record is skipped if its key matches a saved record or an earlier record in the same import.
- **All or nothing:** any invalid record means nothing is written.
- **Order:** records are inserted in file order, so ids rise in file order. Listing stays `ORDER BY created_at DESC, id DESC`.
- **Copy (Chinese, exact):**
  - switch: `新记录` / `导入`;
  - button: `导入 N 条`, or `导入` when nothing can be imported;
  - preview: `读到 N 条（日期、日期），K 条已经有了，会跳过。`;
  - result: `导入 N 条，跳过 K 条重复。`;
  - the other messages are listed in Tasks 2–3.
- **Nothing else changes:** no change to login, single save, delete, /admin OAuth routes, the card or the table.
- **Commits:** end with the two attribution lines from the session. No model name goes in any commit or file.

## Review Focus

1. **A file with a statement other than an INSERT into corrections** (`DELETE`, `DROP`, `UPDATE`, another table) must be refused whole, client-side, before anything is sent. Test: Task 2, "DELETE / DROP / other table are refused".
2. **Semicolons, `--` and newlines inside quoted text** (`'It''s fine; really'`) must not split statements or end strings. Test: Task 2, "comments, quotes, semicolons and newlines inside values".
3. **Importing the same file twice** must add nothing the second time, and the page must say so before Ceky presses the button. Test: Task 2, "already-saved records are counted and the button counts only new ones". Server side: Task 1, "re-import → imported 0, skipped 3".
4. **A sign-out (401) or network failure mid-import** must keep the pasted text so Ceky can retry. Test: Task 3, "network failure / 401 keep the text".
5. **Real-looking but impossible dates** (`2026-02-30T12:00:00.000Z`, `2026-12-21` with no time) must be refused, not rolled to another day. Test: Task 1, "bad created_at → 400".

---

### Task 1: Worker import endpoint

**Files:**
- Modify: `admin/oauth-worker/notebook.js` (route, handler, header comment)
- Test: `/tmp/claude-0/s/449377583185/scratchpad/check_api.py`. Add a block after "delete without a token → 401" and before the rate-limit section.

**Interfaces:**
- Produces: `POST /notebook/corrections/import`. It needs `Authorization: Bearer <token>` and has the same CORS as the other routes.
  - Body: `{records: [{said, correct, note?, example?, language?, created_at?}, …]}`.
  - `200 {imported: n, skipped: k}`: the import worked.
  - `400 {error: "invalid", field: "body"}`: not JSON, or not an object.
  - `400 {error: "invalid", field: "records"}`: `records` is missing, not an array, or empty.
  - `400 {error: "invalid", index: i, field: f}`: `i` is the 0-based index. `f` is one of `record` (not an object), `said`, `correct`, `note`, `example`, `language`, `created_at`.
  - `413 {error: "too_large"}`: the body is over 1 MiB (declared or actual), or there are more than 500 records.

- [ ] **Step 1: Write the failing checks in `check_api.py`**

  Helpers: `imp = lambda recs: call(base, "POST", "/notebook/corrections/import", {"records": recs}, auth)`; `count()` = the length of GET `/notebook/corrections`.

  - **"import without a token → 401":** a POST with no auth gives `401`.
  - **"import → 200 imported 3, CORS":** import `A = {said:" imp A ", correct:"A ok", note:"n", example:"e", language:"English", created_at:"2026-12-21T12:00:00.000Z"}`, `B = {said:"imp B", correct:"B ok", created_at:"2026-12-21T12:00:00Z"}` and `C = {said:"imp C", correct:"C ok"}`.
    - The answer is `200 {"imported":3,"skipped":0}` with `access-control-allow-origin == SITE`.
  - **"imported records keep file order, dates and trimmed fields":** in the list, with `id(X)` meaning X's id:
    - `id(A) < id(B) < id(C)`;
    - A's said is `"imp A"`;
    - A's and B's created_at are both `"2026-12-21T12:00:00.000Z"`;
    - C's created_at is ISO now (within 120 s);
    - B's note, example and language are `""`;
    - B is listed directly before A.
  - **"re-import → imported 0, skipped 3":** the same three give `{"imported":0,"skipped":3}`, and `count()` is unchanged.
  - **"duplicates within the file and against saved"**: `[{said:"imp D",correct:"D ok"},{said:" imp D ",correct:"D ok "},{said:"imp A",correct:"A ok"}]` gives `{"imported":1,"skipped":2}`.
  - **"one bad record → 400 and nothing written":** `[{said:"ok1",correct:"ok1"},{said:"x"}]` gives `400 {"error":"invalid","index":1,"field":"correct"}`. `count()` is unchanged, and `"ok1"` is not in the list.
  - **"bad created_at → 400":** each of `"2026-12-21"`, `"2026-02-30T12:00:00.000Z"`, `"yesterday"` and `5` at index 0 gives `{"error":"invalid","index":0,"field":"created_at"}`.
  - **"other bad fields → 400":**
    - a 2001-char note gives `field "note"`;
    - `said: 3` gives `field "said"`;
    - `records: ["x"]` gives `field "record"`;
    - `records: {}`, `records: []` and a missing `records` each give `{"error":"invalid","field":"records"}`.
  - **"too big → 413":**
    - 501 tiny records give `413 {"error":"too_large"}`;
    - a raw body of 1.1 MB, e.g. 3 records with 400 KB notes, also gives `413`;
    - `count()` is unchanged after both.
  - **"500 records import in one go":** 500 records `{said:f"bulk {i}",correct:"ok"}` give `{"imported":500,"skipped":0}`.
  - **"single save still refuses 25 KB":** this is the existing check. Leave it as it is and make sure it still passes.

- [ ] **Step 2: Run and see the new checks fail**

  Run: `cd /home/user/ce-ky.github.io && python3 /tmp/claude-0/s/449377583185/scratchpad/check_api.py .`
  Expected: the new import checks FAIL, with 404 `not_found`. The 40 earlier checks PASS.

- [ ] **Step 3: Implement in `notebook.js`**
  - Constants: `MAX_IMPORT_BYTES = 1024 * 1024` and `MAX_IMPORT_RECORDS = 500`.
  - Give `readJsonObject(request, maxBytes = MAX_BODY_BYTES)` a size argument. It must be able to tell "too large" from "invalid", for example by returning a `TOO_LARGE` sentinel. The single save still answers 400 for both, as it does today.
  - Pull the per-field check out of `createCorrection` into `cleanRecord(body) -> {record} | {field}`. Both handlers use it. The field rules and error fields of the single save don't change.
  - **`importCorrections(request, db, respond)`, in order:**
    1. Check the body, the size and `records`.
    2. Clean each record and check its `created_at`. The import time is one `new Date().toISOString()`.
    3. Load the existing keys with `SELECT said, correct FROM corrections`.
    4. Drop duplicates.
    5. If anything is left, run one statement:
       `INSERT INTO corrections (said, correct, note, example, language, created_at) SELECT json_extract(value,'$.said'), json_extract(value,'$.correct'), json_extract(value,'$.note'), json_extract(value,'$.example'), json_extract(value,'$.language'), json_extract(value,'$.created_at') FROM json_each(?) ORDER BY key`.
       Bind `JSON.stringify(kept)`.
    6. Answer with `imported = kept.length` and `skipped = total - kept.length`.
  - **Route:** `path === "/notebook/corrections/import" && POST`, placed before the `/corrections/<id>` match.
  - Add the route to the header comment's route list.

- [ ] **Step 4: Run and see everything pass**

  Run: the same command as Step 2.
  Expected: all checks PASS. The last line reads `N/N checks passed`.

- [ ] **Step 5: Commit**

  ```bash
  git add admin/oauth-worker/notebook.js
  git commit -m "Notebook API: import many records at once"
  ```

### Task 2: Import view, file reader and preview

**Files:**
- Modify:
  - `cekydelearningnotebook/index.html`: panel head and the new import form;
  - `cekydelearningnotebook/app.js`: mode switch, `readSqlImport`, preview;
  - `style.css`: switch and import view, phone included.
- Test: `/tmp/claude-0/s/449377583185/scratchpad/app_e2e.js`.
  - Add `main` steps after "× closes the panel".
  - Add one `phone` step.

**Interfaces:**
- Consumes: the records the page has already loaded (`records`), for the "already there" count.
- Produces, for Task 3:
  - `readSqlImport(text) -> {records: [{said, correct, note, example, language, created_at}], error: string|null}`. All values are strings; a missing column or `NULL` becomes `''`.
  - `previewImport()`, which recomputes `importRecords` (the records not already there) and updates the button and the preview.
  - Element ids:
    - `nb-mode-one` and `nb-mode-import`: buttons with `aria-pressed`;
    - `nb-import`: the form, hidden until 导入;
    - `nb-import-pick`: the 选择文件 button;
    - `nb-import-file`: a hidden `<input type=file accept=".sql,text/plain">`;
    - `nb-import-text`: a textarea with `spellcheck=false`;
    - `nb-import-preview`: `aria-live=polite`;
    - `nb-import-go`: the submit button;
    - `nb-import-result`: `role=alert`.
  - The panel's `aria-label` becomes `添加记录`. The `新记录` title text becomes the switch.

**Reader rules (the part no signature decides):**
- **Comments and statements:**
  - Outside a quoted string, `--…` up to the end of the line and `/*…*/` are ignored.
  - `;` ends a statement, but only outside a quoted string.
  - Statements that are empty, or only comments, are ignored.
- **Statement shape:** each statement must be `INSERT INTO <corrections> (<cols>) VALUES <row>, <row>…`.
  - Keywords are case-insensitive, and any whitespace may sit between tokens.
  - The table name is `corrections`. It may be bare or quoted with `"…"`, `` `…` `` or `[…]`.
  - Column names may be quoted the same way and are case-insensitive. They must be among the 6 above, with no repeats, and must include `said` and `correct`.
- **Rows:** each row is `(<value>, …)` with exactly one value per column.
  - A value is `'…'`, where `''` stands for one `'`. Newlines are allowed inside it.
  - `NULL`, case-insensitive, is read as `''`.
- **Errors:** the reader stops at the first error. The message ends with `整份都不会导入。`:
  - not an INSERT into corrections: `读不了第 S 段：不是写入 corrections 的 INSERT。整份都不会导入。`
  - unknown column: `读不了第 S 段：有不认识的列 <name>。整份都不会导入。`
  - said or correct column missing: `读不了第 S 段：缺少 said 或 correct 列。整份都不会导入。`
  - a bad row (wrong count, unquoted number, junk): `读不了第 S 段第 R 行：值不对。整份都不会导入。`
  - a quote that never closes: `读不了：有引号没配对。整份都不会导入。`
- **Preview:**
  - Empty or whitespace-only text shows nothing, and the button reads `导入` and is disabled.
  - Statements but no rows show `没有读到记录。`.
  - More than 500 records: `一次最多导入 500 条，这份有 N 条。`, and the button is disabled.
  - Text over 1 MiB, in UTF-8 bytes: `太大了：一次最多 1 MB。`, and the button is disabled.
  - Otherwise: `读到 N 条（D1、D2）` plus `，K 条已经有了，会跳过` if K > 0, then `。`.
    - The dates are the distinct `formatDate` of each `created_at`, ascending. An empty one counts as today.
    - If every record is already there, it reads `读到 N 条（…），都已经有了。`.
    - K counts duplicates against the loaded records and within the file, by the Global Constraints key.
    - The button reads `导入 M 条` (M = N − K), disabled when M is 0.

- [ ] **Step 1: Write the failing steps in `app_e2e.js`, `main` mode**

  The steps use `importDir = path.join(__dirname, 'import')`. The real files live there.

  - **"＋ opens 新记录; 导入 switches to the import view and back":**
    - after ＋, `#nb-mode-one[aria-pressed=true]` is set, `#nb-form` is visible and `#nb-import` is hidden;
    - clicking 导入 flips both, and focus is in `#nb-import-text`;
    - clicking 新记录 brings the form back, with the text typed earlier in 我说的 still there.
  - **"pasting a real file previews it":** filling `#nb-import-text` with `english-chunks-2026-12-23.sql` gives:
    - the preview `读到 36 条（2026-12-23）。`;
    - the button `导入 36 条`, enabled.
  - **"comments, quotes, semicolons and newlines inside values":** fill this text:

    ```
    -- note; not a statement
    INSERT INTO corrections (correct, said, created_at) VALUES ('It''s fine; really', 'its fine', '2026-12-20T12:00:00.000Z');
    /* block; */ insert into "corrections" (said, correct, note, created_at) values ('x1', 'y1', NULL, '2026-12-21T12:00:00.000Z'), ('x2', 'y2', 'two
    lines -- kept', '2026-12-21T12:00:00.000Z');
    ```

    The preview is `读到 3 条（2026-12-20、2026-12-21）。`, and the button is `导入 3 条`.
  - **"DELETE / DROP / other table are refused":** each text below gives the message shown, and the button reads `导入` and is disabled:
    - `DELETE FROM corrections;` gives `读不了第 1 段：不是写入 corrections 的 INSERT。整份都不会导入。`;
    - a valid INSERT, then `DROP TABLE corrections;`, gives the same message with `第 2 段`;
    - `INSERT INTO other (said, correct) VALUES ('a','b');` gives `第 1 段`.
  - **"bad columns, rows and quotes are named":**
    - `(said, correct, id) … ('a','b','1')` gives `…有不认识的列 id。…`;
    - `(said) VALUES ('a')` gives `…缺少 said 或 correct 列。…`;
    - `(said, correct) VALUES ('a')` gives `读不了第 1 段第 1 行：值不对。整份都不会导入。`;
    - `(said, correct) VALUES ('a', 1)` gives the same row message;
    - `(said, correct) VALUES ('a, 'b');` gives `读不了：有引号没配对。整份都不会导入。`.
  - **"already-saved records are counted and the button counts only new ones":** an INSERT with one row equal to a record saved earlier in this run, plus one new row, gives:
    - the preview `读到 2 条（<today>），1 条已经有了，会跳过。`;
    - the button `导入 1 条`.
  - **"too many records":** 501 generated rows give `一次最多导入 500 条，这份有 501 条。`, and the button is disabled.
  - **"empty text clears the preview":** filling `''` gives an empty preview and the disabled `导入`.
  - **"选择文件 loads a file into the box":**
    - `page.waitForEvent('filechooser')`, then click `#nb-import-pick`, then `chooser.setFiles(<english-bathroom-2026-12-21.sql>)`;
    - afterwards, `#nb-import-text` holds the file's text and the preview is `读到 39 条（2026-12-21）。`;
    - choosing the same file again still works, because the input's value is reset.

  **`phone` mode:** add the step **"phone: import view fits the panel"**. With 导入 open, `#nb-import-text`'s box sits within the viewport width, and the page doesn't scroll sideways.

- [ ] **Step 2: Run and see the new steps fail**

  Run: `cd /home/user/ce-ky.github.io && python3 /tmp/claude-0/s/449377583185/scratchpad/check_app.py .`
  Expected: the new steps FAIL (no `#nb-mode-import`). The 54 earlier steps PASS.

- [ ] **Step 3: Implement**
  - **HTML:** the switch and the form as listed in Interfaces. The form gets the `nb-form` class, so its labels and buttons look like the single form. A `nb-hint` line next to 选择文件 reads `或把 SQL 粘贴到下面`.
  - **JS:**
    - `setMode('one'|'import')` toggles `aria-pressed` and `hidden`, and focuses `#nb-said` or `#nb-import-text`.
    - ＋ opens the panel in the current mode. When the panel is already open, ＋ focuses that mode's field.
    - `readSqlImport` follows the rules above.
    - The textarea's `input` event calls `previewImport()`.
    - The file input's `change` event reads `file.text()`. A file over 1 MiB shows `太大了：一次最多 1 MB。` and isn't loaded. The text goes into the box, `previewImport()` runs, and the input's value is reset to `''`.
    - Esc and × keep working in both modes.
  - **CSS:** the switch reuses the look of the `.nb-filter` buttons. The import textarea is monospace, and `font-size` ≥ 16px on phones so iOS doesn't zoom.

- [ ] **Step 4: Run and see everything pass**

  Run: the same command as Step 2.
  Expected: all steps PASS, with no `PAGEERROR` lines.

- [ ] **Step 5: Commit**

  ```bash
  git add cekydelearningnotebook/index.html cekydelearningnotebook/app.js style.css
  git commit -m "Notebook page: read an SQL file in the ＋ panel and preview it"
  ```

### Task 3: Import action, results and docs

**Files:**
- Modify:
  - `cekydelearningnotebook/app.js`: the submit handler;
  - `CONTENT.md`: "Using it".
- Test: `/tmp/claude-0/s/449377583185/scratchpad/app_e2e.js`. Add `main` steps after Task 2's.

**Interfaces:**
- Consumes:
  - from Task 1: `POST /notebook/corrections/import` and its answers;
  - from Task 2: `readSqlImport`, `previewImport`, `importRecords` and the element ids;
  - existing: `call(method, path, body)`, `refresh()`, `MESSAGES.not_configured`, `MESSAGES.offline`.
- Produces: `runImport()`. Submitting the form and pressing Ctrl/⌘+Enter in it both call it.

**Result copy (exact):**
- **200:** `导入 N 条，跳过 K 条重复。`, or `导入 N 条。` when K is 0. N and K come from the answer.
  - The textarea and the preview empty, and the list reloads with `refresh()`.
  - The card stays on the record it was showing.
- **400:** `导入失败：第 i+1 条有问题（<label>）。没有写入任何记录。`
  - `<label>` comes from `said` 我说的, `correct` 正确说法, `note` 要点, `example` 例句, `language` 语言, `created_at` 日期.
  - When the answer has no `index`: `导入失败：内容有问题。没有写入任何记录。`
- **413:** `太大了：一次最多 500 条、1 MB。没有写入任何记录。`
- **503:** `MESSAGES.not_configured`.
- **401** (`call` has already signed out): `还没导入：重新输入密码后再点一次导入（内容还在）。`
- **Other status:** `没导入上，稍后再点一次导入（内容还在）。`
- **Network failure:** `'没导入上：' + MESSAGES.offline + '内容还在，可以再点一次导入。'`
- **In flight:** the button is disabled and `#nb-import-result` reads `导入中…`.
- **Text kept:** on any result other than 200, the text and the preview stay as they were.

- [ ] **Step 1: Write the failing steps**
  - **"导入 writes the records and empties the box":** import the comments-and-quotes text from Task 2. Then:
    - the result reads `导入 3 条。`, and the textarea and the preview are empty;
    - `全部记录（n+3）` shows;
    - the table, read by `textContent`, has `It's fine; really` and the note `two\nlines -- kept`;
    - the card's front is the same as before the import.
  - **"already-saved rows are skipped and reported":** the Task 2 "already-saved" text gives `导入 1 条。`.
    - Then paste the comments-and-quotes text again: the preview reads `…都已经有了。`, and the button is disabled.
    - Then send records the page thinks are new, but the Worker finds already saved. Do this with `page.route` on `/notebook/corrections/import`, answering `200 {"imported":2,"skipped":1}`. The result reads `导入 2 条，跳过 1 条重复。`.
  - **"a real file imports in file order":** importing `english-chunks-2026-12-23.sql` gives `导入 36 条。`.
    - In the table, the rows dated 2026-12-23 run from `this idea was not raised by me` down to `take more place`, the order of the file's ids 1 to 36.
  - **"server errors are explained and keep the text":** routed answers, one per case. In each case the text stays:
    - `400 {"error":"invalid","index":2,"field":"note"}` gives `导入失败：第 3 条有问题（要点）。没有写入任何记录。`;
    - `413 {"error":"too_large"}` gives `太大了：一次最多 500 条、1 MB。没有写入任何记录。`;
    - `500` gives `没导入上，稍后再点一次导入（内容还在）。`.
  - **"network failure / 401 keep the text":**
    - `route.abort()` gives the network message, with the text kept. Unrouting and pressing again then works.
    - A routed `401` shows the password form. Signing in again and opening ＋ finds the import view with the text still in it, and `#nb-import-result` reads `还没导入：重新输入密码后再点一次导入（内容还在）。`.
  - **"Ctrl+Enter imports":** a one-row text plus `Control+Enter` in the textarea gives `导入 1 条。`.

- [ ] **Step 2: Run and see the new steps fail**

  Run: `cd /home/user/ce-ky.github.io && python3 /tmp/claude-0/s/449377583185/scratchpad/check_app.py .`
  Expected: the new steps FAIL. Task 2's steps and the earlier ones PASS.

- [ ] **Step 3: Implement `runImport()`**
  - It does nothing while the button is disabled.
  - It POSTs `{records: importRecords}` and handles the answers as listed above.
  - **`CONTENT.md`:** under "Using it", add two lines:
    - 导入 in the ＋ panel takes Claude's `.sql` files: choose the file or paste it, check the preview, press 导入;
    - duplicates are skipped, so a file imported twice adds nothing.

- [ ] **Step 4: Run both harnesses and see everything pass**

  Run:
  - `python3 /tmp/claude-0/s/449377583185/scratchpad/check_app.py .`
  - `python3 /tmp/claude-0/s/449377583185/scratchpad/check_api.py .`

  Expected: both say `N/N checks passed`, with no `PAGEERROR`.

- [ ] **Step 5: Commit**

  ```bash
  git add cekydelearningnotebook/app.js CONTENT.md
  git commit -m "Notebook page: import the file and report what was added"
  ```
