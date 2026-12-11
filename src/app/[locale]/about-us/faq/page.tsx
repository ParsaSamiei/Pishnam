import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { prisma } from "@/lib/prisma";
import { pickLocaleField } from "@/lib/i18n/pick";
import type { AppLocale } from "@/lib/i18n/routing";
import { PageHeader } from "@/components/layout/page-header";
import { buildAlternates } from "@/lib/i18n/alternates";
import { JsonLd } from "@/components/json-ld";
import { FaqList } from "@/components/about/faq-list";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  return {
    title: locale === "fa" ? "سوالات متداول" : "FAQ",
    description:
      locale === "fa"
        ? "پاسخ به پرسش\u200cهای رایج درباره دوره\u200cها، ثبت\u200cنام، کلاس\u200cها، دانلودها و نحوه همکاری با پیشنام."
        : "Answers to common questions about Pishnam courses, enrollment, classes, downloads and partnerships.",
    alternates: buildAlternates("/about-us/faq", locale),
  };
}

export default async function FaqPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const appLocale = locale as AppLocale;
  const isFa = locale === "fa";

  const faqs = await prisma.faq.findMany({ orderBy: [{ category: "asc" }, { order: "asc" }] });

  const grouped = new Map<string, typeof faqs>();
  for (const faq of faqs) {
    const list = grouped.get(faq.category) ?? [];
    list.push(faq);
    grouped.set(faq.category, list);
  }

  return (
    <>
      {faqs.length > 0 && (
        <JsonLd
          data={{
            "@context": "https://schema.org",
            "@type": "FAQPage",
            mainEntity: faqs.map((faq) => ({
              "@type": "Question",
              name: pickLocaleField(faq.questionFa, faq.questionEn, appLocale),
              acceptedAnswer: {
                "@type": "Answer",
                text: pickLocaleField(faq.answerFa, faq.answerEn, appLocale),
              },
            })),
          }}
        />
      )}
      <PageHeader
        title={isFa ? "سوالات متداول" : "FAQ"}
        subtitle={
          isFa
            ? "پاسخ به پرسش‌های رایج درباره دوره‌ها و ثبت‌نام."
            : "Answers to common questions about courses and enrollment."
        }
      />
      <div className="mx-auto max-w-3xl px-4 py-14 sm:px-6 lg:px-8">
        {faqs.length === 0 ? (
          <p className="text-text-secondary text-center">
            {isFa ? "سوالی ثبت نشده است." : "No FAQs added yet."}
          </p>
        ) : (
          <FaqList
            groups={Array.from(grouped.entries()).map(([category, items]) => ({
              category,
              items: items.map((faq) => ({
                id: faq.id,
                question: pickLocaleField(faq.questionFa, faq.questionEn, appLocale),
                answer: pickLocaleField(faq.answerFa, faq.answerEn, appLocale),
              })),
            }))}
          />
        )}
      </div>
    </>
  );
}
