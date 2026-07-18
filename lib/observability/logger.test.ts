import { describe, expect, it, vi } from "vitest";
import { formatLogLine, logEvent, type LogLevel } from "./logger";

describe("formatLogLine", () => {
  it("emits one JSON object with ts, level, event, and scrubbed fields", () => {
    const line = formatLogLine(
      "warn",
      "stripe_webhook_orphaned",
      { subscriptionId: "sub_1", contact: "ops@idle.example" },
      () => new Date("2026-07-18T09:00:00Z"),
    );
    expect(JSON.parse(line)).toEqual({
      ts: "2026-07-18T09:00:00.000Z",
      level: "warn",
      event: "stripe_webhook_orphaned",
      subscriptionId: "sub_1",
      contact: "[redacted]",
    });
  });

  it("tolerates missing fields", () => {
    const parsed = JSON.parse(
      formatLogLine("info", "boot", undefined, () => new Date(0)),
    );
    expect(parsed.event).toBe("boot");
  });
});

describe("logEvent", () => {
  it("writes to the injected sink at the given level", () => {
    const lines: [LogLevel, string][] = [];
    logEvent("error", "request_error", { path: "/app" }, (level, line) =>
      lines.push([level, line]),
    );
    expect(lines).toHaveLength(1);
    expect(lines[0][0]).toBe("error");
    expect(JSON.parse(lines[0][1]).path).toBe("/app");
  });

  it("defaults to the console at the matching level", () => {
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    logEvent("warn", "rate_limited", { rule: "org_write" });
    expect(spy).toHaveBeenCalledOnce();
    expect(JSON.parse(spy.mock.calls[0][0] as string).event).toBe("rate_limited");
    spy.mockRestore();
  });

  it("swallows a sink that throws", () => {
    expect(() =>
      logEvent("info", "boot", {}, () => {
        throw new Error("sink down");
      }),
    ).not.toThrow();
  });
});
