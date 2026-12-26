// @vitest-environment node

import { describe, expect, it } from "vitest";
import { verifyPassword } from "@/lib/password";
import {
  DEFAULT_WHEEL_OPTIONS,
  seedAdminAccount,
  seedDefaultWheelOptions,
  seedDefaultWheelOptionsForUser,
  type AdminSeedClient,
  type DefaultWheelOption,
  type WheelOptionSeedClient,
  type WheelOptionUserUpsertClient,
} from "../../../prisma/seed-utils";

interface FakeWheelOptionRow extends DefaultWheelOption {
  id: string;
  userId: string | null;
}

function createFakeWheelClient() {
  const rows: FakeWheelOptionRow[] = [];
  let nextId = 1;

  const client: WheelOptionSeedClient & WheelOptionUserUpsertClient = {
    wheelOption: {
      async findFirst({ where }) {
        return (
          rows.find(
            (row) => row.userId === where.userId && row.label === where.label,
          ) ?? null
        );
      },
      async create({ data }) {
        const created: FakeWheelOptionRow = {
          id: `opt-${nextId++}`,
          ...data,
        };
        rows.push(created);
        return created;
      },
      async upsert({ where, create }) {
        const existing = rows.find(
          (row) =>
            row.userId === where.userId_label.userId &&
            row.label === where.userId_label.label,
        );
        if (existing) {
          return existing;
        }
        const created: FakeWheelOptionRow = {
          id: `opt-${nextId++}`,
          ...create,
        };
        rows.push(created);
        return created;
      },
    },
  };

  return { client, rows };
}

describe("seed utilities", () => {
  it("defines the 3 required default Vietnamese wheel options with valid hex colors", () => {
    expect(DEFAULT_WHEEL_OPTIONS).toHaveLength(3);
    expect(DEFAULT_WHEEL_OPTIONS.map((option) => option.label)).toEqual([
      "Uống cà phê",
      "Gọi điện về nhà",
      "Nhắn tin với bạn bè",
    ]);

    for (const option of DEFAULT_WHEEL_OPTIONS) {
      expect(option.isDefault).toBe(true);
      expect(option.color).toMatch(/^#[0-9a-fA-F]{6}$/);
    }
  });

  it("inserts the 3 default global options idempotently", async () => {
    const { client, rows } = createFakeWheelClient();

    await seedDefaultWheelOptions(client);
    expect(rows).toHaveLength(3);
    expect(rows.every((row) => row.userId === null)).toBe(true);

    const firstIds = rows.map((row) => row.id);
    rows[0].color = "#000000";

    await seedDefaultWheelOptions(client);
    await seedDefaultWheelOptions(client);

    expect(rows).toHaveLength(3);
    expect(rows.map((row) => row.id)).toEqual(firstIds);
    expect(rows[0].color).toBe("#000000");
  });

  it("inserts isolated default wheel options per user idempotently", async () => {
    const { client, rows } = createFakeWheelClient();

    await seedDefaultWheelOptionsForUser(client, "user-1");
    await seedDefaultWheelOptionsForUser(client, "user-2");
    await seedDefaultWheelOptionsForUser(client, "user-1");

    expect(rows).toHaveLength(6);
    expect(rows.filter((r) => r.userId === "user-1")).toHaveLength(3);
    expect(rows.filter((r) => r.userId === "user-2")).toHaveLength(3);
  });

  it("seeds an admin account with hashed password", async () => {
    const users = new Map<
      string,
      { username: string; passwordHash: string; role: string; emailVerifiedAt: Date }
    >();

    const adminClient: AdminSeedClient = {
      user: {
        async upsert({ where, create, update }) {
          const existing = users.get(where.username);
          const next = existing
            ? { ...existing, ...update }
            : {
                username: create.username,
                passwordHash: create.passwordHash,
                role: create.role,
                emailVerifiedAt: create.emailVerifiedAt,
              };
          users.set(where.username, next);
          return next;
        },
      },
    };

    await seedAdminAccount(adminClient, {
      username: "ImNotHung",
      password: "TestAdminPassword1!@",
    });

    const saved = users.get("imnothung");
    expect(saved).toBeDefined();
    expect(saved?.role).toBe("ADMIN");
    expect(saved?.emailVerifiedAt).toBeInstanceOf(Date);
    expect(saved?.passwordHash).not.toBe("TestAdminPassword1!@");
    expect(
      await verifyPassword("TestAdminPassword1!@", saved?.passwordHash ?? ""),
    ).toBe(true);
  });
});
