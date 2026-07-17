import { describe, expect, it } from "vitest";
import { clientIp, describeClient, describeSource } from "./source";

const CHROME_MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
const SAFARI_IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const EDGE_WINDOWS =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0";
const FIREFOX_LINUX =
  "Mozilla/5.0 (X11; Linux x86_64; rv:127.0) Gecko/20100101 Firefox/127.0";

describe("clientIp", () => {
  it("takes the first hop of a forwarded chain", () => {
    expect(clientIp("203.0.113.9, 10.0.0.1, 10.0.0.2")).toBe("203.0.113.9");
  });

  it("handles a single address and trims whitespace", () => {
    expect(clientIp(" 198.51.100.4 ")).toBe("198.51.100.4");
  });

  it("returns null for a missing or blank header", () => {
    expect(clientIp(null)).toBeNull();
    expect(clientIp("")).toBeNull();
    expect(clientIp("  ,10.0.0.1")).toBeNull();
  });
});

describe("describeClient", () => {
  it("recognizes the major browser/OS pairs", () => {
    expect(describeClient(CHROME_MAC)).toBe("Chrome on macOS");
    expect(describeClient(SAFARI_IPHONE)).toBe("Safari on iOS");
    expect(describeClient(EDGE_WINDOWS)).toBe("Edge on Windows");
    expect(describeClient(FIREFOX_LINUX)).toBe("Firefox on Linux");
  });

  it("never mistakes an iPad for a Mac", () => {
    expect(
      describeClient(
        "Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
      ),
    ).toBe("Safari on iOS");
  });

  it("degrades to whichever half it can identify", () => {
    expect(describeClient("curl/8.6.0")).toBe("curl");
    expect(describeClient("SomethingNew/1.0 (Windows NT 10.0)")).toBe("Windows");
  });

  it("returns null for missing, blank, or unrecognizable agents", () => {
    expect(describeClient(null)).toBeNull();
    expect(describeClient("   ")).toBeNull();
    expect(describeClient("UnheardOfAgent/0.1")).toBeNull();
  });
});

describe("describeSource", () => {
  it("joins IP and client with a middot", () => {
    expect(describeSource("203.0.113.9", CHROME_MAC)).toBe(
      "203.0.113.9 · Chrome on macOS",
    );
  });

  it("degrades to whichever half is known", () => {
    expect(describeSource("203.0.113.9", null)).toBe("203.0.113.9");
    expect(describeSource(null, CHROME_MAC)).toBe("Chrome on macOS");
  });

  it("is null when nothing is known", () => {
    expect(describeSource(null, null)).toBeNull();
  });
});
