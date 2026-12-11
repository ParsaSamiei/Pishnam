"use server";

import type { AdminFormState } from "@/lib/form-state";
import { formActionError } from "@/lib/form-state";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { downloadSectionSchema } from "@/lib/validation/download-section";
import { requireAdminSession, formErrorFromIssues } from "@/lib/actions/admin-guard";
import { resolveDownloadSectionSlug } from "@/lib/download-sections";
import { applyUrlPolicy, revalidateLocalePaths } from "@/lib/seo-actions";
import type { DownloadSectionType } from "@prisma/client";

export type DownloadSectionFormState = AdminFormState;

function revalidateDownloadSectionPaths(paths: string[] = []) {
  revalidateLocalePaths(paths.length ? paths : ["/downloads"]);
}

async function assertBuiltinTypeAvailable(
  sectionType: DownloadSectionType,
  excludeId?: string,
): Promise<boolean> {
  if (sectionType === "CUSTOM") {
    return true;
  }

  const existing = await prisma.downloadSection.findFirst({
    where: {
      sectionType,
      ...(excludeId ? { NOT: { id: excludeId } } : {}),
    },
  });

  return !existing;
}

async function assertSlugAvailable(slug: string, excludeId?: string): Promise<boolean> {
  const existing = await prisma.downloadSection.findFirst({
    where: {
      slug,
      ...(excludeId ? { NOT: { id: excludeId } } : {}),
    },
  });

  return !existing;
}

export async function createDownloadSection(
  _prevState: DownloadSectionFormState,
  formData: FormData,
): Promise<DownloadSectionFormState> {
  await requireAdminSession();

  const parsed = downloadSectionSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return formErrorFromIssues(parsed.error.issues, formData);
  }

  if (!(await assertBuiltinTypeAvailable(parsed.data.sectionType))) {
    return formActionError({ sectionType: "این نوع بخش قبلاً ثبت شده است." }, formData);
  }

  if (!(await assertSlugAvailable(parsed.data.slug))) {
    return formActionError({ slug: "این نامک قبلاً استفاده شده است." }, formData);
  }

  const publicPath = `/downloads/${resolveDownloadSectionSlug(parsed.data)}`;
  if (
    !(await applyUrlPolicy({
      entity: "downloadSection",
      newPaths: [publicPath],
      gone: !parsed.data.active,
    }))
  ) {
    return formActionError({ slug: "این نامک قبلاً به آدرس دیگری هدایت می‌شود." }, formData);
  }

  await prisma.downloadSection.create({ data: parsed.data });
  revalidateDownloadSectionPaths([publicPath]);
  redirect("/admin/download-sections");
}

export async function updateDownloadSection(
  id: string,
  _prevState: DownloadSectionFormState,
  formData: FormData,
): Promise<DownloadSectionFormState> {
  await requireAdminSession();

  const parsed = downloadSectionSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return formErrorFromIssues(parsed.error.issues, formData);
  }

  const current = await prisma.downloadSection.findUnique({ where: { id } });
  if (!current) {
    redirect("/admin/download-sections");
  }

  if (parsed.data.sectionType !== current.sectionType) {
    if (!(await assertBuiltinTypeAvailable(parsed.data.sectionType, id))) {
      return formActionError({ sectionType: "این نوع بخش قبلاً ثبت شده است." }, formData);
    }
  }

  if (parsed.data.slug !== current.slug && !(await assertSlugAvailable(parsed.data.slug, id))) {
    return formActionError({ slug: "این نامک قبلاً استفاده شده است." }, formData);
  }

  // Built-in sections are served under a fixed slug regardless of the stored
  // one, so both the old and new *public* paths have to be computed.
  const oldPath = `/downloads/${resolveDownloadSectionSlug(current)}`;
  const newPath = `/downloads/${resolveDownloadSectionSlug(parsed.data)}`;
  if (
    !(await applyUrlPolicy({
      entity: "downloadSection",
      id,
      oldPaths: [oldPath],
      newPaths: [newPath],
      gone: current.active && !parsed.data.active,
    }))
  ) {
    return formActionError({ slug: "این نامک قبلاً به آدرس دیگری هدایت می‌شود." }, formData);
  }

  await prisma.downloadSection.update({ where: { id }, data: parsed.data });
  revalidateDownloadSectionPaths([oldPath, newPath]);
  redirect("/admin/download-sections");
}

export async function deleteDownloadSection(id: string): Promise<void> {
  await requireAdminSession();
  const section = await prisma.downloadSection.findUnique({ where: { id } });
  if (!section) return;
  const path = `/downloads/${resolveDownloadSectionSlug(section)}`;
  await applyUrlPolicy({
    entity: "downloadSection",
    id,
    oldPaths: [path],
    gone: true,
  });
  await prisma.downloadSection.delete({ where: { id } });
  revalidateDownloadSectionPaths([path]);
}
