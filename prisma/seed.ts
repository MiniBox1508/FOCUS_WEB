import { PrismaClient } from "@prisma/client";
import { seedAdminAccount, seedDefaultWheelOptions } from "./seed-utils";

const prisma = new PrismaClient();

async function main() {
  await seedDefaultWheelOptions(prisma);
  const totalOptions = await prisma.wheelOption.count({
    where: { userId: null },
  });
  console.log(`Seed completed. Total default wheel_options: ${totalOptions}`);

  const adminUsername = (process.env.ADMIN_USERNAME ?? "imnothung").trim();
  const adminPassword = process.env.ADMIN_PASSWORD ?? "";

  if (adminPassword.length > 0) {
    await seedAdminAccount(prisma, {
      username: adminUsername,
      password: adminPassword,
    });
    console.log(`Seed completed. Admin account ensured: ${adminUsername.toLowerCase()}`);
  } else {
    console.warn(
      "Skipping admin account seed: ADMIN_PASSWORD environment variable is not set.",
    );
  }
}

main()
  .catch((error: unknown) => {
    console.error("Failed to seed database:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
