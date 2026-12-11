import { revalidatePath } from "next/cache";
import {
  assertSlugPathAvailable,
  clearUrlRecordCache,
  clearUrlRecord,
  markGone,
  normalizePath,
  ownerKey,
  upsertRedirect,
} from "@/lib/url-records";

/**
 * Common URL policy for every public content action.
 *
 * `oldPaths` / `newPaths` are locale-neutral and positionally paired: for a
 * datasheet family rename, index 0 is the parent and the rest are descendants,
 * so each old URL gets a redirect to its exact new counterpart.
 *
 * Returns false when a destination slug collides with a redirect that belongs
 * to a different entity; the caller must then reject the form without writing.
 */
export async function applyUrlPolicy({
  entity,
  id,
  oldPaths = [],
  newPaths = [],
  gone = false,
}: {
  entity: string;
  id?: string;
  oldPaths?: string[];
  newPaths?: string[];
  gone?: boolean;
}): Promise<boolean> {
  const key = id ? ownerKey(entity, id) : undefined;

  // Never claim a URL that 301s somewhere else. Our own old slugs and 410
  // tombstones are reclaimable (assertSlugPathAvailable says so).
  for (const path of newPaths) {
    if (!(await assertSlugPathAvailable(path, key)).ok) return false;
  }

  if (gone) {
    // A deleted or unpublished page gets a 410 at every URL it used to own.
    for (const path of [...oldPaths, ...newPaths]) {
      await markGone(path, key);
    }
  } else {
    // Reclaim a tombstone when the slug is published again.
    for (const path of newPaths) {
      const check = await assertSlugPathAvailable(path, key);
      if (check.ok === true && check.clear) await clearUrlRecord(path);
    }

    for (const [index, old] of oldPaths.entries()) {
      const next = newPaths[index];
      if (next && normalizePath(old) !== normalizePath(next)) {
        await upsertRedirect({ source: old, target: next, ownerKey: key });
      }
    }
  }

  clearUrlRecordCache();
  revalidateLocalePaths([...oldPaths, ...newPaths]);
  return true;
}

/** Revalidate a locale-neutral path in both locales, plus the sitemap. */
export function revalidateLocalePaths(paths: string[]): void {
  const seen = new Set<string>();
  for (const path of paths) {
    const normalized = normalizePath(path);
    if (seen.has(normalized)) continue;
    seen.add(normalized);
    if (normalized === "/") {
      revalidatePath("/");
      revalidatePath("/en");
      continue;
    }
    revalidatePath(normalized);
    revalidatePath(`/en${normalized}`);
  }
  revalidatePath("/sitemap.xml");
}
