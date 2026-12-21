# Local in-place editor

Standalone authoring tool for `websites/` pages. It modernises the old Aloha Editor demo and Christopher Greene's Firefox link-selection fix (`c53e7760`) with vanilla HTML, CSS and JS.

Visitor pages stay at **0 KB of editor JavaScript**. Do not add `editor.js` or `editor.css` to the live templates. Open this tool on a local copy, or on a Cloudflare Pages preview of a branch.

## Try it

From the repository root:

```bash
python3 -m http.server 8765
```

Then open [http://127.0.0.1:8765/websites/tools/editor/](http://127.0.0.1:8765/websites/tools/editor/).

The demo page uses the same theme tokens as the bike-shop template (`--brand`, `--on-brand`, `--accent`, `--on-accent`, `--text`, `--bg`, `--surface`, `--font`, `--heading-font`) and marks regions with `[data-edit]`.

## Marking a page

```html
<h1 data-edit="hero.heading" data-edit-type="text" data-edit-required>…</h1>
<div data-edit="about.body" data-edit-type="rich">…</div>
<a href="mailto:hello@example.com" data-edit="contact.email" data-edit-type="link">hello@example.com</a>
<time datetime="2027-02-20" data-edit="events.items.0.date" data-edit-type="date">2027-02-20</time>
```

| `data-edit-type` | Editing |
|---|---|
| `text` (default) | `contenteditable="plaintext-only"`. If a browser treats that as `true`, paste is forced to plain text. |
| `rich` | Structured HTML. Paste is parsed with `DOMParser` and kept to `strong`, `em`, `a[href]`, `ul`, `ol`, `li`, `br`, `p`. |
| `link` | Click the link to open the toolbar. Href, visible text, and `target="_blank"` can be edited. |
| `date` | Plain text in `YYYY-MM-DD`. A `<time>` host also updates `datetime`. |

Paths use dots. A numeric segment becomes an array index, so `services.items.0.title` exports as nested JSON.

Optional attributes: `data-edit-required`, `data-placeholder`.

## What the editor does

- Empty fields keep `min-height: 1em` and a `:empty::before` placeholder so they stay clickable.
- Each field has its own undo stack (`Ctrl/Cmd+Z`, `Shift+Ctrl/Cmd+Z`, or the export bar).
- **Metaview** is a CSS class toggle. It outlines `[data-edit]` regions, prints the key labels, and shows semantic tags inside rich fields.
- The floating link toolbar is `position: fixed`, clamped with `Math.min` / `Math.max`, and uses `role="toolbar"` with arrow-key movement.
- Opening the link editor saves the selection, then **selects the clicked link's contents** (Christopher's Firefox fix) so href, text and new-tab can be changed reliably. The selection is restored when Apply runs.
- Allowed URL schemes: `https:`, `mailto:`, `tel:`. Relative paths such as `contact/` or `#contact` are allowed because the templates use them. `http:`, `javascript:` and protocol-relative URLs are rejected.
- The export bar serialises every `[data-edit]` path, checks required fields, URL schemes and dates, then offers **Copy JSON** and **Download site.json**.

`Ctrl/Cmd+K` opens the link editor on a rich or link field. `Ctrl/Cmd+B` and `Ctrl/Cmd+I` toggle bold and italic in rich fields.

## Files

| File | Role |
|---|---|
| `editor.js` | Activation, paste sanitiser, toolbars, undo, export |
| `editor.css` | Field affordances, metaview, toolbars, export bar |
| `index.html` | Local demo page |
| `README.md` | This note |

No CDNs, no packages, no build step.

Agent: Grok-4.7  
Provider: Grok  
Model: grok-4.7
