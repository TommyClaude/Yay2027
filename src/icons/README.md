# Icons

One file per icon. A page or partial places one with

```html
<icon name="download" size="18">
<icon name="check" size="18" color="#00a32a">
```

and `build.mjs` writes it out as an inline `<svg>`, so every drawing has one
source and the pages stay plain HTML. The attributes are described under
"Icons" in `build.mjs`.

## The style

The set is soft on purpose: lines end in round caps, corners are eased, and
nothing is a solid block except where a solid shape is the point (rating
stars, the "verified" seal).

- **Line icons** are drawn on a 24-unit grid with `fill="none"` and
  `stroke="currentColor"`. The build sets the stroke width so the line is
  about 1.1 to 1.5px thick on screen at any size; the `stroke-width` in the
  file is only there so the file looks right when opened on its own.
- **Solid shapes** use `fill="currentColor"`. A file whose stroke is part of
  the shape (`star`, `check-bold`) carries `data-weight="scale"` and is scaled
  exactly as drawn.
- **The `viewBox` frames the drawing.** Several icons replace a drawing from
  the design that filled less of its box, so their `viewBox` is wider than
  the 24-unit grid: the icon then sits in its box at the size and position
  the design gave it, and no page has to compensate.

To add an icon: draw it in the same manner on the 24-unit grid, save it here,
and use its file name as `name`. To restyle one everywhere, edit its file.

## Where the drawings come from

| Icons | Source |
|---|---|
| `bell` `cart` `dashboard` `download` `file` `globe` `help` `key` `link` `lock` `log-out` `receipt` `redo` `settings` `tag` `undo` `user` | [Lucide](https://lucide.dev), unchanged apart from the frame. ISC licence, see `LICENSE-lucide.txt` |
| `cat-emails` `cat-sales` `cat-page` `cat-payments` | Drawn for this site: the shop's four categories, solid shapes in two strengths of one colour |
| `badge-check` | Lucide's badge outline, filled, with the tick cut out of it |
| `bag` `check` `check-bold` `chevron-down` `chevron-left` `chevron-right` `clock` `close` `eye` `flame` `image` `layers` `plus` `search` `star` `star-outline` `truck` | Drawn for this site on the geometry of the design's own icons, with round caps and joins |

The four social marks in the footer are the companies' own logos and are kept
inline in `src/partials/footer.html`.
