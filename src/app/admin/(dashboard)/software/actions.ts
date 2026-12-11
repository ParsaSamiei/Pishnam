"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { softwareProductSchema } from "@/lib/validation/software-product";
import { requireAdminSession, formErrorFromIssues } from "@/lib/actions/admin-guard";
import { AdminFormState, formActionError } from "@/lib/form-state";
import { applyUrlPolicy, revalidateLocalePaths } from "@/lib/seo-actions";

export type SoftwareProductFormState = AdminFormState;

function revalidateSoftwarePages(slug?: string) {
  revalidateLocalePaths(slug ? [`/downloads/software/${slug}`] : ["/downloads/software"]);
}

export async function createSoftwareProduct(
  _prevState: SoftwareProductFormState,
  formData: FormData,
): Promise<SoftwareProductFormState> {
  await requireAdminSession();

  const parsed = softwareProductSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return formErrorFromIssues(parsed.error.issues, formData);
  }

  const { descriptionFa, descriptionEn, ...rest } = parsed.data;

  const slugTaken = await prisma.softwareProduct.findUnique({ where: { slug: rest.slug } });
  if (slugTaken) {
    return formActionError({ slug: "این نامک قبلاً استفاده شده است." }, formData);
  }

  if (
    !(await applyUrlPolicy({
      entity: "software",
      newPaths: [`/downloads/software/${rest.slug}`],
      gone: !rest.active,
    }))
  ) {
    return formActionError({ slug: "این نامک قبلاً به آدرس دیگری هدایت می‌شود." }, formData);
  }

  await prisma.softwareProduct.create({
    data: {
      ...rest,
      descriptionFa: descriptionFa || null,
      descriptionEn: descriptionEn || null,
    },
  });

  revalidateSoftwarePages(rest.slug);
  redirect("/admin/software");
}

export async function updateSoftwareProduct(
  id: string,
  _prevState: SoftwareProductFormState,
  formData: FormData,
): Promise<SoftwareProductFormState> {
  await requireAdminSession();

  const parsed = softwareProductSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return formErrorFromIssues(parsed.error.issues, formData);
  }

  const { descriptionFa, descriptionEn, ...rest } = parsed.data;

  const existing = await prisma.softwareProduct.findUnique({
    where: { id },
    select: { slug: true, active: true },
  });
  if (!existing) {
    return formActionError({ slug: "نرم‌افزار یافت نشد." }, formData);
  }

  const slugOwner = await prisma.softwareProduct.findUnique({ where: { slug: rest.slug } });
  if (slugOwner && slugOwner.id !== id) {
    return formActionError({ slug: "این نامک قبلاً استفاده شده است." }, formData);
  }

  const urlPaths = [`/downloads/software/${existing.slug}`, `/downloads/software/${rest.slug}`];
  if (
    !(await applyUrlPolicy({
      entity: "software",
      id,
      oldPaths: urlPaths,
      newPaths: [`/downloads/software/${rest.slug}`, `/downloads/software/${rest.slug}`],
      gone: existing.active && !rest.active,
    }))
  ) {
    return formActionError({ slug: "این نامک قبلاً به آدرس دیگری هدایت می‌شود." }, formData);
  }

  await prisma.softwareProduct.update({
    where: { id },
    data: {
      ...rest,
      descriptionFa: descriptionFa || null,
      descriptionEn: descriptionEn || null,
    },
  });

  revalidateLocalePaths(urlPaths);
  redirect("/admin/software");
}

export async function deleteSoftwareProduct(id: string): Promise<void> {
  await requireAdminSession();
  const product = await prisma.softwareProduct.findUnique({
    where: { id },
    select: { slug: true },
  });
  if (!product) return;
  await applyUrlPolicy({
    entity: "software",
    id,
    oldPaths: [`/downloads/software/${product.slug}`],
    gone: true,
  });
  // onDelete: Cascade on SoftwareRelease.product -- deleting a product also
  // removes its releases, same as Course -> ClassSession.
  await prisma.softwareProduct.delete({ where: { id } });
  revalidateSoftwarePages();
}
