# Dr Sherry theme — notes for Claude Code

Private Shopify theme for drsherry.com (one store, not the Theme Store). Copied on 2026-12-01 from
the PixelEdge "Lapel" theme (`team-pixeledge/ShopifyTheme`, branch `Lapel-main`) and restyled; the
rules in Lapel's CLAUDE.md still apply here:

- Page speed and accessibility come first (WCAG 2.2 AA, Lighthouse mobile ≥ 75).
- Section CSS in its own `assets/section-*.css`, loaded with
  `{% render 'section-stylesheet', file: …, index: section.index, location: section.location %}`.
  No `{% stylesheet %}`, no CSS/JS libraries, logical properties, reduced-motion respected.
- Images through `image_url` + `image_tag` with widths/sizes; first big image eager + high priority.
- Storefront strings through `t` (all five locales); schema labels in new sections are plain English
  (private theme).
- Run `shopify theme check` before committing.

Dr Sherry additions: `sections/doctor-hero.liquid`, `sections/feature-cards.liquid`,
`sections/video-grid.liquid`, bento layout in `collection-list`, icons `stethoscope` / `shield` /
`package`, LinkedIn social setting. Brand: navy `#0C3A6B`, blush, cream; Playfair Display headings,
DM Sans body. Color schemes were contrast-checked (all text pairs ≥ 4.5:1).

The JS global is `window.ThemeConfig`; localStorage keys use the `drs:` prefix.
Celebrity quotes on the homepage are excerpts of the ones on the live site — don't invent new ones.

## Client rules (2026-12-01)

- One brand only: drsherry.com's palette and fonts (navy #0C3A6B, blush, cream,
  ivory; DM Sans 800, Instrument Sans, Nothing You Could Do). No multi-color
  schemes.
- Links to other websites always open in a new tab (layout/theme.liquid sets it
  for every external link, including links inside blog posts and descriptions);
  don't add same-tab external links.
- Speed: non-essential scripts load on first interaction via
  `{% render 'delayed-script', file: 'x.js' %}`; sections after the third use
  content-visibility (full-page screenshot tools may show them blank).
- The store keeps its own copy of settings / group JSON: a new setting key is
  blank there, so code must treat blank as the intended default.
