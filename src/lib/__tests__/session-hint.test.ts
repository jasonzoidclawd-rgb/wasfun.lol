import { describe, expect, test } from "vitest";
import { readSessionHint } from "@/lib/auth/session-hint";

const encode = (session: unknown) => "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url");

describe("readSessionHint", () => {
  test("no auth cookie is signed out", () => {
    expect(readSessionHint("")).toEqual({ signedIn: false, initial: null });
    expect(readSessionHint("NEXT_LOCALE=zh-TW; wasfun:x=1")).toEqual({ signedIn: false, initial: null });
  });

  test("a session cookie is signed in, with the name's first letter", () => {
    const value = encode({ access_token: "a", user: { email: "jason@example.com", user_metadata: { full_name: "王小明" } } });
    expect(readSessionHint(`NEXT_LOCALE=zh-TW; sb-krmy-auth-token=${value}`)).toEqual({ signedIn: true, initial: "王" });
  });

  test("chunked cookies are joined in order, and the email is the fallback name", () => {
    const value = encode({ access_token: "a".repeat(40), user: { email: "jason@example.com", user_metadata: {} } });
    const mid = Math.floor(value.length / 2);
    const cookies = `sb-krmy-auth-token.1=${value.slice(mid)}; sb-krmy-auth-token.0=${value.slice(0, mid)}`;
    expect(readSessionHint(cookies)).toEqual({ signedIn: true, initial: "J" });
  });

  test("an unreadable cookie still counts as signed in, without a letter", () => {
    expect(readSessionHint("sb-krmy-auth-token=base64-%%%")).toEqual({ signedIn: true, initial: null });
  });
});
