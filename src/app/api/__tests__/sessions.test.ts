// @vitest-environment node

import type { FocusSession } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { sessionsStore, getNextSeq, resetSeq, mockPrisma, mockRequireAuth } =
  vi.hoisted(() => {
    const store = new Map<string, FocusSession>();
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
    focusSession: {
      create: vi.fn(
        async ({
          data,
        }: {
          data: Omit<FocusSession, "id" | "createdAt" | "updatedAt">;
        }) => {
          const now = new Date("2026-12-25T10:00:00.000Z");
          const row: FocusSession = {
            id: `session-${counter++}`,
            ...data,
            createdAt: now,
            updatedAt: now,
          };
          store.set(row.id, row);
          return row;
        },
      ),
      findMany: vi.fn(
        async (args?: {
          where?: {
            userId?: string;
            status?: FocusSession["status"];
            mode?: FocusSession["mode"];
            batchId?: string;
          };
          orderBy?: {
            startedAt?: "asc" | "desc";
            batchOrder?: "asc" | "desc";
          };
          take?: number;
        }) => {
          let rows = Array.from(store.values());
          if (args?.where?.userId) {
            rows = rows.filter((row) => row.userId === args.where?.userId);
          }
          if (args?.where?.status) {
            rows = rows.filter((row) => row.status === args.where?.status);
          }
          if (args?.where?.mode) {
            rows = rows.filter((row) => row.mode === args.where?.mode);
          }
          if (args?.where?.batchId) {
            rows = rows.filter((row) => row.batchId === args.where?.batchId);
          }
          if (args?.orderBy?.batchOrder === "asc") {
            rows.sort((a, b) => (a.batchOrder ?? 0) - (b.batchOrder ?? 0));
          } else if (args?.orderBy?.startedAt === "desc") {
            rows.sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());
          }
          if (typeof args?.take === "number") {
            rows = rows.slice(0, args.take);
          }
          return rows;
        },
      ),
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        return store.get(where.id) ?? null;
      }),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Partial<FocusSession>;
        }) => {
          const existing = store.get(where.id);
          if (!existing) {
            throw new Error("Record not found");
          }
          const updated: FocusSession = {
            ...existing,
            ...data,
            updatedAt: new Date("2026-12-25T10:15:00.000Z"),
          };
          store.set(where.id, updated);
          return updated;
        },
      ),
    },
  };

  return {
    sessionsStore: store,
    getNextSeq: () => counter,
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

import { GET as listSessions, POST as createSession } from "@/app/api/sessions/route";
import { GET as getSession, PATCH as patchSession } from "@/app/api/sessions/[id]/route";
import { POST as interruptSession } from "@/app/api/sessions/[id]/interrupt/route";

describe("sessions API routes", () => {
  beforeEach(() => {
    sessionsStore.clear();
    resetSeq();
    void getNextSeq;
    vi.clearAllMocks();
    mockRequireAuth.mockResolvedValue({
      ok: true,
      user: {
        id: "user-1",
        username: "user1@gmail.com",
        email: "user1@gmail.com",
        role: "USER",
      },
    });
  });

  it("creates and lists sessions across modes with validation", async () => {
    // Missing required focus duration
    const badReq = new Request("http://localhost/api/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "FOCUS_ONLY", focusDurationSec: 0 }),
    });
    const badRes = await createSession(badReq);
    expect(badRes.status).toBe(400);

    // Valid BOTH session
    const createReq = new Request("http://localhost/api/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "BOTH",
        focusDurationSec: 1800,
        relaxDurationSec: 300,
      }),
    });
    const createRes = await createSession(createReq);
    expect(createRes.status).toBe(201);
    const createdBody = await createRes.json();
    expect(createdBody.session).toMatchObject({
      mode: "BOTH",
      status: "IN_PROGRESS",
      focusDurationSec: 1800,
      focusStatus: "IN_PROGRESS",
      relaxDurationSec: 300,
      relaxStatus: "PENDING",
    });

    // Valid RELAX_ONLY session
    const relaxReq = new Request("http://localhost/api/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "RELAX_ONLY",
        focusDurationSec: 999,
        relaxDurationSec: 600,
      }),
    });
    const relaxRes = await createSession(relaxReq);
    expect(relaxRes.status).toBe(201);
    const relaxBody = await relaxRes.json();
    expect(relaxBody.session).toMatchObject({
      mode: "RELAX_ONLY",
      focusDurationSec: 0,
      focusStatus: "NOT_APPLICABLE",
      relaxDurationSec: 600,
      relaxStatus: "IN_PROGRESS",
    });

    // List all
    const listRes = await listSessions(new Request("http://localhost/api/sessions"));
    expect(listRes.status).toBe(200);
    const listBody = await listRes.json();
    expect(listBody.sessions).toHaveLength(2);

    // Invalid query param
    const invalidListRes = await listSessions(
      new Request("http://localhost/api/sessions?status=INVALID"),
    );
    expect(invalidListRes.status).toBe(400);
  });

  it("updates session progress via PATCH and completes session", async () => {
    const created = await (
      await createSession(
        new Request("http://localhost/api/sessions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: "BOTH",
            focusDurationSec: 1800,
            relaxDurationSec: 300,
          }),
        }),
      )
    ).json();
    const id = created.session.id as string;

    // Missing ID -> 404
    const notFoundRes = await getSession(
      new Request("http://localhost/api/sessions/missing"),
      { params: Promise.resolve({ id: "missing" }) },
    );
    expect(notFoundRes.status).toBe(404);

    // Focus done -> transitions to relax IN_PROGRESS
    const patchRes = await patchSession(
      new Request(`http://localhost/api/sessions/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ focusElapsedSec: 1800 }),
      }),
      { params: Promise.resolve({ id }) },
    );
    expect(patchRes.status).toBe(200);
    const patchedBody = await patchRes.json();
    expect(patchedBody.session).toMatchObject({
      status: "IN_PROGRESS",
      focusStatus: "COMPLETED",
      focusProgressPct: 100,
      relaxStatus: "IN_PROGRESS",
      relaxProgressPct: 0,
      endedAt: null,
    });

    // Finalize COMPLETED
    const completeRes = await patchSession(
      new Request(`http://localhost/api/sessions/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "COMPLETED", relaxElapsedSec: 300 }),
      }),
      { params: Promise.resolve({ id }) },
    );
    expect(completeRes.status).toBe(200);
    const completedBody = await completeRes.json();
    expect(completedBody.session.status).toBe("COMPLETED");
    expect(completedBody.session.relaxStatus).toBe("COMPLETED");
    expect(completedBody.session.relaxProgressPct).toBe(100);
    expect(completedBody.session.endedAt).not.toBeNull();
  });

  it("handles interrupt endpoint with text/plain beacon body, empty body, and completed guard", async () => {
    const createdBoth = await (
      await createSession(
        new Request("http://localhost/api/sessions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: "BOTH",
            focusDurationSec: 1800,
            relaxDurationSec: 600,
          }),
        }),
      )
    ).json();
    const id = createdBoth.session.id as string;

    // Simulate navigator.sendBeacon sending text/plain JSON string
    const interruptRes = await interruptSession(
      new Request(`http://localhost/api/sessions/${id}/interrupt`, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=UTF-8" },
        body: JSON.stringify({ focusElapsedSec: 1800, relaxElapsedSec: 150 }),
      }),
      { params: Promise.resolve({ id }) },
    );
    expect(interruptRes.status).toBe(200);
    const interruptBody = await interruptRes.json();
    expect(interruptBody.session).toMatchObject({
      status: "INCOMPLETE",
      focusStatus: "COMPLETED",
      focusProgressPct: 100,
      relaxStatus: "INCOMPLETE",
      relaxProgressPct: 25,
    });
    expect(interruptBody.session.endedAt).not.toBeNull();

    // Empty body interrupt on another session
    const createdFocus = await (
      await createSession(
        new Request("http://localhost/api/sessions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: "FOCUS_ONLY",
            focusDurationSec: 1500,
          }),
        }),
      )
    ).json();
    const emptyInterruptRes = await interruptSession(
      new Request(`http://localhost/api/sessions/${createdFocus.session.id}/interrupt`, {
        method: "POST",
      }),
      { params: Promise.resolve({ id: createdFocus.session.id }) },
    );
    expect(emptyInterruptRes.status).toBe(200);
    const emptyInterruptBody = await emptyInterruptRes.json();
    expect(emptyInterruptBody.session.status).toBe("INCOMPLETE");
    expect(emptyInterruptBody.session.focusProgressPct).toBe(0);

    // Completed session must not be downgraded by interrupt
    await patchSession(
      new Request(`http://localhost/api/sessions/${createdFocus.session.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "COMPLETED" }),
      }),
      { params: Promise.resolve({ id: createdFocus.session.id }) },
    );
    const guardedRes = await interruptSession(
      new Request(`http://localhost/api/sessions/${createdFocus.session.id}/interrupt`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ focusElapsedSec: 100 }),
      }),
      { params: Promise.resolve({ id: createdFocus.session.id }) },
    );
    expect(guardedRes.status).toBe(200);
    const guardedBody = await guardedRes.json();
    expect(guardedBody.session.status).toBe("COMPLETED");
  });

  it("validates batch fields on POST and filters/orders by batchId on GET", async () => {
    // Missing batchSize/batchOrder -> 400
    const partialBatchRes = await createSession(
      new Request("http://localhost/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "FOCUS_ONLY",
          focusDurationSec: 1500,
          batchId: "batch-abc",
        }),
      }),
    );
    expect(partialBatchRes.status).toBe(400);

    // batchOrder > batchSize -> 400
    const badOrderRes = await createSession(
      new Request("http://localhost/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "FOCUS_ONLY",
          focusDurationSec: 1500,
          batchId: "batch-abc",
          batchOrder: 3,
          batchSize: 2,
        }),
      }),
    );
    expect(badOrderRes.status).toBe(400);

    // Insert batch items out of order (2 then 1) plus an unrelated session
    await createSession(
      new Request("http://localhost/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "RELAX_ONLY",
          relaxDurationSec: 300,
          batchId: "batch-abc",
          batchOrder: 2,
          batchSize: 2,
        }),
      }),
    );
    await createSession(
      new Request("http://localhost/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "BOTH",
          focusDurationSec: 1500,
          relaxDurationSec: 300,
          batchId: "batch-abc",
          batchOrder: 1,
          batchSize: 2,
        }),
      }),
    );
    await createSession(
      new Request("http://localhost/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "FOCUS_ONLY",
          focusDurationSec: 1500,
        }),
      }),
    );

    const batchListRes = await listSessions(
      new Request("http://localhost/api/sessions?batchId=batch-abc"),
    );
    expect(batchListRes.status).toBe(200);
    const batchListBody = await batchListRes.json();
    expect(batchListBody.sessions).toHaveLength(2);
    expect(batchListBody.sessions.map((s: FocusSession) => s.batchOrder)).toEqual([
      1, 2,
    ]);
    expect(batchListBody.sessions[0]).toMatchObject({
      mode: "BOTH",
      batchId: "batch-abc",
      batchOrder: 1,
      batchSize: 2,
    });
    expect(batchListBody.sessions[1]).toMatchObject({
      mode: "RELAX_ONLY",
      batchId: "batch-abc",
      batchOrder: 2,
      batchSize: 2,
    });
  });
});
