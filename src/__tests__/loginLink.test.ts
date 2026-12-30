import { describe, it, expect } from "vitest";
import { parseLoginLink } from "../utils/loginLink";

describe("parseLoginLink — a pasted sign-in link", () => {
  it("reads the email's own link (token + type)", () => {
    expect(
      parseLoginLink("https://x.supabase.co/auth/v1/verify?token=abc123&type=magiclink&redirect_to=https://a.b/"),
    ).toEqual({ tokenHash: "abc123", type: "magiclink" });
    expect(parseLoginLink(" https://x.supabase.co/auth/v1/verify?token=t9&type=signup ")).toEqual({
      tokenHash: "t9",
      type: "signup",
    });
  });

  it("reads the page the link led to (#access_token…)", () => {
    expect(parseLoginLink("https://a.b/daily-timetable/#access_token=AT&refresh_token=RT&type=magiclink")).toEqual({
      accessToken: "AT",
      refreshToken: "RT",
    });
  });

  it("rejects anything else", () => {
    expect(parseLoginLink("hello")).toBeNull();
    expect(parseLoginLink("https://a.b/?token=abc&type=recovery")).toBeNull();
    expect(parseLoginLink("https://a.b/#access_token=AT")).toBeNull();
  });
});
