# Crawler files

What Googlebot and Bingbot read: the sitemap index and shards, robots.txt, llms.txt, each page's canonical, 13 hreflang alternates plus x-default, and JSON-LD. Search traffic is the business, so a break here costs more than most UI bugs.

## Sub-features

- `crawl-sitemap` `/sitemap.xml` indexes the shards; every `<url>` carries all-locale `xhtml:link` alternates and a `lastmod`.
- `crawl-robots` `/robots.txt` points at the sitemap and blocks only the intended paths and bots.
- `crawl-meta` canonical, hreflang and a localized title and description on detail pages.
- `crawl-jsonld` JSON-LD graph is `[WebPage, BreadcrumbList, <entity>]` with the right `inLanguage`.
- `crawl-404` unknown augment, item and champion slugs are hard 404s.

## How to get to it (user POV)

- A crawler fetches `/robots.txt`, then `/sitemap.xml`, then pages.

## Driving it with drive.mjs

Preconditions: baseline (a production build for lastmod and static params).

- **Routes and 404s.** `python3 scripts/verify_live_entity_routes.py --base-url $BASE`. Exit 0.
- **JSON-LD.** Production only: `python3 scripts/verify_live_jsonld.py --base-url https://wasfun.lol`. Against a local server it fails every page by design, because the breadcrumb home is always `https://wasfun.lol`.
- **Meta.** `drive.mjs $BASE /ja/augments/weapon-of-destiny $E`: `canonical` ends in `/ja/augments/weapon-of-destiny`, `lang` `ja`.
- **Robots and sitemap.** `curl -s $BASE/robots.txt` names `/sitemap.xml`; `curl -s $BASE/sitemap.xml` lists shards that answer 200.
- **Rendered text lint.** After a build, `python3 scripts/lint_rendered_html.py --root .next/server/app`. Exit 0.

## Gotchas

- Canonical and sitemap URLs always say `https://wasfun.lol`, even on a local server.
- Production sits behind Cloudflare; a cache or bot rule there (the 2026-11-15 to 11-19 Googlebot 403s) never shows locally. For that, run the same scripts with `--base-url https://wasfun.lol`.
- `lastmod` follows the statistics clock and must not move on a daily refresh with no game patch.
