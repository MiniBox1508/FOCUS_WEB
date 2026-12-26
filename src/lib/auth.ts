import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { prisma } from "./prisma";
import {
  AUTH_COOKIE_NAME,
  AUTH_TOKEN_TTL_SECONDS,
  verifyAuthToken,
  type AppUserRole,
} from "./jwt";

export interface AuthenticatedUser {
  id: string;
  username: string;
  email: string | null;
  role: AppUserRole;
}

export async function getCurrentUser(): Promise<AuthenticatedUser | null> {
  let token: string | undefined;
  try {
    const cookieStore = await cookies();
    token = cookieStore.get(AUTH_COOKIE_NAME)?.value;
  } catch {
    return null;
  }

  if (!token) {
    return null;
  }

  const payload = await verifyAuthToken(token);
  if (!payload) {
    return null;
  }

  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    select: {
      id: true,
      username: true,
      email: true,
      role: true,
      emailVerifiedAt: true,
      tokenVersion: true,
    },
  });

  if (!user) {
    return null;
  }

  if (user.tokenVersion !== payload.tv) {
    return null;
  }

  if (user.role === "USER" && !user.emailVerifiedAt) {
    return null;
  }

  return {
    id: user.id,
    username: user.username,
    email: user.email,
    role: user.role,
  };
}

export type RequireAuthResult =
  | { ok: true; user: AuthenticatedUser }
  | { ok: false; response: NextResponse };

export async function requireAuth(options?: {
  roles?: readonly AppUserRole[];
}): Promise<RequireAuthResult> {
  const user = await getCurrentUser();
  if (!user) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Vui lòng đăng nhập để thực hiện thao tác này" },
        { status: 401 },
      ),
    };
  }

  if (options?.roles && !options.roles.includes(user.role)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Bạn không có quyền truy cập tài nguyên này" },
        { status: 403 },
      ),
    };
  }

  return { ok: true, user };
}

export function setAuthCookie(response: NextResponse, token: string): void {
  response.cookies.set(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: AUTH_TOKEN_TTL_SECONDS,
  });
}

export function clearAuthCookie(response: NextResponse): void {
  response.cookies.set(AUTH_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}
