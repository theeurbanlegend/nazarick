import { describe, expect, it } from "vitest";
import { formatWait } from "./format";

describe("formatWait", () => {
  it("uses minutes under an hour, never less than one", () => {
    expect(formatWait(0)).toBe("about 1 minute");
    expect(formatWait(45)).toBe("about 1 minute");
    expect(formatWait(181)).toBe("about 3 minutes");
    expect(formatWait(3599)).toBe("about 60 minutes");
  });

  it("uses hours from one hour up", () => {
    expect(formatWait(3600)).toBe("about 1 hour");
    expect(formatWait(5 * 3600 + 1200)).toBe("about 5 hours");
    expect(formatWait(18.6 * 3600)).toBe("about 19 hours");
  });
});
