import { JsonLd } from "@/components/json-ld";

/** BreadcrumbList schema mirroring the breadcrumb nav rendered on the page. */
export function BreadcrumbJsonLd({ items }: { items: { name: string; url?: string }[] }) {
  return (
    <JsonLd
      data={{
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: items.map((item, index) => ({
          "@type": "ListItem",
          position: index + 1,
          name: item.name,
          ...(item.url ? { item: item.url } : {}),
        })),
      }}
    />
  );
}
