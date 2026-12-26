// @vitest-environment node

import { describe, expect, it } from "vitest";
import {
  hashPassword,
  validatePasswordStrength,
  verifyPassword,
} from "@/lib/password";

describe("password utilities", () => {
  it("validates password strength requirements", () => {
    expect(validatePasswordStrength("Abc123!@").ok).toBe(true);
    expect(validatePasswordStrength("short1!A").ok).toBe(true);
    expect(validatePasswordStrength("Ab1!").ok).toBe(false);
    expect(validatePasswordStrength("alllowercase1!").ok).toBe(false);
    expect(validatePasswordStrength("ALLUPPERCASE1!").ok).toBe(false);
    expect(validatePasswordStrength("NoDigitsHere!").ok).toBe(false);
    expect(validatePasswordStrength("NoSpecial123").ok).toBe(false);
  });

  it("hashes with random salt and verifies accurately", async () => {
    const hash1 = await hashPassword("StrongPass99@#");
    const hash2 = await hashPassword("StrongPass99@#");

    expect(hash1).toMatch(/^scrypt\$[0-9a-f]+\$[0-9a-f]+$/);
    expect(hash1).not.toBe(hash2);

    expect(await verifyPassword("StrongPass99@#", hash1)).toBe(true);
    expect(await verifyPassword("StrongPass99@#", hash2)).toBe(true);
    expect(await verifyPassword("WrongPass99@#", hash1)).toBe(false);
    expect(await verifyPassword("StrongPass99@#", "invalid-format")).toBe(false);
  });
});
