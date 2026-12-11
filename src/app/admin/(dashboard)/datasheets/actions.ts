"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { datasheetPartSchema } from "@/lib/validation/datasheet-part";
import { datasheetPublicPath, findDatasheetSlugConflict } from "@/lib/datasheet-parts";
import { resolveAparatThumbnail } from "@/lib/aparat";
import { requireAdminSession, formErrorFromIssues } from "@/lib/actions/admin-guard";
import { AdminFormState, formActionError } from "@/lib/form-state";
import { applyUrlPolicy, revalidateLocalePaths } from "@/lib/seo-actions";

export type DatasheetPartFormState = AdminFormState;

function revalidateDatasheetPages(paths: string[] = []) {
  revalidateLocalePaths(paths.length ? paths : ["/downloads/datasheets"]);
}

async function withResolvedVideoThumbnails(
  videos: {
    titleFa: string;
    titleEn: string;
    aparatUrl: string | null;
    hostedVideo: string | null;
    thumbnail: string | null;
    order: number;
    active: boolean;
  }[],
) {
  return Promise.all(
    videos.map(async (video) => {
      if (video.hostedVideo) {
        return { ...video, aparatUrl: null };
      }
      if (video.aparatUrl) {
        return {
          ...video,
          hostedVideo: null,
          thumbnail: await resolveAparatThumbnail(video.thumbnail ?? "", video.aparatUrl),
        };
      }
      return video;
    }),
  );
}

async function resolveParentId(parentId: string | null) {
  if (!parentId) return { ok: true as const, parent: null };

  const parent = await prisma.datasheetPart.findUnique({
    where: { id: parentId },
    select: { id: true, parentId: true, slug: true },
  });
  if (!parent) {
    return { ok: false as const, error: "قطعه والد پیدا نشد." };
  }
  if (parent.parentId) {
    return { ok: false as const, error: "فقط یک سطح زیرقطعه مجاز است." };
  }
  return { ok: true as const, parent };
}

/**
 * A family page's slug is part of every descendant URL. Return all affected
 * paths in a stable order so applyUrlPolicy can pair each old URL with its new
 * counterpart (parent first, then children).
 */
async function familyPaths(parentSlug: string, childSlugs: string[]) {
  return [
    `/downloads/datasheets/${parentSlug}`,
    ...childSlugs.map((slug) => `/downloads/datasheets/${parentSlug}/${slug}`),
  ];
}

export async function createDatasheetPart(
  _prevState: DatasheetPartFormState,
  formData: FormData,
): Promise<DatasheetPartFormState> {
  await requireAdminSession();

  const parsed = datasheetPartSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return formErrorFromIssues(parsed.error.issues, formData);
  }

  const { documents, videos, images, codeSamples, parentId, ...fields } = parsed.data;
  const parentResult = await resolveParentId(parentId);
  if (!parentResult.ok) {
    return formActionError({ parentId: parentResult.error }, formData);
  }

  const slugTaken = await findDatasheetSlugConflict({ slug: fields.slug, parentId });
  if (slugTaken) {
    return formActionError({ slug: "این نامک در این سطح قبلاً استفاده شده است." }, formData);
  }

  const publicPath = datasheetPublicPath({
    slug: fields.slug,
    parent: parentResult.parent,
  });
  if (
    !(await applyUrlPolicy({
      entity: "datasheet",
      newPaths: [publicPath],
      gone: !fields.active,
    }))
  ) {
    return formActionError({ slug: "این نامک قبلاً به آدرس دیگری هدایت می‌شود." }, formData);
  }

  const resolvedVideos = await withResolvedVideoThumbnails(videos);

  await prisma.datasheetPart.create({
    data: {
      ...fields,
      parentId,
      documents: { create: documents },
      videos: { create: resolvedVideos },
      images: { create: images },
      codeSamples: { create: codeSamples },
    },
  });

  revalidateDatasheetPages(
    parentResult.parent
      ? [`/downloads/datasheets/${parentResult.parent.slug}`, publicPath]
      : [publicPath],
  );

  redirect(parentId ? `/admin/datasheets/${parentId}/edit` : "/admin/datasheets");
}

export async function updateDatasheetPart(
  id: string,
  _prevState: DatasheetPartFormState,
  formData: FormData,
): Promise<DatasheetPartFormState> {
  await requireAdminSession();

  const parsed = datasheetPartSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return formErrorFromIssues(parsed.error.issues, formData);
  }

  const existing = await prisma.datasheetPart.findUnique({
    where: { id },
    select: { parentId: true, parent: { select: { slug: true } }, slug: true, active: true },
  });
  if (!existing) {
    return formActionError({ slug: "این قطعه پیدا نشد." }, formData);
  }

  const { documents, videos, images, codeSamples, parentId: _parentId, ...fields } = parsed.data;

  const slugTaken = await findDatasheetSlugConflict({
    slug: fields.slug,
    parentId: existing.parentId,
    excludeId: id,
  });
  if (slugTaken) {
    return formActionError({ slug: "این نامک در این سطح قبلاً استفاده شده است." }, formData);
  }

  const childSlugs = existing.parentId
    ? []
    : (
        await prisma.datasheetPart.findMany({
          where: { parentId: id },
          select: { slug: true },
        })
      ).map((child) => child.slug);

  const oldPaths = existing.parentId
    ? [datasheetPublicPath({ slug: existing.slug, parent: existing.parent })]
    : await familyPaths(existing.slug, childSlugs);
  const newPaths = existing.parentId
    ? [datasheetPublicPath({ slug: fields.slug, parent: existing.parent })]
    : await familyPaths(fields.slug, childSlugs);

  if (
    !(await applyUrlPolicy({
      entity: "datasheet",
      id,
      oldPaths,
      newPaths,
      // Deactivating a family hides its children too (both public pages query
      // active: true on the part and its parent), so all of them get a 410.
      gone: existing.active && !fields.active,
    }))
  ) {
    return formActionError({ slug: "این نامک قبلاً به آدرس دیگری هدایت می‌شود." }, formData);
  }

  const resolvedVideos = await withResolvedVideoThumbnails(videos);

  await prisma.datasheetPart.update({
    where: { id },
    data: {
      ...fields,
      documents: { deleteMany: {}, create: documents },
      videos: { deleteMany: {}, create: resolvedVideos },
      images: { deleteMany: {}, create: images },
      codeSamples: { deleteMany: {}, create: codeSamples },
    },
  });

  revalidateDatasheetPages([...oldPaths, ...newPaths]);

  redirect(existing.parentId ? `/admin/datasheets/${existing.parentId}/edit` : "/admin/datasheets");
}

export async function deleteDatasheetPart(id: string): Promise<void> {
  await requireAdminSession();
  const part = await prisma.datasheetPart.findUnique({
    where: { id },
    select: { parentId: true, slug: true, parent: { select: { slug: true } } },
  });
  if (!part) return;

  // DatasheetPart children cascade on delete, so collect their paths first:
  // every descendant URL needs a 410, not just the family page.
  const children = part.parentId
    ? []
    : (
        await prisma.datasheetPart.findMany({
          where: { parentId: id },
          select: { slug: true },
        })
      ).map((child) => child.slug);
  const paths = part.parentId
    ? [datasheetPublicPath({ slug: part.slug, parent: part.parent })]
    : await familyPaths(part.slug, children);

  await applyUrlPolicy({ entity: "datasheet", id, oldPaths: paths, gone: true });
  await prisma.datasheetPart.delete({ where: { id } });
  revalidateDatasheetPages(paths);
}
