// @vitest-environment node

import { afterEach, describe, expect, it } from "vitest";
import { signAuthToken, verifyAuthToken } from "@/lib/jwt";

const ORIGINAL_SECRET = process.env.AUTH_JWT_SECRET;

describe("jwt utilities", () => {
  afterEach(() => {
    if (ORIGINAL_SECRET === undefined) {
      delete process.env.AUTH_JWT_SECRET;
    } else {
      process.env.AUTH_JWT_SECRET = ORIGINAL_SECRET;
    }
  });

  it("signs and verifies a valid auth token payload", async () => {
    process.env.AUTH_JWT_SECRET =
      "unit-test-jwt-secret-key-at-least-32-characters-long";

    const token = await signAuthToken({
      sub: "user-123",
      username: "alice@gmail.com",
      email: "alice@gmail.com",
      role: "USER",
      tv: 2,
    });

    const verified = await verifyAuthToken(token);
    expect(verified).toEqual({
      sub: "user-123",
      username: "alice@gmail.com",
      email: "alice@gmail.com",
      role: "USER",
      tv: 2,
    });
  });

  it("returns null for tampered or invalid tokens", async () => {
    process.env.AUTH_JWT_SECRET =
      "unit-test-jwt-secret-key-at-least-32-characters-long";

    expect(await verifyAuthToken("")).toBeNull();
    expect(await verifyAuthToken("not-a-jwt")).toBeNull();

    const token = await signAuthToken({
      sub: "admin-1",
      username: "imnothung",
      email: null,
      role: "ADMIN",
      tv: 0,
    });
    const tampered = `${token.slice(0, -2)}xx`;
    expect(await verifyAuthToken(tampered)).toBeNull();
  });
});
