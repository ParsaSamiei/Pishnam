import type { UrlRecord } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/**
 * Public URL hygiene: the single source of truth for 301 redirects and 410
 * "gone" tombstones.
 *
 * Paths are stored LOCALE-NEUTRAL (no `/en` prefix) because every content URL
 * exists in both locales and the two variants always move together. The
 * locale prefix is added at read time by `withLocalePrefix`.
 *
 * See docs/07-seo-guidelines.md ("URL hygiene") for the policy this implements.
 */

export type UrlRecordView = Pick<UrlRecord, "path" | "kind" | "targetPath" | "ownerKey">;

/** Stable identifier for the content that owns a path, e.g. `course:abc123`. */
export function ownerKey(entity: string, id: string): string {
  return `${entity}:${id}`;
}

/** Strip query/hash, the `/en` prefix and any trailing slash. */
export function normalizePath(path: string): string {
  const bare = path.split(/[?#]/, 1)[0] || "/";
  const neutral = bare.replace(/^\/en(?=\/|$)/, "") || "/";
  const leading = neutral.startsWith("/") ? neutral : `/${neutral}`;
  return leading.length > 1 ? leading.replace(/\/+$/, "") : leading;
}

/** Add the English prefix back for a locale-neutral path. */
export function withLocalePrefix(path: string, locale: string): string {
  const neutral = normalizePath(path);
  if (locale === "en") return neutral === "/" ? "/en" : `/en${neutral}`;
  return neutral;
}

export function lookupUrlRecord(path: string) {
  return prisma.urlRecord.findUnique({ where: { path: normalizePath(path) } });
}

/** Localized destination for a moved page, or null when the path is current. */
export async function movedTarget(path: string, locale: string): Promise<string | null> {
  const record = await lookupUrlRecord(path);
  if (record?.kind !== "REDIRECT" || !record.targetPath) return null;
  return withLocalePrefix(record.targetPath, locale);
}

/**
 * Follow a chain of redirects to its final destination. `seen` starts with the
 * source path so a cycle back to it is reported rather than followed.
 * Returns the visited paths so callers can break an obsolete chain.
 */
async function resolveFinalTarget(
  target: string,
  seen: Set<string>,
): Promise<{ final: string | null; visited: Set<string> }> {
  let current = normalizePath(target);
  while (seen.size < 32) {
    if (seen.has(current)) return { final: null, visited: seen };
    seen.add(current);
    const record = await prisma.urlRecord.findUnique({ where: { path: current } });
    if (!record || record.kind !== "REDIRECT" || !record.targetPath) {
      return { final: current, visited: seen };
    }
    current = normalizePath(record.targetPath);
  }
  return { final: null, visited: seen };
}

/**
 * Record `source -> target` as a permanent redirect.
 *
 * - Targets are resolved through existing redirects, so A -> B -> C is written
 *   as A -> C (chain collapse).
 * - Any existing redirect that pointed at `source` is retargeted to the same
 *   final destination, so older aliases keep working in one hop.
 * - A self-target or a cycle drops the record instead of creating a loop.
 */
export async function upsertRedirect({
  source,
  target,
  ownerKey: key,
}: {
  source: string;
  target: string;
  ownerKey?: string;
}): Promise<void> {
  const from = normalizePath(source);
  const to = normalizePath(target);
  if (from === to) {
    await clearUrlRecord(from);
    return;
  }
  const { final, visited } = await resolveFinalTarget(to, new Set([from]));

  if (!final) {
    if (visited.has(from)) {
      // The target chain leads back to the path being renamed — e.g. an item
      // taking back a slug it moved away from earlier (A -> B, now B -> A).
      // Break the obsolete chain, then write the inverted redirect below.
      for (const path of visited) await clearUrlRecord(path);
    } else {
      // Unrelated cycle: drop the new record rather than propagating a loop.
      await clearUrlRecord(from);
      return;
    }
  } else if (final === from) {
    await clearUrlRecord(from);
    return;
  }

  // In the loop-breaking case the target itself is the new current URL.
  const destination = final ?? to;

  // Collapse inbound aliases: anything that used to land on `from` now lands
  // directly on the final target.
  const inbound = await prisma.urlRecord.findMany({
    where: { targetPath: from, kind: "REDIRECT" },
    select: { path: true },
  });
  for (const record of inbound) {
    if (record.path === destination) {
      await clearUrlRecord(record.path);
    } else {
      await prisma.urlRecord.update({
        where: { path: record.path },
        data: { targetPath: destination },
      });
    }
  }

  await prisma.urlRecord.upsert({
    where: { path: from },
    create: { path: from, kind: "REDIRECT", targetPath: destination, ownerKey: key },
    update: { kind: "REDIRECT", targetPath: destination, ownerKey: key },
  });
}

/**
 * Mark a path as permanently gone (real HTTP 410). Redirects that pointed at
 * it are turned into tombstones too — an alias to a deleted page cannot lead
 * anywhere, so keeping it as a 301 would just bounce crawlers to a dead end.
 */
export async function markGone(
  path: string,
  key?: string,
  seen = new Set<string>(),
): Promise<void> {
  const target = normalizePath(path);
  if (seen.has(target)) return;
  seen.add(target);

  const inbound = await prisma.urlRecord.findMany({
    where: { targetPath: target, kind: "REDIRECT" },
    select: { path: true, ownerKey: true },
  });
  for (const record of inbound) {
    await markGone(record.path, record.ownerKey ?? key, seen);
  }

  await prisma.urlRecord.upsert({
    where: { path: target },
    create: { path: target, kind: "GONE", ownerKey: key },
    update: { kind: "GONE", targetPath: null, ownerKey: key },
  });
}

export async function clearUrlRecord(path: string): Promise<void> {
  await prisma.urlRecord.deleteMany({ where: { path: normalizePath(path) } });
}

/**
 * Guard used by create/update actions before writing a slug.
 *
 * A 410 tombstone may always be reused (the caller clears it). A 301 may only
 * be reused by the very entity that created it — i.e. an item taking back its
 * own old slug. Anything else is a collision and the form must reject it.
 */
export async function assertSlugPathAvailable(
  path: string,
  entityOwnerKey?: string,
): Promise<{ ok: true; clear: boolean } | { ok: false }> {
  const record = await prisma.urlRecord.findUnique({ where: { path: normalizePath(path) } });
  if (!record) return { ok: true, clear: false };
  if (record.kind === "GONE") return { ok: true, clear: true };
  if (entityOwnerKey && record.ownerKey === entityOwnerKey) return { ok: true, clear: true };
  return { ok: false };
}

// Proxy runs on Node.js in Next 16. A short-lived in-process map keeps the
// common case to zero DB queries. A newly written 301/410 becomes live at worst
// 30s later; clearUrlRecordCache() lets callers in the same bundle force it.
// (Proxy and the app may be separate bundles, hence the TTL backstop.)
let recordCache: {
  map: Map<string, { kind: UrlRecord["kind"]; targetPath: string | null }>;
  at: number;
} | null = null;
const RECORD_CACHE_MS = 30_000;

export function clearUrlRecordCache(): void {
  recordCache = null;
}

/**
 * Resolve a request pathname (which may include /en) to the proxy action it
 * needs: a literal 301 to the localized target, a real 410, or nothing.
 */
export async function resolveProxyRecord(
  fullPath: string,
): Promise<{ kind: "REDIRECT"; target: string } | { kind: "GONE"; target: null } | null> {
  if (!recordCache || Date.now() - recordCache.at > RECORD_CACHE_MS) {
    const rows = await prisma.urlRecord.findMany({
      select: { path: true, kind: true, targetPath: true },
    });
    recordCache = {
      map: new Map(rows.map((row) => [row.path, { kind: row.kind, targetPath: row.targetPath }])),
      at: Date.now(),
    };
  }

  const path = normalizePath(fullPath);
  const record = recordCache.map.get(path);
  if (!record) return null;

  const locale = /^\/en(?=\/|$)/.test(fullPath) ? "en" : "fa";
  if (record.kind === "GONE" || !record.targetPath) return { kind: "GONE", target: null };
  return { kind: "REDIRECT", target: withLocalePrefix(record.targetPath, locale) };
}
