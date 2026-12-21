-- CreateEnum
CREATE TYPE "competition_registration_type" AS ENUM ('INDIVIDUAL', 'TEAM');

-- CreateEnum
CREATE TYPE "competition_registration_status" AS ENUM ('REGISTERED', 'WITHDRAWN', 'DISQUALIFIED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "competition_team_status" AS ENUM ('FORMING', 'REGISTERED', 'WITHDRAWN', 'DISBANDED');

-- CreateEnum
CREATE TYPE "competition_team_member_role" AS ENUM ('LEADER', 'MEMBER');

-- CreateEnum
CREATE TYPE "competition_team_member_status" AS ENUM ('INVITED', 'ACCEPTED', 'DECLINED', 'LEFT', 'REMOVED');

-- CreateEnum
CREATE TYPE "competition_team_audit_action" AS ENUM ('TEAM_CREATED', 'MEMBER_INVITED', 'INVITE_ACCEPTED', 'INVITE_DECLINED', 'MEMBER_LEFT', 'MEMBER_REMOVED', 'LEADERSHIP_TRANSFERRED', 'TEAM_REGISTERED', 'TEAM_WITHDRAWN');

-- CreateTable
CREATE TABLE "competition_registrations" (
    "id" TEXT NOT NULL,
    "competition_id" TEXT NOT NULL,
    "registration_type" "competition_registration_type" NOT NULL,
    "user_id" TEXT,
    "team_id" TEXT,
    "status" "competition_registration_status" NOT NULL DEFAULT 'REGISTERED',
    "registered_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "withdrawn_at" TIMESTAMP(3),
    "withdrawal_reason" VARCHAR(300),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "competition_registrations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "competition_teams" (
    "id" TEXT NOT NULL,
    "competition_id" TEXT NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "normalized_name" VARCHAR(80) NOT NULL,
    "leader_id" TEXT NOT NULL,
    "status" "competition_team_status" NOT NULL DEFAULT 'FORMING',
    "registered_at" TIMESTAMP(3),
    "withdrawn_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "competition_teams_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "competition_team_members" (
    "id" TEXT NOT NULL,
    "team_id" TEXT NOT NULL,
    "competition_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "role" "competition_team_member_role" NOT NULL DEFAULT 'MEMBER',
    "status" "competition_team_member_status" NOT NULL DEFAULT 'INVITED',
    "invited_by_id" TEXT,
    "invited_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "responded_at" TIMESTAMP(3),
    "left_at" TIMESTAMP(3),
    "removed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "competition_team_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "competition_team_audit_logs" (
    "id" TEXT NOT NULL,
    "team_id" TEXT NOT NULL,
    "actor_user_id" TEXT,
    "target_user_id" TEXT,
    "action" "competition_team_audit_action" NOT NULL,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "competition_team_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "competition_registrations_competition_id_status_registered__idx" ON "competition_registrations"("competition_id", "status", "registered_at");

-- CreateIndex
CREATE INDEX "competition_registrations_user_id_status_idx" ON "competition_registrations"("user_id", "status");

-- CreateIndex
CREATE INDEX "competition_registrations_team_id_status_idx" ON "competition_registrations"("team_id", "status");

-- CreateIndex
CREATE INDEX "competition_teams_competition_id_status_idx" ON "competition_teams"("competition_id", "status");

-- CreateIndex
CREATE INDEX "competition_teams_leader_id_status_idx" ON "competition_teams"("leader_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "competition_teams_id_competition_id_key" ON "competition_teams"("id", "competition_id");

-- CreateIndex
CREATE INDEX "competition_team_members_team_id_status_idx" ON "competition_team_members"("team_id", "status");

-- CreateIndex
CREATE INDEX "competition_team_members_competition_id_user_id_status_idx" ON "competition_team_members"("competition_id", "user_id", "status");

-- CreateIndex
CREATE INDEX "competition_team_members_user_id_status_idx" ON "competition_team_members"("user_id", "status");

-- CreateIndex
CREATE INDEX "competition_team_audit_logs_team_id_created_at_id_idx" ON "competition_team_audit_logs"("team_id", "created_at", "id");

-- AddForeignKey
ALTER TABLE "competition_registrations" ADD CONSTRAINT "competition_registrations_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_registrations" ADD CONSTRAINT "competition_registrations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_registrations" ADD CONSTRAINT "competition_registrations_team_id_competition_id_fkey" FOREIGN KEY ("team_id", "competition_id") REFERENCES "competition_teams"("id", "competition_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_teams" ADD CONSTRAINT "competition_teams_competition_id_fkey" FOREIGN KEY ("competition_id") REFERENCES "competitions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_teams" ADD CONSTRAINT "competition_teams_leader_id_fkey" FOREIGN KEY ("leader_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_team_members" ADD CONSTRAINT "competition_team_members_team_id_competition_id_fkey" FOREIGN KEY ("team_id", "competition_id") REFERENCES "competition_teams"("id", "competition_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_team_members" ADD CONSTRAINT "competition_team_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_team_members" ADD CONSTRAINT "competition_team_members_invited_by_id_fkey" FOREIGN KEY ("invited_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_team_audit_logs" ADD CONSTRAINT "competition_team_audit_logs_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "competition_teams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_team_audit_logs" ADD CONSTRAINT "competition_team_audit_logs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "competition_team_audit_logs" ADD CONSTRAINT "competition_team_audit_logs_target_user_id_fkey" FOREIGN KEY ("target_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- AddCheckConstraints
ALTER TABLE "competition_registrations"
ADD CONSTRAINT "competition_registrations_type_chk" CHECK (
    (
        "registration_type" = 'INDIVIDUAL'
        AND "user_id" IS NOT NULL
        AND "team_id" IS NULL
    )
    OR (
        "registration_type" = 'TEAM'
        AND "team_id" IS NOT NULL
        AND "user_id" IS NULL
    )
);

-- AddPartialUniqueIndexes
CREATE UNIQUE INDEX "competition_registrations_active_user_uidx"
ON "competition_registrations" ("competition_id", "user_id")
WHERE "status" = 'REGISTERED' AND "user_id" IS NOT NULL;

CREATE UNIQUE INDEX "competition_registrations_active_team_uidx"
ON "competition_registrations" ("team_id")
WHERE "status" = 'REGISTERED' AND "team_id" IS NOT NULL;

CREATE UNIQUE INDEX "competition_teams_active_name_uidx"
ON "competition_teams" ("competition_id", "normalized_name")
WHERE "status" IN ('FORMING', 'REGISTERED');

CREATE UNIQUE INDEX "competition_team_members_active_team_user_uidx"
ON "competition_team_members" ("team_id", "user_id")
WHERE "status" IN ('INVITED', 'ACCEPTED');

CREATE UNIQUE INDEX "competition_team_members_active_comp_user_uidx"
ON "competition_team_members" ("competition_id", "user_id")
WHERE "status" = 'ACCEPTED';

CREATE UNIQUE INDEX "competition_team_members_single_leader_uidx"
ON "competition_team_members" ("team_id")
WHERE "role" = 'LEADER' AND "status" = 'ACCEPTED';
