# Updating content

The site has four content sections — **Games** (projects), **Drawings**,
**Other Stuffs**, and **Log** — each backed by a folder of Markdown files:
`_projects/`, `_drawings/`, `_other/`, `_log/`. Jekyll turns every file in
those folders into one card/list entry on the matching page, plus its own
detail page if you don't give it a link elsewhere. Adding, editing, or
removing a file is the whole update — no HTML/CSS to touch.

**Drawings work differently from the other three.** They show as a
waterfall (masonry) gallery on `/drawings/menu.html` — columns of equal
width, each image's height following its own aspect ratio, 1/2/3 columns
depending on window width. There's no per-drawing detail page: clicking a
thumbnail pops up that same image full-size instead. So a drawing entry
only needs `cover` (`title` is optional, just a caption) — skip
`link`/`link_label`/`external`/`body`, they're not used. Upload the actual
image (not a pre-shrunk thumbnail) as `cover`, since it's shown both as the
gallery thumbnail and the full-size popup image — and upload it at a
resolution at least as large as you'd ever want it displayed, since the
waterfall stretches an undersized image up to fill its column, which
looks soft/blurry the same way any upscaled image would.

## Option A — the `/admin` upload page

Go to `https://ce-ky.github.io/admin/`, log in with GitHub, pick a
collection, fill in the fields, drag in a cover image if you have one, hit
**Publish**. That's it — it commits straight to this repo.

(One-time setup required before this works — see
`admin/oauth-worker/README.md`.)

## Option B — edit files directly on GitHub

No setup needed, works from a phone. Open the relevant folder on
github.com (e.g. `_projects/`) → **Add file** → **Create new file** →
name it something like `my-new-thing.md` → paste in:

```markdown
---
title: "My New Thing"
link: https://example.com          # optional — omit for an auto-generated detail page instead
link_label: "itch.io"              # optional, defaults to "Details"
external: true                     # optional, opens link in a new tab
date: 2026-08-26                   # optional
cover: /files/uploads/my-cover.png # optional, upload the image into files/uploads/ first
---
Anything written here becomes the body of this entry's own detail page
(only used when `link` above is left out).
```

For a drawing, put the file in `_drawings/` instead and only use `cover`
(`title` is optional — see below) — `link`/`link_label`/`external`/`date`/
body text are ignored there.

Commit. GitHub Pages rebuilds the site automatically within a minute or two.

## Field reference

Games, Other Stuffs, and Log:

| Field | Required | What it does |
|---|---|---|
| `title` | yes | The name shown on the card/list entry, and as the page heading if it gets its own detail page. |
| `link` | no | Where the card's button goes. Leave it out and it points at an auto-generated page showing `title` + the Markdown body instead. |
| `link_label` | no | Button text. Defaults to "Details". |
| `external` | no | `true` opens `link` in a new tab (use for itch.io etc.). |
| `date` | no | Not shown anywhere yet, but useful for your own sorting later. |
| `cover` | no | Path to an image, shown at the top of the entry's own detail page. |

Drawings:

| Field | Required | What it does |
|---|---|---|
| `title` | no | Used as the image's alt text and as the caption under the popup when a thumbnail is clicked. Leave it out and the image just has no caption. |
| `cover` | yes | Path to the image. Shown as the waterfall thumbnail and, at full size, in the click-to-enlarge popup — upload the real image, not a shrunk-down version, and at least as large as you'd want it shown (undersized images get stretched to fill their column and look blurry). |

Files inside each folder list in filename order, so prefix filenames with a
number (`01-`, `02-`, ...) if you care about the order they appear in.

## Learning notebook (unlisted)

`https://ce-ky.github.io/cekydelearningnotebook/` is a hidden page for
recording the sentences and phrases you got corrected on in conversation
practice. Nothing on the site links to it and it tells search engines not
to index it, so you only get there by typing the URL.

The page in this repo is only a shell. The records and the password live
on Cloudflare, behind the same Worker that `/admin` logs in through
(`admin/oauth-worker/notebook.js`), in a D1 database called
`ce-ky-notebook`. Nothing you record ends up in this public repo.

### Using it

- Enter the password once per device; the device stays signed in for
  180 days, or until you click **锁上** (top right) on it.
- The page centres on a flashcard, newest record first. The front shows
  **我说的**; try to recall the better version, then click anywhere on the
  card (or press Space) to turn it over: **正确说法**, with **要点** and
  **例句** under it. Click again to turn it back. The arrows on the card's
  left and right edges (or ← →) go to the previous / next card, front up;
  they wrap around at the ends. On a phone you can also swipe the card
  left or right. The buttons above the card filter by language; **打乱**
  (at the right) puts the cards in a random order, and pressing it again
  goes back to newest first.
- **全部记录** under the card opens the table of every record (日期 /
  语言 / 我说的 / 正确说法 / 要点 / 例句), newest first. **删除** at the end
  of a row asks before it deletes. On a phone the table scrolls sideways.
  In the table **正确说法** and **例句** are blurred: hover over one to see
  it; click it (tap on a phone) to keep it shown, and again to blur it.
- **＋** (next to the title) opens the entry panel on the right (full
  screen on a phone). Fill in **我说的** (what you said) and **正确说法**
  (the corrected version); **要点** (why, or how the phrase is used) is
  optional, and under **更多** you can add an example sentence and the
  language. **保存**, or Ctrl / ⌘ + Enter. The panel stays open for the
  next one and keeps the language; **×** or Esc closes it without losing
  what you typed.
- If saving fails (offline, Cloudflare down) the page says so and keeps
  what you typed, so you can just press 保存 again.
- **导入**, at the top of the ＋ panel, takes the `.sql` files Claude makes
  (`INSERT INTO corrections ... VALUES ...;`), so there's no need to open the
  Cloudflare D1 console. Choose the file (选择文件) or paste its text, check
  the line under the box (how many records, their dates, how many are
  already there), then press **导入**. Records keep the file's dates.
  Records whose 我说的 and 正确说法 are already saved are skipped, so a file
  imported twice adds nothing. A file with anything other than those
  INSERTs is refused whole, and nothing is written if any record is wrong.

### Setting it up / changing the password

One-time setup is in `admin/oauth-worker/README.md`, section 5: the D1
database ID goes in `wrangler.toml`, the password goes in the GitHub
secret `NOTEBOOK_PASSWORD`, then run the **Set Cloudflare Worker secrets**
workflow (Actions tab). `https://ce-ky-github-io.xt2236.workers.dev/status`
shows `has_notebook_db` and `has_notebook_password` as `true` when both
are in place. Until then the page says **Cloudflare 上还没设置好**.

To change the password, update the `NOTEBOOK_PASSWORD` secret and run the
workflow again. Every device that was signed in is asked for the new
password; the records stay as they are.

- The password is checked on Cloudflare, never in the page or the repo.
  After 10 wrong tries in 15 minutes, logins from that network are
  refused for a while; devices already signed in keep working.
- Use a password you don't use anywhere else.
