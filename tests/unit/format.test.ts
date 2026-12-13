import { describe, expect, it } from "vitest";
import { formatDate, formatPct, formatUsd, timeAgo, truncate } from "@/lib/utils/format";

describe("format", () => {
  it("shows a dash for missing values instead of inventing zeros", () => {
    expect(formatUsd(null)).toBe("—");
    expect(formatPct(undefined)).toBe("—");
    expect(formatDate(null)).toBe("—");
  });
  it("formats currency", () => {
    expect(formatUsd(1234.5)).toBe("$1,234.50");
    expect(formatUsd(0.00123, { precise: true })).toBe("$0.0012");
    expect(formatUsd(25_000, { compact: true })).toBe("$25K");
  });
  it("renders YYYY-MM-DD dates without timezone shift", () => {
    expect(formatDate("2026-01-01")).toBe("Jan 1, 2026");
  });
  it("relative time", () => {
    const now = Date.parse("2026-06-01T12:00:00Z");
    expect(timeAgo(new Date(now - 30_000), now)).toBe("just now");
    expect(timeAgo(new Date(now - 5 * 60_000), now)).toBe("5m ago");
    expect(timeAgo(new Date(now - 3 * 3600_000), now)).toBe("3h ago");
  });
  it("truncates with an ellipsis", () => {
    expect(truncate("abcdef", 4)).toBe("abc…");
    expect(truncate("abc", 4)).toBe("abc");
  });
});
