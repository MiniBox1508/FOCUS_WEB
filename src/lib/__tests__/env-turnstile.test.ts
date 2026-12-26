// @vitest-environment node

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getTurnstileSiteKey } from "@/lib/bot-protection";
import { readCleanEnv, stripOuterQuotes } from "@/lib/env";

describe("env helpers and Turnstile site key resolution", () => {
  const originalPublicKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  const originalServerKey = process.env.TURNSTILE_SITE_KEY;
  const originalCustom = process.env.TEST_CLEAN_ENV_VAR;

  beforeEach(() => {
    delete process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
    delete process.env.TURNSTILE_SITE_KEY;
    delete process.env.TEST_CLEAN_ENV_VAR;
  });

  afterEach(() => {
    if (originalPublicKey === undefined) {
      delete process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
    } else {
      process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = originalPublicKey;
    }
    if (originalServerKey === undefined) {
      delete process.env.TURNSTILE_SITE_KEY;
    } else {
      process.env.TURNSTILE_SITE_KEY = originalServerKey;
    }
    if (originalCustom === undefined) {
      delete process.env.TEST_CLEAN_ENV_VAR;
    } else {
      process.env.TEST_CLEAN_ENV_VAR = originalCustom;
    }
  });

  it("strips matching outer quotes and trims whitespace safely", () => {
    expect(stripOuterQuotes('  "0x4AAA_secret"  ')).toBe("0x4AAA_secret");
    expect(stripOuterQuotes(" 'single-quoted' ")).toBe("single-quoted");
    expect(stripOuterQuotes('"mismatched\'')).toBe('"mismatched\'');
    expect(stripOuterQuotes('  plain-value  ')).toBe("plain-value");
  });

  it("reads clean environment values with fallback", () => {
    expect(readCleanEnv("TEST_CLEAN_ENV_VAR", "fallback")).toBe("fallback");
    process.env.TEST_CLEAN_ENV_VAR = '  "  "  ';
    expect(readCleanEnv("TEST_CLEAN_ENV_VAR", "fallback")).toBe("fallback");
    process.env.TEST_CLEAN_ENV_VAR = ' "my-value" ';
    expect(readCleanEnv("TEST_CLEAN_ENV_VAR", "fallback")).toBe("my-value");
  });

  it("prefers NEXT_PUBLIC_TURNSTILE_SITE_KEY and falls back to TURNSTILE_SITE_KEY", () => {
    expect(getTurnstileSiteKey()).toBe("");

    process.env.TURNSTILE_SITE_KEY = '"0x4FALLBACK"';
    expect(getTurnstileSiteKey()).toBe("0x4FALLBACK");

    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = "  '0x4PRIMARY' ";
    expect(getTurnstileSiteKey()).toBe("0x4PRIMARY");
  });
});
