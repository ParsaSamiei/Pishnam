"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { teamTagSchema } from "@/lib/validation/team-tag";
import { requireAdminSession, formErrorFromIssues } from "@/lib/actions/admin-guard";
import { AdminFormState, formActionError } from "@/lib/form-state";
import { applyUrlPolicy, revalidateLocalePaths } from "@/lib/seo-actions";

export type TeamTagFormState = AdminFormState;

function revalidateTeamTagPaths(paths: string[] = []) {
  revalidateLocalePaths(paths.length ? paths : ["/about-us/team"]);
}

export async function createTeamTag(
  _prevState: TeamTagFormState,
  formData: FormData,
): Promise<TeamTagFormState> {
  await requireAdminSession();

  const parsed = teamTagSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return formErrorFromIssues(parsed.error.issues, formData);
  }

  const slugTaken = await prisma.teamTag.findUnique({
    where: { slug: parsed.data.slug },
  });
  if (slugTaken) {
    return formActionError({ slug: "این نامک قبلاً استفاده شده است." }, formData);
  }

  const path = `/about-us/team/${parsed.data.slug}`;
  if (
    !(await applyUrlPolicy({
      entity: "teamTag",
      newPaths: [path],
      gone: !parsed.data.active,
    }))
  ) {
    return formActionError({ slug: "این نامک قبلاً به آدرس دیگری هدایت می‌شود." }, formData);
  }

  await prisma.teamTag.create({ data: parsed.data });

  revalidateTeamTagPaths([path]);
  redirect("/admin/team-tags");
}

export async function updateTeamTag(
  id: string,
  _prevState: TeamTagFormState,
  formData: FormData,
): Promise<TeamTagFormState> {
  await requireAdminSession();

  const parsed = teamTagSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return formErrorFromIssues(parsed.error.issues, formData);
  }

  const existing = await prisma.teamTag.findUnique({ where: { id } });
  if (!existing) {
    return formActionError({ slug: "دسته‌بندی یافت نشد." }, formData);
  }

  const slugOwner = await prisma.teamTag.findUnique({
    where: { slug: parsed.data.slug },
  });
  if (slugOwner && slugOwner.id !== id) {
    return formActionError({ slug: "این نامک قبلاً استفاده شده است." }, formData);
  }

  const oldPath = `/about-us/team/${existing.slug}`;
  const newPath = `/about-us/team/${parsed.data.slug}`;
  if (
    !(await applyUrlPolicy({
      entity: "teamTag",
      id,
      oldPaths: [oldPath],
      newPaths: [newPath],
      gone: existing.active && !parsed.data.active,
    }))
  ) {
    return formActionError({ slug: "این نامک قبلاً به آدرس دیگری هدایت می‌شود." }, formData);
  }

  await prisma.teamTag.update({ where: { id }, data: parsed.data });

  revalidateTeamTagPaths([oldPath, newPath]);
  redirect("/admin/team-tags");
}

export async function deleteTeamTag(id: string): Promise<void> {
  await requireAdminSession();
  const tag = await prisma.teamTag.findUnique({ where: { id }, select: { slug: true } });
  if (!tag) return;
  const path = `/about-us/team/${tag.slug}`;
  await applyUrlPolicy({
    entity: "teamTag",
    id,
    oldPaths: [path],
    gone: true,
  });
  await prisma.teamTag.delete({ where: { id } });
  revalidateTeamTagPaths([path]);
}
