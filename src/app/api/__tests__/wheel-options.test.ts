// @vitest-environment node

import type { WheelOption } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { optionsStore, resetSeq, mockPrisma, mockRequireAuth } = vi.hoisted(() => {
  const store = new Map<string, WheelOption>();
  let counter = 1;
  const requireAuth = vi.fn(async () => ({
    ok: true as const,
    user: {
      id: "user-1",
      username: "user1@gmail.com",
      email: "user1@gmail.com",
      role: "USER" as const,
    },
  }));

  const prisma = {
    wheelOption: {
      findMany: vi.fn(async (args?: { where?: { userId?: string } }) => {
        let rows = Array.from(store.values());
        if (args?.where?.userId) {
          rows = rows.filter((row) => row.userId === args.where?.userId);
        }
        return rows.sort(
          (a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
        );
      }),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        return store.get(where.id) ?? null;
      }),
      count: vi.fn(async (args?: { where?: { userId?: string } }) => {
        if (!args?.where?.userId) {
          return store.size;
        }
        return Array.from(store.values()).filter(
          (row) => row.userId === args.where?.userId,
        ).length;
      }),
      upsert: vi.fn(
        async ({
          where,
          create,
        }: {
          where: { userId_label: { userId: string; label: string } };
          create: Pick<WheelOption, "userId" | "label" | "color" | "isDefault">;
        }) => {
          const existing = Array.from(store.values()).find(
            (r) =>
              r.userId === where.userId_label.userId &&
              r.label === where.userId_label.label,
          );
          if (existing) return existing;
          const row: WheelOption = {
            id: `opt-${counter++}`,
            userId: create.userId,
            label: create.label,
            color: create.color,
            isDefault: create.isDefault,
            createdAt: new Date(Date.UTC(2026, 11, 25, 10, counter)),
          };
          store.set(row.id, row);
          return row;
        },
      ),
      create: vi.fn(
        async ({
          data,
        }: {
          data: Pick<WheelOption, "userId" | "label" | "color" | "isDefault">;
        }) => {
          const row: WheelOption = {
            id: `opt-${counter++}`,
            userId: data.userId,
            label: data.label,
            color: data.color,
            isDefault: data.isDefault,
            createdAt: new Date(Date.UTC(2026, 11, 25, 10, counter)),
          };
          store.set(row.id, row);
          return row;
        },
      ),
      delete: vi.fn(async ({ where }: { where: { id: string } }) => {
        const existing = store.get(where.id);
        if (!existing) {
          throw new Error("Not found");
        }
        store.delete(where.id);
        return existing;
      }),
    },
  };

  return {
    optionsStore: store,
    resetSeq: () => {
      counter = 1;
    },
    mockPrisma: prisma,
    mockRequireAuth: requireAuth,
  };
});

vi.mock("@/lib/prisma", () => ({
  prisma: mockPrisma,
}));

vi.mock("@/lib/auth", () => ({
  requireAuth: mockRequireAuth,
}));

import { GET as listOptions, POST as createOption } from "@/app/api/wheel-options/route";
import { DELETE as deleteOption } from "@/app/api/wheel-options/[id]/route";

describe("wheel-options API routes", () => {
  beforeEach(() => {
    optionsStore.clear();
    resetSeq();
    vi.clearAllMocks();
  });

  it("lists, creates with auto-color, validates input, and blocks duplicates", async () => {
    // Empty/whitespace label -> 400
    const emptyRes = await createOption(
      new Request("http://localhost/api/wheel-options", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: "   " }),
      }),
    );
    expect(emptyRes.status).toBe(400);

    // Invalid hex color -> 400
    const badColorRes = await createOption(
      new Request("http://localhost/api/wheel-options", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: "Đọc sách", color: "blue" }),
      }),
    );
    expect(badColorRes.status).toBe(400);

    // Valid create without explicit color
    const createRes1 = await createOption(
      new Request("http://localhost/api/wheel-options", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: "Uống cà phê" }),
      }),
    );
    expect(createRes1.status).toBe(201);
    const body1 = await createRes1.json();
    expect(body1.option).toMatchObject({
      label: "Uống cà phê",
      isDefault: false,
    });
    expect(body1.option.color).toMatch(/^#[0-9a-fA-F]{6}$/);

    // Case-insensitive duplicate -> 409
    const dupRes = await createOption(
      new Request("http://localhost/api/wheel-options", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: "uống cà phê" }),
      }),
    );
    expect(dupRes.status).toBe(409);

    // Second option gets a different auto-selected color
    const createRes2 = await createOption(
      new Request("http://localhost/api/wheel-options", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: "Đi dạo" }),
      }),
    );
    expect(createRes2.status).toBe(201);
    const body2 = await createRes2.json();
    expect(body2.option.color).not.toBe(body1.option.color);

    const listRes = await listOptions();
    expect(listRes.status).toBe(200);
    const listBody = await listRes.json();
    expect(listBody.options).toHaveLength(2);
  });

  it("prevents deleting the last remaining option and returns 404 for unknown IDs", async () => {
    const missingRes = await deleteOption(
      new Request("http://localhost/api/wheel-options/missing", {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: "missing" }) },
    );
    expect(missingRes.status).toBe(404);

    const opt1 = (
      await (
        await createOption(
          new Request("http://localhost/api/wheel-options", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ label: "Mục 1" }),
          }),
        )
      ).json()
    ).option;
    const opt2 = (
      await (
        await createOption(
          new Request("http://localhost/api/wheel-options", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ label: "Mục 2" }),
          }),
        )
      ).json()
    ).option;

    // Deleting when 2 options exist succeeds
    const del1Res = await deleteOption(
      new Request(`http://localhost/api/wheel-options/${opt1.id}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: opt1.id }) },
    );
    expect(del1Res.status).toBe(200);

    // Deleting the last remaining option is blocked with 400
    const delLastRes = await deleteOption(
      new Request(`http://localhost/api/wheel-options/${opt2.id}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: opt2.id }) },
    );
    expect(delLastRes.status).toBe(400);
    expect(optionsStore.size).toBe(1);
  });
});
