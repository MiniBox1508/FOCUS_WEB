import { hashPassword } from "../src/lib/password";

export interface DefaultWheelOption {
  label: string;
  color: string;
  isDefault: boolean;
}

export const DEFAULT_WHEEL_OPTIONS: readonly DefaultWheelOption[] = [
  { label: "Uống cà phê", color: "#f59e0b", isDefault: true },
  { label: "Gọi điện về nhà", color: "#10b981", isDefault: true },
  { label: "Nhắn tin với bạn bè", color: "#6366f1", isDefault: true },
] as const;

export interface WheelOptionSeedClient {
  wheelOption: {
    findFirst: (args: {
      where: { userId: string | null; label: string };
    }) => Promise<unknown | null>;
    create: (args: {
      data: DefaultWheelOption & { userId: string | null };
    }) => Promise<unknown>;
  };
}

export interface WheelOptionUserUpsertClient {
  wheelOption: {
    upsert: (args: {
      where: { userId_label: { userId: string; label: string } };
      update: Record<string, never>;
      create: DefaultWheelOption & { userId: string };
    }) => Promise<unknown>;
  };
}

export interface AdminSeedClient {
  user: {
    upsert: (args: {
      where: { username: string };
      update: {
        passwordHash: string;
        role: "ADMIN";
        emailVerifiedAt: Date;
      };
      create: {
        username: string;
        email: null;
        canonicalEmail: null;
        passwordHash: string;
        role: "ADMIN";
        emailVerifiedAt: Date;
      };
    }) => Promise<unknown>;
  };
}

export async function seedDefaultWheelOptions(
  client: WheelOptionSeedClient,
): Promise<void> {
  for (const option of DEFAULT_WHEEL_OPTIONS) {
    const existing = await client.wheelOption.findFirst({
      where: { userId: null, label: option.label },
    });
    if (!existing) {
      await client.wheelOption.create({
        data: { ...option, userId: null },
      });
    }
  }
}

export async function seedDefaultWheelOptionsForUser(
  client: WheelOptionUserUpsertClient,
  userId: string,
): Promise<void> {
  for (const option of DEFAULT_WHEEL_OPTIONS) {
    await client.wheelOption.upsert({
      where: { userId_label: { userId, label: option.label } },
      update: {},
      create: { ...option, userId },
    });
  }
}

export async function seedAdminAccount(
  client: AdminSeedClient,
  credentials: { username: string; password: string },
): Promise<void> {
  const normalizedUsername = credentials.username.trim().toLowerCase();
  if (!normalizedUsername) {
    throw new Error("Admin username must not be empty");
  }
  if (!credentials.password) {
    throw new Error("Admin password must not be empty");
  }

  const passwordHash = await hashPassword(credentials.password);
  const now = new Date();

  await client.user.upsert({
    where: { username: normalizedUsername },
    update: {
      passwordHash,
      role: "ADMIN",
      emailVerifiedAt: now,
    },
    create: {
      username: normalizedUsername,
      email: null,
      canonicalEmail: null,
      passwordHash,
      role: "ADMIN",
      emailVerifiedAt: now,
    },
  });
}
