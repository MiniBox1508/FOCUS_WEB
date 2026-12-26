import { describe, expect, it } from "vitest";
import { normalizeAndValidateEmail } from "@/lib/email-policy";

describe("email-policy", () => {
  it("accepts Gmail, Outlook, Yahoo and their regional variants", () => {
    const validEmails = [
      "User.Name@gmail.com",
      "user@googlemail.com",
      "member@outlook.com",
      "member@outlook.com.vn",
      "member@outlook.vn",
      "member@outlook.co.uk",
      "member@outlook.jp",
      "member@yahoo.com",
      "member@yahoo.com.vn",
      "member@yahoo.vn",
      "member@yahoo.co.uk",
      "member@yahoo.co.jp",
      "member@ymail.com",
    ];

    for (const raw of validEmails) {
      const result = normalizeAndValidateEmail(raw);
      expect(result.ok, raw).toBe(true);
    }
  });

  it("rejects unsupported domains and disposable email addresses", () => {
    const invalidEmails = [
      "user@company.com",
      "user@icloud.com",
      "user@proton.me",
      "user@tempmail.com",
      "user@hotmail.com",
      "user@gmail.com.evil.org",
    ];

    for (const raw of invalidEmails) {
      const result = normalizeAndValidateEmail(raw);
      expect(result.ok, raw).toBe(false);
    }
  });

  it("blocks plus-addressing aliases to prevent multi-account bypass", () => {
    const result = normalizeAndValidateEmail("nguyen.an+spam1@gmail.com");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain("+");
    }

    expect(normalizeAndValidateEmail("test+1@outlook.com").ok).toBe(false);
    expect(normalizeAndValidateEmail("test+1@yahoo.com.vn").ok).toBe(false);
  });

  it("canonicalizes Gmail dots and googlemail.com to the same canonicalEmail", () => {
    const a = normalizeAndValidateEmail("Nguyen.Van.A@gmail.com");
    const b = normalizeAndValidateEmail("nguyenvana@gmail.com");
    const c = normalizeAndValidateEmail("n.g.u.y.e.n.v.a.n.a@googlemail.com");

    expect(a.ok && b.ok && c.ok).toBe(true);
    if (a.ok && b.ok && c.ok) {
      expect(a.canonicalEmail).toBe("nguyenvana@gmail.com");
      expect(b.canonicalEmail).toBe("nguyenvana@gmail.com");
      expect(c.canonicalEmail).toBe("nguyenvana@gmail.com");
      expect(a.email).toBe("nguyen.van.a@gmail.com");
    }
  });

  it("keeps distinct regional domains separate for Outlook and Yahoo", () => {
    const vn = normalizeAndValidateEmail("an@yahoo.com.vn");
    const com = normalizeAndValidateEmail("an@yahoo.com");
    expect(vn.ok && com.ok).toBe(true);
    if (vn.ok && com.ok) {
      expect(vn.canonicalEmail).toBe("an@yahoo.com.vn");
      expect(com.canonicalEmail).toBe("an@yahoo.com");
    }
  });
});
