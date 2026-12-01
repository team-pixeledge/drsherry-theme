# Dr Sherry — Shopify theme

A private Online Store 2.0 theme for [drsherry.com](https://www.drsherry.com), replacing Tinker.
Built by ThePixelEdge on the PixelEdge theme base (sections + JSON templates, no JS libraries).

## Connect it to the store

Shopify admin → Online Store → Themes → Add theme → **Connect from GitHub** → pick
`team-pixeledge/drsherry-theme`, branch `main`. Edits saved in the theme editor are committed back to
the branch, so pull before pushing.

Or with the CLI: `shopify theme push --unpublished --store <store>.myshopify.com`.

## What's in it

- Homepage: Doctor intro (portrait, credentials, up to four buttons), promise icons, wellness products,
  video grid, celebrity voices, feature cards (Ask Dr. Sherry app, Pair-A-Docs, QuickMD), Oneself,
  customer stories, press logos, about, newsletter. Images point at files already in the store's
  Files library (`shopify://shop_images/...`).
- Everything Tinker lists: cart drawer with notes, quick add / quick view, sticky add to cart,
  pre-order, pickup availability, badges, stock counter, recommendations, recently viewed, mega menu
  with promo cards, enhanced search, filtering and sorting, infinite scroll (load more), swatches and
  swatch filters, combined listings, image zoom and galleries, product videos, lookbook, slideshow,
  press, FAQ, blogs, contact form, EN / FR / IT / DE / ES translations — plus bento collection cards
  and a video grid.
- Extras that suit this store: age verifier (off by default), accessibility preferences panel, medical
  disclaimer in the footer, discreet-packaging and doctor-designed trust icons, LinkedIn social link.

## Checks

`shopify theme check` must stay at zero errors before every commit.
