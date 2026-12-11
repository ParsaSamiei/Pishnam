# Pishnam — SEO Guidelines

## Scope

Bilingual SEO (Persian primary, English secondary) — no local-SEO/Google Business work planned
right now, and no prior WordPress rankings need to be explicitly preserved. There is no legacy
WordPress URL list in this repo (the only hard-coded redirects are `/about` and `/contact`), so
none are mapped. If an old sitemap or a list of backlinked URLs turns up later, add them as 301s
in `next.config.ts`; do not invent mappings.

## URL structure

- `pishnam.com/` → Persian (default, no `/fa` prefix — since Persian is primary)
- `pishnam.com/en/...` → English
- Locale-neutral, human-readable slugs for content: `/courses/rescue-line`, `/blog/what-is-mechatronics`
- Keep slugs stable once published — changing them loses any accumulated ranking, and when they
  must change the old path gets a 301 (see below).

## URL hygiene (301 / 410)

`UrlRecord` is the single source of truth. One row per **locale-neutral** path, so `/courses/x`
and `/en/courses/x` move together. See `src/lib/url-records.ts` and `src/lib/seo-actions.ts`.

- **Slug change → 301.** Every admin update records `old path → new path`, and the `[slug]` page
  calls `permanentRedirect()` when the current entity is gone. Both locales are revalidated, the
  old one included.
- **Delete / unpublish → 410.** Deletes leave a `GONE` tombstone instead of a bare 404; unpublishing
  (`active: false`, a future `publishedAt`, `isVisible` where applicable) does the same, and
  re-publishing clears it. `notFound()` cannot set 410, so `src/proxy.ts` answers with a real
  `410 Gone` before next-intl rewrites the request.
- **Chain collapse / loop prevention.** A target is resolved through existing redirects before it
  is stored, so `A → B → C` is written as `A → C`; inbound aliases are retargeted too. A cycle or
  self-target drops the record rather than creating a loop.
- **Slug reuse is context-aware.** A `GONE` path may always be reused (the tombstone is dropped).
  A `REDIRECT` path may only be reclaimed by the entity that owns it (taking back its own old
  slug); otherwise the admin form rejects the slug.
- **Datasheet nesting.** Renaming a family slug changes every descendant URL. All child paths are
  recorded as redirects in the same write; deleting or deactivating a family tombstones them all.
- Applies to articles, courses, products, software products, datasheet parts, custom download
  sections and team tags — every model with a public path segment. Query-filter slugs (gallery /
  achievement / product tags, competitions, leagues, poster categories) have no indexable path,
  so they need neither redirects nor tombstones.

## Canonical host

Canonical origin is `https://pishnam.com` (non-www), matching `NEXT_PUBLIC_SITE_URL` in
`.github/workflows/deploy.yml`. `infra/nginx-host.conf` 301s http→https, `www`→non-www and the bare
server IP→the canonical host. It is hand-managed on the server (CI syncs only `docker-compose.yml`
and `infra/nginx.conf`), so install it there with `nginx -t && systemctl reload nginx`.
`NEXT_PUBLIC_*` is frozen at build time — changing the origin requires a rebuild and redeploy, not
just an `.env` edit.

## Metadata (per page)

Use Next.js Metadata API (`generateMetadata`) for every route:

- `title` — page-specific, template: `%s | پیشنام` (fa) / `%s | Pishnam` (en)
- `description` — unique per page, 120–160 chars, written for the target audience of that page
  (e.g. course pages describe what students build, not generic boilerplate)
- `alternates.canonical` — every page claims **itself** via `rel="canonical"`. `buildAlternates(path,
locale)` sets this alongside the alternates; relative URLs resolve against `metadataBase` so a
  SITE_URL change needs no per-page edit.
- `alternates.languages` — `hreflang` tags linking each page to its `fa`/`en` counterpart, plus
  `x-default` pointing to the Persian version
- Open Graph + Twitter card tags — especially important for achievement/competition posts and
  blog articles, which are likely to be shared on social (mirrors current Instagram/Threads/
  Telegram presence)

## Structured data (JSON-LD)

- `Organization` schema on homepage (name, logo, sameAs → social profiles, contact).
- `Course` schema on course detail pages (name, description, provider).
- `Article`/`BlogPosting` schema on blog posts (headline, datePublished, image, author).
- `FAQPage` schema on the FAQ page if using accordion-style Q&A.
- `Event`-style info is not needed unless competitions get individual event pages later.

## Sitemap & robots

- Auto-generated `sitemap.xml` (Next.js `app/sitemap.ts`) covering both locales, regenerated per
  request so published content appears without a redeploy.
- `<lastmod>` comes from the content row's real `updatedAt`. Static pages omit it entirely —
  stamping every URL with `new Date()` on each request claims the whole site changed today and
  wastes crawl budget. Articles use their `updatedAt` (backfilled from `publishedAt`), **not**
  `publishedAt`, so an edit is reflected without moving the publication date.
- `robots.txt` allowing full crawl of public routes, disallowing `/admin/**` and any API routes.
- Submit sitemap via Google Search Console (per your answer, SEO work itself will be done through
  Google's own tools — this just ensures the technical foundation is correct for that to work).

## Content guidelines for SEO

- Course and blog content should target real search intent in Persian (e.g. "آموزش رباتیک برای
  کودکان", "کلاس رباتیک تهران") — align page titles/H1s with how parents/students actually search,
  not just internal terminology.
- English pages are not literal translations for SEO's sake — write them for an English-searching
  audience (international competitions, sponsors, diaspora parents), which may mean different
  emphasis than the Persian version even when covering the same page.
- One `<h1>` per page, logical heading hierarchy, descriptive image `alt` text (especially
  important for achievement photos — "Pishnam team RoboCup Bangkok 2022 Rescue Line 1st place" ,
  not "IMG_2312").

## Verification checklist

Things confirmed against the live site on 2026-12-11 (re-run after each deploy):

- `curl -I https://pishnam.com/a-missing-url` returns a real **404**, not a 200 Soft-404.
- Locale auto-detection is **off** (`localeDetection: false` in `lib/i18n/routing.ts`), so Googlebot
  reaches both `/` and `/en` without an Accept-Language bounce. Keep it that way.
- Before this work, no page emitted `rel="canonical"` and the bare IP served the whole site with
  hreflang/canonicals pointing at the IP. Both are fixed; check the HTML, not just the config.
- **Search Console is external:** confirm the sitemap is submitted under `https://pishnam.com`
  (not the IP or `www`) and watch the Coverage/Indexing report for the new 301/410 URLs.

## Performance as SEO

Core Web Vitals count toward ranking — this reinforces the performance targets already set in
`05-frontend-architecture.md` (Lighthouse ≥ 90 mobile, lazy-loaded video embeds, optimized images).
