import { NextResponse } from "next/server";
import { aggregateAdminOverview } from "@/lib/admin-stats";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const auth = await requireAuth({ roles: ["ADMIN"] });
  if (!auth.ok) {
    return auth.response;
  }

  const users = await prisma.user.findMany({
    where: { role: "USER" },
    select: {
      id: true,
      username: true,
      email: true,
      emailVerifiedAt: true,
      createdAt: true,
      sessions: {
        select: {
          status: true,
          focusElapsedSec: true,
          relaxElapsedSec: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  const payload = aggregateAdminOverview(users);
  return NextResponse.json(payload);
}
