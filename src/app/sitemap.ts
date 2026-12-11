import type { MetadataRoute } from "next";
import { prisma } from "@/lib/prisma";
import { resolveDownloadSectionSlug } from "@/lib/download-sections";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

// Every static (non-content-driven) public route, as a locale-neutral path.
const STATIC_PATHS = [
  "",
  "/about-us",
  "/about-us/achievements",
  "/about-us/licenses",
  "/about-us/team",
  "/about-us/faq",
  "/courses",
  "/products",
  "/classes",
  "/gallery",
  "/videos",
  "/downloads",
  "/downloads/software",
  "/downloads/datasheets",
  "/downloads/posters",
  "/blog",
  "/press",
  "/sponsors",
  "/schools",
  "/careers",
  "/contact-us",
  "/feedback",
  "/enroll",
  "/privacy",
  "/terms",
];

function buildEntry(path: string, lastModified?: Date): MetadataRoute.Sitemap[number] {
  const normalized = path === "" ? "/" : path;
  return {
    url: `${SITE_URL}${normalized}`,
    // No lastmod for static pages: a fabricated "today" on every request tells
    // Google nothing changed *and* wastes crawl budget. Only content-backed
    // URLs carry a real timestamp (their Prisma updatedAt).
    ...(lastModified ? { lastModified } : {}),
    alternates: {
      languages: {
        fa: `${SITE_URL}${normalized}`,
        en: `${SITE_URL}/en${path}`,
        "x-default": `${SITE_URL}${normalized}`,
      },
    },
  };
}

// Covers both locales per docs/07-seo-guidelines.md ("Auto-generated
// sitemap.xml... covering both locales"). Since URL segments are identical
// between fa/en (only the /en prefix differs, see lib/i18n/routing.ts), each
// entry's own `alternates.languages` communicates the fa/en pair to crawlers
// rather than listing every URL twice as separate top-level entries.
// Generated per request: the queries below need a live database, and the
// image is built in CI where there is none (see the note in
// src/app/[locale]/layout.tsx). It also keeps the sitemap current as content
// is published, rather than frozen at whatever existed on deploy day.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [courses, articles, softwareProducts, datasheetParts, downloadSections, products] =
    await Promise.all([
      prisma.course.findMany({
        where: { active: true },
        select: { slug: true, updatedAt: true },
      }),
      prisma.article.findMany({
        where: { publishedAt: { lte: new Date() } },
        select: { slug: true, updatedAt: true },
      }),
      prisma.softwareProduct.findMany({
        where: { active: true },
        select: { slug: true, updatedAt: true },
      }),
      prisma.datasheetPart.findMany({
        where: { active: true },
        select: {
          slug: true,
          updatedAt: true,
          parent: { select: { slug: true } },
        },
      }),
      prisma.downloadSection.findMany({
        where: { active: true },
        select: { slug: true, sectionType: true, updatedAt: true },
      }),
      prisma.product.findMany({
        where: { active: true },
        select: { slug: true, updatedAt: true },
      }),
    ]);

  const activeDownloadPaths = downloadSections.map(
    (section) => `/downloads/${resolveDownloadSectionSlug(section)}`,
  );

  // Built-in download sections also appear in STATIC_PATHS; emitting the same
  // <loc> twice is a validation warning in Search Console, so dedupe by path.
  const seen = new Set<string>();
  const add = (entry: MetadataRoute.Sitemap[number]) => {
    const path = new URL(entry.url).pathname;
    if (seen.has(path)) return;
    seen.add(path);
    entries.push(entry);
  };
  const entries: MetadataRoute.Sitemap = [];

  STATIC_PATHS.forEach((path) => add(buildEntry(path)));
  activeDownloadPaths.forEach((path) => add(buildEntry(path)));
  courses.forEach((course) => add(buildEntry(`/courses/${course.slug}`, course.updatedAt)));
  products.forEach((product) => add(buildEntry(`/products/${product.slug}`, product.updatedAt)));
  articles.forEach((article) => add(buildEntry(`/blog/${article.slug}`, article.updatedAt)));
  softwareProducts.forEach((product) =>
    add(buildEntry(`/downloads/software/${product.slug}`, product.updatedAt)),
  );
  datasheetParts.forEach((part) =>
    add(
      buildEntry(
        part.parent
          ? `/downloads/datasheets/${part.parent.slug}/${part.slug}`
          : `/downloads/datasheets/${part.slug}`,
        part.updatedAt,
      ),
    ),
  );

  return entries;
}
