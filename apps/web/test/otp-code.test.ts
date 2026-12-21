import { describe, expect, it } from "vitest";
import { classifyCodeError, normaliseCode } from "../src/lib/auth/otp-code";

describe("sign-in code", () => {
  it("accepts a typed or pasted code with spaces or dashes", () => {
    expect(normaliseCode("123456")).toBe("123456");
    expect(normaliseCode(" 123 456 ")).toBe("123456");
    expect(normaliseCode("123-456")).toBe("123456");
    expect(normaliseCode("012345")).toBe("012345");
  });
  it("refuses anything that isn't a whole code", () => {
    expect(normaliseCode("")).toBeNull();
    expect(normaliseCode("12345")).toBeNull();
    expect(normaliseCode("12a456")).toBeNull();
    expect(normaliseCode("12345678901")).toBeNull();
  });
  it("treats a wrong code and an expired code the same, because Supabase does", () => {
    expect(classifyCodeError({ status: 403, code: "otp_expired", message: "Token has expired or is invalid" })).toBe("wrongOrExpired");
    expect(classifyCodeError({ message: "Token has expired or is invalid" })).toBe("wrongOrExpired");
  });
  it("maps rate limits and everything else", () => {
    expect(classifyCodeError({ status: 429, code: "over_request_rate_limit" })).toBe("rateLimit");
    expect(classifyCodeError({ status: 500, message: "Database error" })).toBe("unavailable");
    expect(classifyCodeError({})).toBe("unavailable");
  });
});
