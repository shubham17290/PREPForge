-- G1 XP event ledger (additive only; no changes to existing tables).
-- CreateTable
CREATE TABLE "xp_events" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "event_type" TEXT NOT NULL,
    "points" INTEGER NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "granted_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reference_id" TEXT,

    CONSTRAINT "pk_xp_events" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "uq_xp_events_idempotency_key" ON "xp_events"("idempotency_key");

-- CreateIndex
CREATE INDEX "ix_xp_events_user_id_granted_at" ON "xp_events"("user_id", "granted_at");

-- AddForeignKey
ALTER TABLE "xp_events" ADD CONSTRAINT "fk_xp_events_users" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CHECK: stable fixed event types (same pattern as ck_practice_sessions_status).
ALTER TABLE "xp_events" ADD CONSTRAINT "ck_xp_events_event_type" CHECK ("event_type" IN ('first_correct', 'recovery_correct', 'session_complete', 'streak_day', 'daily_mission', 'weekly_mission'));

-- CHECK: points must be a positive grant.
ALTER TABLE "xp_events" ADD CONSTRAINT "ck_xp_events_points_pos" CHECK ("points" >= 1);
