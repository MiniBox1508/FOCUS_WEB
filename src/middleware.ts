import { NextResponse, type NextRequest } from "next/server";
import { AUTH_COOKIE_NAME, verifyAuthToken } from "@/lib/jwt";

const AUTH_ENTRY_PATHS = [
  "/login",
  "/register",
  "/check-email",
  "/forgot-password",
  "/reset-password",
];

const USER_OR_GUEST_PATHS = ["/timer", "/wheel", "/stats"];

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value ?? "";
  const session = token ? await verifyAuthToken(token) : null;

  if (matchesPrefix(pathname, "/admin")) {
    if (!session) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("next", pathname);
      return NextResponse.redirect(loginUrl);
    }
    if (session.role !== "ADMIN") {
      return NextResponse.redirect(new URL("/timer", request.url));
    }
    return NextResponse.next();
  }

  if (
    pathname === "/" ||
    USER_OR_GUEST_PATHS.some((prefix) => matchesPrefix(pathname, prefix))
  ) {
    if (session?.role === "ADMIN") {
      return NextResponse.redirect(new URL("/admin", request.url));
    }
    return NextResponse.next();
  }

  if (AUTH_ENTRY_PATHS.some((prefix) => matchesPrefix(pathname, prefix))) {
    if (session) {
      return NextResponse.redirect(
        new URL(session.role === "ADMIN" ? "/admin" : "/timer", request.url),
      );
    }
    return NextResponse.next();
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/",
    "/admin/:path*",
    "/timer/:path*",
    "/wheel/:path*",
    "/stats/:path*",
    "/login",
    "/register",
    "/check-email",
    "/forgot-password",
    "/reset-password",
  ],
};
