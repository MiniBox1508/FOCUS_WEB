// @vitest-environment node

import type { WheelOption } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { optionsStore, resetSeq, mockPrisma } = vi.hoisted(() => {
  const store = new Map<string, WheelOption>();
  let counter = 1;

  const prisma = {
    wheelOption: {
      findMany: vi.fn(async () => {
        return Array.from(store.values()).sort(
          (a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
        );
      }),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        return store.get(where.id) ?? null;
      }),
      count: vi.fn(async () => store.size),
      create: vi.fn(
        async ({
          data,
        }: {
          data: Pick<WheelOption, "label" | "color" | "isDefault">;
        }) => {
          const row: WheelOption = {
            id: `opt-${counter++}`,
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
  };
});

vi.mock("@/lib/prisma", () => ({
  prisma: mockPrisma,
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
