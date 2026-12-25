import { describe, expect, it } from "vitest";
import { joinInvitation } from "../src/client/invite";

describe("participant invitation origins", () => {
  it("does not leak the host's loopback address into a public tunnel invite", () => {
    const url = "https://test.trycloudflare.com/#/join?code=ABC234";
    expect(
      joinInvitation(url, "http://localhost:3000", "http://localhost:3000"),
    ).toEqual({ shareUrl: url, localOnly: false });
  });
  it("keeps public LAN invites usable from phones", () => {
    const url = "http://192.168.1.20:3000/#/join?code=ABC234";
    expect(
      joinInvitation(url, "http://localhost:3000", "http://localhost:3000"),
    ).toEqual({ shareUrl: url, localOnly: false });
  });
  it("preserves the separate HTTPS backend when using GitHub Pages", () => {
    const url = "https://jsonjj.github.io/who-owns-the-beat/#/join?code=ABC234";
    const invite = joinInvitation(
      url,
      "https://workshop.example",
      "https://jsonjj.github.io",
    );
    expect(invite.localOnly).toBe(false);
    expect(
      new URLSearchParams(new URL(invite.shareUrl).hash.split("?")[1]).get(
        "backend",
      ),
    ).toBe("https://workshop.example");
  });
  it("still warns about local-only invitations", () => {
    const url = "http://localhost:3000/#/join?code=ABC234";
    expect(
      joinInvitation(url, "http://localhost:3000", "http://localhost:3000")
        .localOnly,
    ).toBe(true);
  });
});
