"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { articleSchema } from "@/lib/validation/article";
import { requireAdminSession, formErrorFromIssues } from "@/lib/actions/admin-guard";
import { AdminFormState, formActionError } from "@/lib/form-state";
import { applyUrlPolicy, revalidateLocalePaths } from "@/lib/seo-actions";

export type ArticleFormState = AdminFormState;

function revalidateArticlePages(slug?: string) {
  revalidateLocalePaths(slug ? [`/blog/${slug}`] : ["/blog"]);
}

export async function createArticle(
  _prevState: ArticleFormState,
  formData: FormData,
): Promise<ArticleFormState> {
  await requireAdminSession();

  const parsed = articleSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return formErrorFromIssues(parsed.error.issues, formData);
  }

  const { titleFa, excerptFa, bodyFa, titleEn, excerptEn, bodyEn, publishedAt, ...articleFields } =
    parsed.data;

  const slugTaken = await prisma.article.findUnique({ where: { slug: articleFields.slug } });
  if (slugTaken) {
    return formActionError({ slug: "این نامک قبلاً استفاده شده است." }, formData);
  }

  const publishesNow = new Date(publishedAt) <= new Date();
  if (
    !(await applyUrlPolicy({
      entity: "article",
      newPaths: [`/blog/${articleFields.slug}`],
      gone: !publishesNow,
    }))
  ) {
    return formActionError({ slug: "این نامک قبلاً به آدرس دیگری هدایت می‌شود." }, formData);
  }

  await prisma.article.create({
    data: {
      ...articleFields,
      publishedAt: new Date(publishedAt),
      translations: {
        create: [
          { locale: "fa", title: titleFa, excerpt: excerptFa, body: bodyFa },
          { locale: "en", title: titleEn, excerpt: excerptEn, body: bodyEn },
        ],
      },
    },
  });

  revalidateArticlePages(articleFields.slug);
  redirect("/admin/articles");
}

export async function updateArticle(
  id: string,
  _prevState: ArticleFormState,
  formData: FormData,
): Promise<ArticleFormState> {
  await requireAdminSession();

  const parsed = articleSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return formErrorFromIssues(parsed.error.issues, formData);
  }

  const { titleFa, excerptFa, bodyFa, titleEn, excerptEn, bodyEn, publishedAt, ...articleFields } =
    parsed.data;

  const existing = await prisma.article.findUnique({
    where: { id },
    select: { slug: true, publishedAt: true },
  });
  if (!existing) {
    return formActionError({ slug: "مقاله یافت نشد." }, formData);
  }

  const slugOwner = await prisma.article.findUnique({ where: { slug: articleFields.slug } });
  if (slugOwner && slugOwner.id !== id) {
    return formActionError({ slug: "این نامک قبلاً استفاده شده است." }, formData);
  }

  // A future publishedAt means "unpublished" on the public site, so it gets a
  // real 410 rather than a soft 404 (and is cleared when brought forward again).
  const now = new Date();
  const wasPublished = existing.publishedAt <= now;
  const publishesNow = new Date(publishedAt) <= now;
  const paths = [`/blog/${existing.slug}`, `/blog/${articleFields.slug}`];

  if (
    !(await applyUrlPolicy({
      entity: "article",
      id,
      oldPaths: paths,
      newPaths: [`/blog/${articleFields.slug}`, `/blog/${articleFields.slug}`],
      gone: wasPublished && !publishesNow,
    }))
  ) {
    return formActionError({ slug: "این نامک قبلاً به آدرس دیگری هدایت می‌شود." }, formData);
  }

  await prisma.article.update({
    where: { id },
    data: {
      ...articleFields,
      publishedAt: new Date(publishedAt),
      translations: {
        upsert: [
          {
            where: { articleId_locale: { articleId: id, locale: "fa" } },
            create: { locale: "fa", title: titleFa, excerpt: excerptFa, body: bodyFa },
            update: { title: titleFa, excerpt: excerptFa, body: bodyFa },
          },
          {
            where: { articleId_locale: { articleId: id, locale: "en" } },
            create: { locale: "en", title: titleEn, excerpt: excerptEn, body: bodyEn },
            update: { title: titleEn, excerpt: excerptEn, body: bodyEn },
          },
        ],
      },
    },
  });

  revalidateLocalePaths(paths);
  redirect("/admin/articles");
}

export async function deleteArticle(id: string): Promise<void> {
  await requireAdminSession();
  const article = await prisma.article.findUnique({
    where: { id },
    select: { slug: true },
  });
  if (!article) return;

  await applyUrlPolicy({
    entity: "article",
    id,
    oldPaths: [`/blog/${article.slug}`],
    gone: true,
  });
  await prisma.article.delete({ where: { id } });
}
