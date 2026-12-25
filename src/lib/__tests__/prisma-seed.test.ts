import { describe, expect, it } from "vitest";
import {
  DEFAULT_WHEEL_OPTIONS,
  seedDefaultWheelOptions,
  type DefaultWheelOption,
  type WheelOptionUpsertClient,
} from "../../../prisma/seed-utils";

interface FakeWheelOptionRow extends DefaultWheelOption {
  id: string;
}

function createFakePrismaClient() {
  const rowsByLabel = new Map<string, FakeWheelOptionRow>();
  let nextId = 1;

  const client: WheelOptionUpsertClient = {
    wheelOption: {
      async upsert({ where, create }) {
        const existing = rowsByLabel.get(where.label);
        if (existing) {
          return existing;
        }
        const created: FakeWheelOptionRow = {
          id: `opt-${nextId++}`,
          ...create,
        };
        rowsByLabel.set(where.label, created);
        return created;
      },
    },
  };

  return { client, rowsByLabel };
}

describe("seedDefaultWheelOptions", () => {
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

  it("inserts the 3 default options on first run and stays idempotent on repeated runs", async () => {
    const { client, rowsByLabel } = createFakePrismaClient();

    await seedDefaultWheelOptions(client);
    expect(rowsByLabel.size).toBe(3);

    const firstRunIds = new Map(
      Array.from(rowsByLabel.entries()).map(([label, row]) => [label, row.id]),
    );

    // Mutate an existing row to confirm update: {} preserves existing data
    const coffee = rowsByLabel.get("Uống cà phê");
    expect(coffee).toBeDefined();
    if (coffee) {
      coffee.color = "#000000";
    }

    await seedDefaultWheelOptions(client);
    await seedDefaultWheelOptions(client);

    expect(rowsByLabel.size).toBe(3);
    for (const [label, originalId] of firstRunIds.entries()) {
      expect(rowsByLabel.get(label)?.id).toBe(originalId);
    }
    expect(rowsByLabel.get("Uống cà phê")?.color).toBe("#000000");
  });
});
