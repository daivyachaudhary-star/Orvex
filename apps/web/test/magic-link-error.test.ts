import { describe, expect, it } from "vitest";
import { classifyMagicLinkError, describeAuthError } from "../src/lib/auth/magic-link-error";

describe("sign-in link errors", () => {
  it("treats Supabase's email rate limit as rateLimit", () => {
    expect(classifyMagicLinkError({ status: 429, code: "over_email_send_rate_limit", message: "email rate limit exceeded" })).toBe("rateLimit");
    expect(classifyMagicLinkError({ status: 429 })).toBe("rateLimit");
    expect(classifyMagicLinkError({ code: "over_request_rate_limit" })).toBe("rateLimit");
  });
  it("maps blocked addresses, bad addresses and everything else", () => {
    expect(classifyMagicLinkError({ status: 400, code: "email_address_not_authorized" })).toBe("notAllowed");
    expect(classifyMagicLinkError({ status: 422, code: "signup_disabled" })).toBe("notAllowed");
    expect(classifyMagicLinkError({ status: 400, code: "email_address_invalid" })).toBe("invalid");
    expect(classifyMagicLinkError({ status: 401, message: "Invalid API key" })).toBe("unavailable");
    expect(classifyMagicLinkError({})).toBe("unavailable");
  });
  it("logs the reason without anything else", () => {
    expect(describeAuthError({ status: 429, code: "over_email_send_rate_limit", name: "AuthApiError", message: "email rate limit exceeded" }))
      .toBe("status=429 code=over_email_send_rate_limit name=AuthApiError message=email rate limit exceeded");
  });
});
