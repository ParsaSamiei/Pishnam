import createIntlMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { routing } from "@/lib/i18n/routing";
import { resolveProxyRecord } from "@/lib/url-records";

// Locale routing plus URL hygiene. This file MUST live at src/proxy.ts, not at
// the project root -- Next.js requires proxy to be colocated with src/ when a
// src/ directory layout is used (this project's app/ lives at src/app/).
// Placing it at the true project root silently broke rewrites for the bare "/"
// request specifically (sub-paths like /courses still worked, which made this
// surprisingly easy to miss) -- confirmed by testing, not just docs.
//
// Admin auth-gating deliberately does NOT live here. It's handled entirely in
// src/app/admin/(dashboard)/layout.tsx and every admin server action also
// independently re-checks the session via requireAdminSession()/ownerSession().
const intlMiddleware = createIntlMiddleware(routing);

function goneResponse(pathname: string): NextResponse {
  const isEnglish = pathname === "/en" || pathname.startsWith("/en/");
  const html = `<!doctype html>
<html lang="${isEnglish ? "en" : "fa"}" dir="${isEnglish ? "ltr" : "rtl"}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${
    isEnglish ? "Page gone — Pishnam" : "صفحه حذف شد — پیشنام"
  }</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b1630;color:#f5f1e8;font:16px/1.7 system-ui,sans-serif;text-align:center;padding:2rem}a{color:#e9b949}</style></head>
<body><main><h1 style="font-size:3rem;margin:0">410</h1><p>${
    isEnglish
      ? "This page has been permanently removed and will not return."
      : "این صفحه به طور دائمی حذف شده و دیگر در دسترس نخواهد بود."
  }</p><p><a href="${isEnglish ? "/en" : "/"}">${
    isEnglish ? "Back to Pishnam" : "بازگشت به پیشنام"
  }</a></p></main></body></html>`;

  return new NextResponse(html, {
    status: 410,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "public, max-age=0, must-revalidate",
      "X-Robots-Tag": "noindex",
    },
  });
}

export default async function proxy(request: NextRequest) {
  // URL records are handled here rather than in a page: server components have
  // no way to emit a status code (notFound() is hard-wired to 404 and
  // permanentRedirect() emits 308, not 301). Running before next-intl also
  // means a moved or deleted URL never renders the app at all.
  try {
    const record = await resolveProxyRecord(request.nextUrl.pathname);
    if (record?.kind === "GONE") {
      return goneResponse(request.nextUrl.pathname);
    }
    if (record?.kind === "REDIRECT") {
      const destination = new URL(record.target, request.url);
      destination.search = request.nextUrl.search;
      return NextResponse.redirect(destination, 301);
    }
  } catch {
    // Never let a database hiccup break the site. A missed 301/410 degrades to
    // the page's own redirect check / 404, both still correct for crawlers.
  }

  return intlMiddleware(request);
}

export const config = {
  matcher: [
    // Run on every route except: API routes, Next internals, the public
    // uploads path, the whole /admin tree (single-language, not part of
    // locale routing), and anything with a file extension.
    "/((?!api|_next|_vercel|uploads|admin|.*\\..*).*)",
  ],
};
