import { describe, expect, it } from "vitest";
import { buildAlternates } from "@/lib/i18n/alternates";

describe("buildAlternates", () => {
  it("sets a self-referencing canonical for each locale", () => {
    expect(buildAlternates("/courses/robotics", "fa")).toEqual({
      canonical: "/courses/robotics",
      languages: {
        fa: "/courses/robotics",
        en: "/en/courses/robotics",
        "x-default": "/courses/robotics",
      },
    });

    expect(buildAlternates("/courses/robotics", "en")).toEqual({
      canonical: "/en/courses/robotics",
      languages: {
        fa: "/courses/robotics",
        en: "/en/courses/robotics",
        "x-default": "/courses/robotics",
      },
    });
  });

  it("uses /en and / for the homepage pair", () => {
    expect(buildAlternates("", "en")?.canonical).toBe("/en");
    expect(buildAlternates("/", "fa")?.canonical).toBe("/");
  });
});
