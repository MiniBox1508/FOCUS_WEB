// @vitest-environment node

import fs from "node:fs";
import path from "node:path";
import {
  PhaseStatus,
  Prisma,
  SessionMode,
  SessionStatus,
  type FocusSession,
  type WheelOption,
} from "@prisma/client";
import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import {
  seedDefaultWheelOptions,
  type WheelOptionSeedClient,
} from "../../../prisma/seed-utils";

interface MockDbClient extends WheelOptionSeedClient {
  wheelOption: WheelOptionSeedClient["wheelOption"] & {
    create: (args: {
      data: Pick<WheelOption, "label" | "color"> &
        Partial<Pick<WheelOption, "isDefault" | "userId">>;
    }) => Promise<WheelOption>;
    findMany: () => Promise<WheelOption[]>;
    delete: (args: { where: { id: string } }) => Promise<WheelOption>;
  };
  focusSession: {
    create: (args: {
      data: Omit<FocusSession, "id" | "userId" | "createdAt" | "updatedAt"> &
        Partial<Pick<FocusSession, "id" | "userId" | "createdAt" | "updatedAt">>;
    }) => Promise<FocusSession>;
    findMany: (args?: {
      where?: { status?: SessionStatus; mode?: SessionMode };
    }) => Promise<FocusSession[]>;
  };
}

function createInMemoryMockDb(): MockDbClient {
  const wheelOptionsById = new Map<string, WheelOption>();
  const wheelOptionsByLabel = new Map<string, WheelOption>();
  const focusSessionsById = new Map<string, FocusSession>();
  let optionSeq = 1;
  let sessionSeq = 1;

  return {
    wheelOption: {
      async findFirst({ where }) {
        const key = `${where.userId ?? "null"}::${where.label}`;
        return wheelOptionsByLabel.get(key) ?? null;
      },
      async create({ data }) {
        const key = `${data.userId ?? "null"}::${data.label}`;
        if (wheelOptionsByLabel.has(key)) {
          throw new Error(`Duplicate label: ${data.label}`);
        }
        const row: WheelOption = {
          id: `mock-opt-${optionSeq++}`,
          userId: data.userId ?? null,
          label: data.label,
          color: data.color,
          isDefault: data.isDefault ?? false,
          createdAt: new Date("2026-12-25T14:05:00.000Z"),
        };
        wheelOptionsById.set(row.id, row);
        wheelOptionsByLabel.set(key, row);
        return row;
      },
      async findMany() {
        return Array.from(wheelOptionsById.values());
      },
      async delete({ where }) {
        const existing = wheelOptionsById.get(where.id);
        if (!existing) {
          throw new Error(`WheelOption not found: ${where.id}`);
        }
        wheelOptionsById.delete(existing.id);
        wheelOptionsByLabel.delete(
          `${existing.userId ?? "null"}::${existing.label}`,
        );
        return existing;
      },
    },
    focusSession: {
      async create({ data }) {
        const now = new Date("2026-12-25T14:10:00.000Z");
        const row: FocusSession = {
          id: data.id ?? `mock-session-${sessionSeq++}`,
          userId: data.userId ?? null,
          mode: data.mode,
          status: data.status,
          focusDurationSec: data.focusDurationSec,
          focusElapsedSec: data.focusElapsedSec,
          focusStatus: data.focusStatus,
          focusProgressPct: data.focusProgressPct,
          relaxDurationSec: data.relaxDurationSec,
          relaxElapsedSec: data.relaxElapsedSec,
          relaxStatus: data.relaxStatus,
          relaxProgressPct: data.relaxProgressPct,
          startedAt: data.startedAt,
          endedAt: data.endedAt,
          batchId: data.batchId ?? null,
          batchOrder: data.batchOrder ?? null,
          batchSize: data.batchSize ?? null,
          createdAt: data.createdAt ?? now,
          updatedAt: data.updatedAt ?? now,
        };
        focusSessionsById.set(row.id, row);
        return row;
      },
      async findMany(args) {
        const rows = Array.from(focusSessionsById.values());
        if (!args?.where) {
          return rows;
        }
        return rows.filter((row) => {
          if (args.where?.status && row.status !== args.where.status) {
            return false;
          }
          if (args.where?.mode && row.mode !== args.where.mode) {
            return false;
          }
          return true;
        });
      },
    },
  };
}

describe("Prisma singleton, schema contract, mock DB CRUD, and migration SQL", () => {
  it("exports a cached Prisma Client singleton with expected model delegates", () => {
    expect(prisma).toBeDefined();
    expect(prisma.focusSession).toBeDefined();
    expect(prisma.wheelOption).toBeDefined();
    expect((globalThis as { prisma?: unknown }).prisma).toBe(prisma);
  });

  it("defines expected enums and models in generated Prisma metadata", () => {
    expect(Object.values(SessionMode)).toEqual([
      "FOCUS_ONLY",
      "RELAX_ONLY",
      "BOTH",
    ]);
    expect(Object.values(SessionStatus)).toEqual([
      "IN_PROGRESS",
      "COMPLETED",
      "INCOMPLETE",
    ]);
    expect(Object.values(PhaseStatus)).toEqual([
      "NOT_APPLICABLE",
      "PENDING",
      "IN_PROGRESS",
      "COMPLETED",
      "INCOMPLETE",
    ]);

    const focusSessionModel = Prisma.dmmf.datamodel.models.find(
      (model) => model.name === "FocusSession",
    );
    expect(focusSessionModel).toBeDefined();
    expect(focusSessionModel?.dbName).toBe("focus_sessions");
    expect(focusSessionModel?.fields.map((field) => field.name)).toEqual([
      "id",
      "userId",
      "user",
      "mode",
      "status",
      "focusDurationSec",
      "focusElapsedSec",
      "focusStatus",
      "focusProgressPct",
      "relaxDurationSec",
      "relaxElapsedSec",
      "relaxStatus",
      "relaxProgressPct",
      "startedAt",
      "endedAt",
      "batchId",
      "batchOrder",
      "batchSize",
      "createdAt",
      "updatedAt",
    ]);

    const wheelOptionModel = Prisma.dmmf.datamodel.models.find(
      (model) => model.name === "WheelOption",
    );
    expect(wheelOptionModel).toBeDefined();
    expect(wheelOptionModel?.dbName).toBe("wheel_options");
    expect(wheelOptionModel?.fields.map((field) => field.name)).toEqual([
      "id",
      "userId",
      "user",
      "label",
      "color",
      "isDefault",
      "createdAt",
    ]);

    expect(wheelOptionModel?.uniqueFields).toEqual([["userId", "label"]]);

    const userModel = Prisma.dmmf.datamodel.models.find(
      (model) => model.name === "User",
    );
    expect(userModel).toBeDefined();
    expect(userModel?.dbName).toBe("users");

    const authTokenModel = Prisma.dmmf.datamodel.models.find(
      (model) => model.name === "AuthToken",
    );
    expect(authTokenModel).toBeDefined();
    expect(authTokenModel?.dbName).toBe("auth_tokens");

    const rateLimitModel = Prisma.dmmf.datamodel.models.find(
      (model) => model.name === "AuthRateLimit",
    );
    expect(rateLimitModel).toBeDefined();
    expect(rateLimitModel?.dbName).toBe("auth_rate_limits");
  });

  it("supports idempotent seeding plus create/delete CRUD for mock wheel options", async () => {
    const db = createInMemoryMockDb();

    await seedDefaultWheelOptions(db);
    expect(await db.wheelOption.findMany()).toHaveLength(3);

    // Re-running seed twice must not create duplicates
    await seedDefaultWheelOptions(db);
    await seedDefaultWheelOptions(db);

    const seededOptions = await db.wheelOption.findMany();
    expect(seededOptions).toHaveLength(3);
    expect(seededOptions.map((option) => option.label)).toEqual([
      "Uống cà phê",
      "Gọi điện về nhà",
      "Nhắn tin với bạn bè",
    ]);

    // Add a 4th custom option and delete it
    const customOption = await db.wheelOption.create({
      data: { label: "Đi dạo 10 phút", color: "#ec4899" },
    });
    expect(customOption.isDefault).toBe(false);
    expect(await db.wheelOption.findMany()).toHaveLength(4);

    await expect(
      db.wheelOption.create({
        data: { label: "Đi dạo 10 phút", color: "#000000" },
      }),
    ).rejects.toThrow("Duplicate label");

    await db.wheelOption.delete({ where: { id: customOption.id } });
    expect(await db.wheelOption.findMany()).toHaveLength(3);
  });

  it("creates and queries mock FocusSession records across all 3 modes", async () => {
    const db = createInMemoryMockDb();

    await db.focusSession.create({
      data: {
        mode: SessionMode.FOCUS_ONLY,
        status: SessionStatus.COMPLETED,
        focusDurationSec: 1500,
        focusElapsedSec: 1500,
        focusStatus: PhaseStatus.COMPLETED,
        focusProgressPct: 100,
        relaxDurationSec: 0,
        relaxElapsedSec: 0,
        relaxStatus: PhaseStatus.NOT_APPLICABLE,
        relaxProgressPct: 0,
        startedAt: new Date("2026-12-25T08:00:00.000Z"),
        endedAt: new Date("2026-12-25T08:25:00.000Z"),
        batchId: null,
        batchOrder: null,
        batchSize: null,
      },
    });

    await db.focusSession.create({
      data: {
        mode: SessionMode.RELAX_ONLY,
        status: SessionStatus.INCOMPLETE,
        focusDurationSec: 0,
        focusElapsedSec: 0,
        focusStatus: PhaseStatus.NOT_APPLICABLE,
        focusProgressPct: 0,
        relaxDurationSec: 600,
        relaxElapsedSec: 300,
        relaxStatus: PhaseStatus.INCOMPLETE,
        relaxProgressPct: 50,
        startedAt: new Date("2026-12-25T09:00:00.000Z"),
        endedAt: new Date("2026-12-25T09:05:00.000Z"),
        batchId: "batch-1",
        batchOrder: 1,
        batchSize: 2,
      },
    });

    await db.focusSession.create({
      data: {
        mode: SessionMode.BOTH,
        status: SessionStatus.INCOMPLETE,
        focusDurationSec: 1800,
        focusElapsedSec: 1800,
        focusStatus: PhaseStatus.COMPLETED,
        focusProgressPct: 100,
        relaxDurationSec: 300,
        relaxElapsedSec: 180,
        relaxStatus: PhaseStatus.INCOMPLETE,
        relaxProgressPct: 60,
        startedAt: new Date("2026-12-25T10:00:00.000Z"),
        endedAt: new Date("2026-12-25T10:33:00.000Z"),
        batchId: "batch-1",
        batchOrder: 2,
        batchSize: 2,
      },
    });

    const allSessions = await db.focusSession.findMany();
    expect(allSessions).toHaveLength(3);

    const completedSessions = await db.focusSession.findMany({
      where: { status: SessionStatus.COMPLETED },
    });
    expect(completedSessions).toHaveLength(1);
    expect(completedSessions[0]?.mode).toBe(SessionMode.FOCUS_ONLY);

    const incompleteBoth = await db.focusSession.findMany({
      where: { mode: SessionMode.BOTH, status: SessionStatus.INCOMPLETE },
    });
    expect(incompleteBoth).toHaveLength(1);
    expect(incompleteBoth[0]).toMatchObject({
      focusStatus: PhaseStatus.COMPLETED,
      focusProgressPct: 100,
      relaxStatus: PhaseStatus.INCOMPLETE,
      relaxProgressPct: 60,
      status: SessionStatus.INCOMPLETE,
    });
  });

  it("contains valid offline PostgreSQL migration SQL and lock metadata", () => {
    const migrationsDir = path.resolve(process.cwd(), "prisma", "migrations");
    const lockContent = fs.readFileSync(
      path.join(migrationsDir, "migration_lock.toml"),
      "utf8",
    );
    const sqlContent = fs.readFileSync(
      path.join(migrationsDir, "20261225000000_init", "migration.sql"),
      "utf8",
    );

    expect(lockContent).toContain('provider = "postgresql"');
    expect(sqlContent).toContain('CREATE TYPE "SessionMode"');
    expect(sqlContent).toContain('CREATE TYPE "SessionStatus"');
    expect(sqlContent).toContain('CREATE TYPE "PhaseStatus"');
    expect(sqlContent).toContain('CREATE TABLE "focus_sessions"');
    expect(sqlContent).toContain('CREATE TABLE "wheel_options"');
    expect(sqlContent).toContain('CREATE INDEX "focus_sessions_started_at_idx"');
    expect(sqlContent).toContain('CREATE INDEX "focus_sessions_status_idx"');
    expect(sqlContent).toContain('CREATE UNIQUE INDEX "wheel_options_label_key"');
    expect(sqlContent).not.toContain("warn The configuration property");

    const batchSqlContent = fs.readFileSync(
      path.join(
        migrationsDir,
        "20261227000000_add_session_batch_fields",
        "migration.sql",
      ),
      "utf8",
    );
    expect(batchSqlContent).toContain('ADD COLUMN "batch_id" TEXT');
    expect(batchSqlContent).toContain('ADD COLUMN "batch_order" INTEGER');
    expect(batchSqlContent).toContain('ADD COLUMN "batch_size" INTEGER');
    expect(batchSqlContent).toContain(
      'CREATE INDEX "focus_sessions_batch_id_batch_order_idx"',
    );
  });
});
