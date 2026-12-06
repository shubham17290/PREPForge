// PHASE 8 — User/session data access (Phase 3 §6.1–6.4)
import { Prisma } from "./prisma-client";
import { errors } from "../errors";
import { prisma } from "./prisma";

export interface CreateUserInput {
  email: string;
  passwordHash: string;
  fullName: string;
  roleId: string;
  targetSubjectId?: string;
}

export async function findUserByEmail(email: string) {
  return prisma.user.findUnique({
    where: { email },
    include: { role: { select: { code: true } } },
  });
}

export async function findUserById(id: string) {
  return prisma.user.findUnique({
    where: { id },
    include: { role: { select: { code: true } } },
  });
}

export async function createUser(input: CreateUserInput) {
  const data: Prisma.UserCreateInput = {
    email: input.email,
    passwordHash: input.passwordHash,
    fullName: input.fullName,
    role: { connect: { id: input.roleId } },
    ...(input.targetSubjectId ? { targetSubject: { connect: { id: input.targetSubjectId } } } : {}),
  };
  return prisma.user.create({ data, include: { role: { select: { code: true } } } });
}

/** Lookup tables are extensible sets (Phase 3 §13.2): get-or-create by code keeps the app
 *  functional without product seed data. */
export async function ensureRole(
  code: string,
  name?: string,
): Promise<{ id: string; code: string }> {
  const existing = await prisma.role.findUnique({ where: { code } });
  if (existing) return existing;
  return prisma.role.create({
    data: { code, name: name ?? code.charAt(0).toUpperCase() + code.slice(1) },
  });
}

export interface AdminUserPatch {
  status?: "active" | "disabled";
  roleCode?: string;
}

export async function updateUserAsAdmin(id: string, patch: AdminUserPatch) {
  const data: Prisma.UserUpdateInput = {};
  if (patch.status !== undefined) data.status = patch.status;
  if (patch.roleCode !== undefined) {
    const role = await prisma.role.findUnique({ where: { code: patch.roleCode } });
    if (!role || !role.isActive) {
      throw errors.validation([
        {
          field: "role_code",
          code: "VALIDATION_UNKNOWN_ROLE",
          message: "Role does not exist or is inactive.",
        },
      ]);
    }
    data.role = { connect: { id: role.id } };
  }
  try {
    return await prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id },
        data,
        include: { role: { select: { code: true } } },
      });
      if (patch.status === "disabled") {
        await tx.session.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      return user;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      throw errors.notFound("RESOURCE_NOT_FOUND", "User not found.");
    }
    throw error;
  }
}

export async function listUsers(page: number, pageSize: number) {
  const [items, total] = await prisma.$transaction([
    prisma.user.findMany({
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        email: true,
        fullName: true,
        status: true,
        createdAt: true,
        deletedAt: true,
        role: { select: { code: true, name: true } },
      },
    }),
    prisma.user.count(),
  ]);
  return { items, total };
}

/**
 * Set a new password hash. Every live session is revoked and every outstanding
 * password-reset link is voided in the same transaction, so a compromised
 * session or an older emailed link cannot survive the change.
 */
export async function updateUserPassword(
  id: string,
  passwordHash: string,
  tx: Prisma.TransactionClient = prisma,
  options: { keepSessionId?: string } = {},
) {
  const apply = async (trx: Prisma.TransactionClient) => {
    const now = new Date();
    const user = await trx.user.update({ where: { id }, data: { passwordHash } });
    await trx.session.updateMany({
      where: {
        userId: id,
        revokedAt: null,
        ...(options.keepSessionId ? { id: { not: options.keepSessionId } } : {}),
      },
      data: { revokedAt: now },
    });
    await trx.passwordResetToken.updateMany({
      where: { userId: id, usedAt: null },
      data: { usedAt: now },
    });
    return user;
  };
  return tx === prisma ? prisma.$transaction(apply) : apply(tx);
}

export async function revokeAllSessions(
  userId: string,
  tx: Prisma.TransactionClient = prisma,
): Promise<number> {
  const result = await tx.session.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return result.count;
}

export interface OwnProfilePatch {
  fullName?: string;
  /** `null` clears the target subject. */
  targetSubjectId?: string | null;
}

/** Self-service profile update (name, target subject). Role/status/email are admin-only. */
export async function updateOwnProfile(id: string, patch: OwnProfilePatch) {
  const data: Prisma.UserUpdateInput = {};
  if (patch.fullName !== undefined) data.fullName = patch.fullName;
  if (patch.targetSubjectId !== undefined) {
    data.targetSubject =
      patch.targetSubjectId === null
        ? { disconnect: true }
        : { connect: { id: patch.targetSubjectId } };
  }
  return prisma.user.update({
    where: { id },
    data,
    include: { role: { select: { code: true } } },
  });
}
