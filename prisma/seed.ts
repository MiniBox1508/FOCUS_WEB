import { PrismaClient } from "@prisma/client";
import { seedDefaultWheelOptions } from "./seed-utils";

const prisma = new PrismaClient();

async function main() {
  await seedDefaultWheelOptions(prisma);
  const totalOptions = await prisma.wheelOption.count();
  console.log(`Seed completed. Total wheel_options: ${totalOptions}`);
}

main()
  .catch((error: unknown) => {
    console.error("Failed to seed database:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
