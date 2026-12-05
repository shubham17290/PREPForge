// PHASE 8 — Auth session + password reset data access (Phase 3 §6.3–6.4)
import { prisma } from "./prisma";

export async function createAuthSession(input: {
  userId: string;
  tokenHash: string;
  ip: string | null;
  expiresAt: Date;
}) {
  return prisma.session.create({ data: input });
}

export async function findActiveSessionByTokenHash(tokenHash: string) {
  return prisma.session.findUnique({
    where: { tokenHash },
    select: { id: true, userId: true, expiresAt: true, revokedAt: true },
  });
}

export async function revokeSession(id: string): Promise<void> {
  await prisma.session.updateMany({
    where: { id, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

/** Store a new reset token and void any earlier unused ones for the same user (newest link wins). */
export async function createPasswordResetToken(input: { userId: string; tokenHash: string; expiresAt: Date }) {
  const [, created] = await prisma.$transaction([
    prisma.passwordResetToken.updateMany({
      where: { userId: input.userId, usedAt: null },
      data: { usedAt: new Date() },
    }),
    prisma.passwordResetToken.create({ data: input }),
  ]);
  return created;
}

export async function findPasswordResetTokenByHash(tokenHash: string) {
  return prisma.passwordResetToken.findUnique({
    where: { tokenHash },
    select: { id: true, userId: true, expiresAt: true, usedAt: true },
  });
}

/**
 * Single-use guard (Backlog Item 3, C1): marks the token used only if it has
 * not been used before. Returns the number of rows marked (0 ⇒ the token was
 * already consumed between lookup and use — a raced reuse).
 */
export async function markPasswordResetTokenUsed(id: string): Promise<number> {
  const result = await prisma.passwordResetToken.updateMany({
    where: { id, usedAt: null },
    data: { usedAt: new Date() },
  });
  return result.count;
}
