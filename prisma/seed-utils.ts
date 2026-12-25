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

export interface WheelOptionUpsertClient {
  wheelOption: {
    upsert: (args: {
      where: { label: string };
      update: Record<string, never>;
      create: DefaultWheelOption;
    }) => Promise<unknown>;
  };
}

export async function seedDefaultWheelOptions(
  client: WheelOptionUpsertClient,
): Promise<void> {
  for (const option of DEFAULT_WHEEL_OPTIONS) {
    await client.wheelOption.upsert({
      where: { label: option.label },
      update: {},
      create: option,
    });
  }
}
