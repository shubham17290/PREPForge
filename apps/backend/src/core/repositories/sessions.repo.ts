// PHASE 8 — Auth session + password reset data access (Phase 3 §6.3–6.4)
import type { Prisma } from "./prisma-client";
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

export async function findSessionWithUserByTokenHash(tokenHash: string) {
  return prisma.session.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      expiresAt: true,
      revokedAt: true,
      user: {
        select: {
          id: true,
          email: true,
          fullName: true,
          status: true,
          deletedAt: true,
          targetSubjectId: true,
          emailVerifiedAt: true,
          createdAt: true,
          role: { select: { code: true } },
        },
      },
    },
  });
}

export async function revokeSession(id: string): Promise<void> {
  await prisma.session.updateMany({
    where: { id, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

/** Store a new reset token and void any earlier unused ones for the same user (newest link wins). */
export async function createPasswordResetToken(input: {
  userId: string;
  tokenHash: string;
  expiresAt: Date;
}) {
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
 * not been used before and is still unexpired. Returns rows marked (0 ⇒ raced).
 */
export async function markPasswordResetTokenUsed(
  id: string,
  tx: Prisma.TransactionClient = prisma,
): Promise<number> {
  const result = await tx.passwordResetToken.updateMany({
    where: { id, usedAt: null, expiresAt: { gt: new Date() } },
    data: { usedAt: new Date() },
  });
  return result.count;
}

/**
 * Atomically consume a reset token, rotate the password hash, and revoke all
 * existing sessions. Returns false when the token was concurrently consumed or
 * expired between lookup and commit — in which case no password/session changes
 * are committed.
 */
export async function consumePasswordReset(input: {
  tokenId: string;
  userId: string;
  passwordHash: string;
}): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const marked = await markPasswordResetTokenUsed(input.tokenId, tx);
    if (marked === 0) return false;
    const updated = await tx.user.updateMany({
      where: { id: input.userId, status: "active", deletedAt: null },
      data: { passwordHash: input.passwordHash },
    });
    if (updated.count === 0) return false;
    const now = new Date();
    await tx.session.updateMany({
      where: { userId: input.userId, revokedAt: null },
      data: { revokedAt: now },
    });
    await tx.passwordResetToken.updateMany({
      where: { userId: input.userId, usedAt: null },
      data: { usedAt: now },
    });
    return true;
  });
}
