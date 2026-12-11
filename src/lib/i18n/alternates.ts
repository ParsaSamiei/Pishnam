import type { Metadata } from "next";

/**
 * Builds correct per-page hreflang alternates AND the self-referencing
 * canonical, per docs/07-seo-guidelines.md ("alternates.languages" and
 * "every page claims itself via rel=canonical").
 *
 * `path` is the locale-neutral route path (no /en prefix), e.g. "" for the
 * homepage, "/courses/rescue-line" for a course. Every page's
 * generateMetadata must call this with ITS OWN path and its own locale -- a
 * single hardcoded value in the root layout would make every page claim its
 * English/Persian counterpart is the homepage, which is wrong for every page
 * but the homepage itself.
 *
 * `canonical` is resolved against `metadataBase` (set in the locale layout),
 * so a relative path is enough and stays correct when SITE_URL changes.
 */
export function buildAlternates(path: string = "", locale: string = "fa"): Metadata["alternates"] {
  const normalized = path === "/" ? "" : path;
  const faPath = normalized || "/";
  const enPath = `/en${normalized}`;

  return {
    canonical: locale === "en" ? enPath : faPath,
    languages: {
      fa: faPath,
      en: enPath,
      "x-default": faPath,
    },
  };
}
