import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = {
  path: string;
  kind: "REDIRECT" | "GONE";
  targetPath: string | null;
  ownerKey: string | null;
};

const store = new Map<string, Row>();

vi.mock("@/lib/prisma", () => ({
  prisma: {
    urlRecord: {
      findUnique: async ({ where }: { where: { path: string } }) => store.get(where.path) ?? null,
      findMany: async ({ where }: { where?: { kind?: Row["kind"]; targetPath?: string } } = {}) =>
        [...store.values()].filter(
          (row) =>
            (!where?.kind || row.kind === where.kind) &&
            (!where?.targetPath || row.targetPath === where.targetPath),
        ),
      upsert: async ({
        where,
        create,
        update,
      }: {
        where: { path: string };
        create: Row;
        update: Partial<Row>;
      }) => {
        const row = { ...create, ...update, path: where.path };
        store.set(where.path, row);
        return row;
      },
      update: async ({ where, data }: { where: { path: string }; data: Partial<Row> }) => {
        const row = { ...store.get(where.path)!, ...data, path: where.path };
        store.set(where.path, row);
        return row;
      },
      deleteMany: async ({ where }: { where: { path: string } }) => {
        store.delete(where.path);
        return { count: 1 };
      },
    },
  },
}));

import {
  assertSlugPathAvailable,
  clearUrlRecord,
  lookupUrlRecord,
  markGone,
  normalizePath,
  ownerKey,
  upsertRedirect,
  withLocalePrefix,
} from "@/lib/url-records";

beforeEach(() => store.clear());

describe("path normalization", () => {
  it("strips query strings, /en and trailing slashes", () => {
    expect(normalizePath("/en/courses/old?x=1")).toBe("/courses/old");
    expect(normalizePath("/en/")).toBe("/");
    expect(normalizePath("/blog/x/")).toBe("/blog/x");
  });

  it("adds the locale prefix back only for English", () => {
    expect(withLocalePrefix("/courses/x", "fa")).toBe("/courses/x");
    expect(withLocalePrefix("/courses/x", "en")).toBe("/en/courses/x");
    expect(withLocalePrefix("/", "en")).toBe("/en");
  });
});

describe("upsertRedirect", () => {
  it("collapses A -> B -> C into A -> C", async () => {
    await upsertRedirect({ source: "/courses/b", target: "/courses/c" });
    await upsertRedirect({ source: "/courses/a", target: "/courses/b" });

    expect((await lookupUrlRecord("/courses/a"))?.targetPath).toBe("/courses/c");
  });

  it("retargets inbound aliases when a target moves again", async () => {
    await upsertRedirect({ source: "/a", target: "/b" });
    await upsertRedirect({ source: "/b", target: "/c" });
    await upsertRedirect({ source: "/c", target: "/d" });

    expect((await lookupUrlRecord("/a"))?.targetPath).toBe("/d");
    expect((await lookupUrlRecord("/b"))?.targetPath).toBe("/d");
  });

  it("inverts the redirect instead of creating a loop", async () => {
    await upsertRedirect({ source: "/a", target: "/b" });
    await upsertRedirect({ source: "/b", target: "/a" });

    // A is current again; the obsolete A -> B entry is gone and B -> A wins.
    expect(await lookupUrlRecord("/a")).toBeNull();
    expect((await lookupUrlRecord("/b"))?.targetPath).toBe("/a");
  });

  it("drops a self-target", async () => {
    await upsertRedirect({ source: "/a", target: "/a" });
    expect(await lookupUrlRecord("/a")).toBeNull();
  });
});

describe("assertSlugPathAvailable", () => {
  it("blocks a redirect owned by a different entity", async () => {
    await upsertRedirect({
      source: "/products/old",
      target: "/products/new",
      ownerKey: ownerKey("product", "other"),
    });

    expect(await assertSlugPathAvailable("/products/old", ownerKey("product", "me"))).toEqual({
      ok: false,
    });
  });

  it("lets an entity reclaim its own old slug", async () => {
    await upsertRedirect({
      source: "/products/old",
      target: "/products/new",
      ownerKey: ownerKey("product", "me"),
    });

    expect(await assertSlugPathAvailable("/products/old", ownerKey("product", "me"))).toEqual({
      ok: true,
      clear: true,
    });
  });

  it("lets any entity reuse a 410 tombstone", async () => {
    await markGone("/blog/deleted", ownerKey("article", "old"));

    expect(await assertSlugPathAvailable("/blog/deleted")).toEqual({ ok: true, clear: true });
    await clearUrlRecord("/blog/deleted");
    expect(await lookupUrlRecord("/blog/deleted")).toBeNull();
  });
});

describe("markGone", () => {
  it("turns aliases that pointed at the path into tombstones too", async () => {
    await upsertRedirect({ source: "/courses/alias", target: "/courses/page" });
    await markGone("/courses/page", ownerKey("course", "one"));

    expect((await lookupUrlRecord("/courses/page"))?.kind).toBe("GONE");
    expect((await lookupUrlRecord("/courses/alias"))?.kind).toBe("GONE");
  });

  it("keeps descendants independent when only a child is tombstoned", async () => {
    await markGone("/downloads/datasheets/lcd/16x2");
    expect(await lookupUrlRecord("/downloads/datasheets/lcd")).toBeNull();
  });
});
