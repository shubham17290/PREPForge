import { createTestPrismaClient } from "./apps/backend/src/__tests__/helpers/test-db.ts";
const prisma = createTestPrismaClient();
const subs = await prisma.subject.findMany({
  where: { code: { contains: "t24_1" } },
  select: { id: true, code: true, name: true },
});
console.log(JSON.stringify(subs, null, 2));
await prisma.$disconnect();
