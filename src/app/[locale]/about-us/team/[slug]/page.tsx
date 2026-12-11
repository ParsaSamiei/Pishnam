import { notFound, permanentRedirect } from "next/navigation";
import { routing } from "@/lib/i18n/routing";
import { lookupUrlRecord, withLocalePrefix } from "@/lib/url-records";

// Historical team-tag URLs (/about-us/team/teachers) were always anchors into
// the filtered team grid. A tag that gets renamed now records a proper 301, so
// check that first; only fall back to the anchor behaviour for tags that were
// never given a URL record. Deleted tags get a 410 tombstone, which proxy
// turns into a real status code before this page is ever rendered.
export default async function TeamTagRedirectPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  const path = `/about-us/team/${slug}`;
  const record = await lookupUrlRecord(path);

  if (record?.kind === "REDIRECT" && record.targetPath) {
    permanentRedirect(withLocalePrefix(record.targetPath, locale));
  }
  if (record?.kind === "GONE") {
    notFound(); // proxy answers 410; this is the belt-and-braces fallback
  }

  const prefix = locale === routing.defaultLocale ? "" : `/${locale}`;
  permanentRedirect(`${prefix}/about-us/team#${slug}`);
}
