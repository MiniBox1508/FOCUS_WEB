import { jwtVerify, SignJWT } from "jose";
import { readCleanEnv } from "./env";

export const AUTH_COOKIE_NAME = "focus_auth_token";
export const AUTH_TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export type AppUserRole = "ADMIN" | "USER";

export interface AuthTokenPayload {
  sub: string;
  username: string;
  email: string | null;
  role: AppUserRole;
  tv: number;
}

const DEV_FALLBACK_SECRET =
  "focus-app-local-dev-jwt-secret-change-in-production-32chars";

function getJwtSecretBytes(): Uint8Array {
  const configured = readCleanEnv("AUTH_JWT_SECRET");

  if (configured.length >= 32) {
    return new TextEncoder().encode(configured);
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "AUTH_JWT_SECRET must be set and at least 32 characters long in production",
    );
  }

  return new TextEncoder().encode(DEV_FALLBACK_SECRET);
}

export async function signAuthToken(
  payload: AuthTokenPayload,
): Promise<string> {
  const secret = getJwtSecretBytes();

  return new SignJWT({
    username: payload.username,
    email: payload.email,
    role: payload.role,
    tv: payload.tv,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.sub)
    .setIssuedAt()
    .setExpirationTime(`${AUTH_TOKEN_TTL_SECONDS}s`)
    .sign(secret);
}

export async function verifyAuthToken(
  token: string,
): Promise<AuthTokenPayload | null> {
  if (!token || token.trim() === "") {
    return null;
  }

  let secret: Uint8Array;
  try {
    secret = getJwtSecretBytes();
  } catch {
    return null;
  }

  try {
    const { payload } = await jwtVerify(token, secret, {
      algorithms: ["HS256"],
    });

    if (
      typeof payload.sub !== "string" ||
      payload.sub.trim() === "" ||
      typeof payload.username !== "string" ||
      (payload.role !== "ADMIN" && payload.role !== "USER") ||
      typeof payload.tv !== "number" ||
      !Number.isInteger(payload.tv)
    ) {
      return null;
    }

    const email =
      typeof payload.email === "string"
        ? payload.email
        : payload.email === null
          ? null
          : null;

    return {
      sub: payload.sub,
      username: payload.username,
      email,
      role: payload.role,
      tv: payload.tv,
    };
  } catch {
    return null;
  }
}
