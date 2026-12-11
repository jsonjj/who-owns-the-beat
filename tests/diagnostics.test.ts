import { describe, it, expect } from "vitest";
import { diagnosticConfig } from "../scripts/check";
describe("local hosting diagnostics", () => {
  it("uses loopback by default and never includes the host secret in its output", () => {
    const config = diagnosticConfig({ HOST_SETUP_SECRET: "private-value" });
    expect(config.url).toBe("http://127.0.0.1:3000/");
    expect(config.bind).toBe("127.0.0.1");
    expect(JSON.stringify(config)).not.toContain("private-value");
  });
  it("validates ports and URL credentials before making network requests", () => {
    expect(() => diagnosticConfig({ PORT: "wrong" })).toThrow(/PORT/);
    expect(() => diagnosticConfig({ PORT: "0" })).toThrow(/PORT/);
    expect(() =>
      diagnosticConfig({ PUBLIC_JOIN_URL: "https://secret@example.com" }),
    ).toThrow(/credentials/);
    expect(() =>
      diagnosticConfig({ PUBLIC_JOIN_URL: "javascript:bad" }),
    ).toThrow(/HTTP/);
  });
  it("keeps the Pages frontend origin separate from the backend join URL", () => {
    const config = diagnosticConfig({
      PORT: "4000",
      PUBLIC_JOIN_URL: "https://workshop.example/",
      ALLOWED_ORIGINS: "https://jsonjj.github.io, https://workshop.example",
      DATA_DIR: ".data",
    });
    expect(config.url).toBe("http://127.0.0.1:4000/");
    expect(config.joinUrl).toBe("https://workshop.example/");
    expect(config.origins).toEqual([
      "https://jsonjj.github.io",
      "https://workshop.example",
    ]);
  });
});
