// @vitest-environment node

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getAppBaseUrl } from "@/lib/tokens";

describe("getAppBaseUrl", () => {
  const originalAppUrl = process.env.APP_URL;
  const originalRenderUrl = process.env.RENDER_EXTERNAL_URL;

  beforeEach(() => {
    delete process.env.APP_URL;
    delete process.env.RENDER_EXTERNAL_URL;
  });

  afterEach(() => {
    if (originalAppUrl === undefined) {
      delete process.env.APP_URL;
    } else {
      process.env.APP_URL = originalAppUrl;
    }
    if (originalRenderUrl === undefined) {
      delete process.env.RENDER_EXTERNAL_URL;
    } else {
      process.env.RENDER_EXTERNAL_URL = originalRenderUrl;
    }
  });

  it("prefers APP_URL over RENDER_EXTERNAL_URL and request headers", () => {
    process.env.APP_URL = "https://custom.example.com///";
    process.env.RENDER_EXTERNAL_URL = "https://focus-app.onrender.com";
    const req = new Request("http://internal:3000/api/auth/register", {
      headers: {
        "x-forwarded-host": "proxy.example.com",
        "x-forwarded-proto": "https",
      },
    });
    expect(getAppBaseUrl(req)).toBe("https://custom.example.com");
  });

  it("falls back to RENDER_EXTERNAL_URL when APP_URL is unset", () => {
    process.env.RENDER_EXTERNAL_URL = "https://focus-app.onrender.com/";
    const req = new Request("http://internal:3000/api/auth/register");
    expect(getAppBaseUrl(req)).toBe("https://focus-app.onrender.com");
  });

  it("falls back to x-forwarded-proto and x-forwarded-host headers", () => {
    const req = new Request("http://0.0.0.0:10000/api/auth/register", {
      headers: {
        "x-forwarded-host": "my-focus.onrender.com, proxy.internal",
        "x-forwarded-proto": "https, http",
      },
    });
    expect(getAppBaseUrl(req)).toBe("https://my-focus.onrender.com");
  });

  it("defaults to https when x-forwarded-host is present without x-forwarded-proto", () => {
    const req = new Request("http://0.0.0.0:10000/api/auth/register", {
      headers: {
        "x-forwarded-host": "my-focus.onrender.com",
      },
    });
    expect(getAppBaseUrl(req)).toBe("https://my-focus.onrender.com");
  });
});
