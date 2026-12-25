-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "SessionMode" AS ENUM ('FOCUS_ONLY', 'RELAX_ONLY', 'BOTH');

-- CreateEnum
CREATE TYPE "SessionStatus" AS ENUM ('IN_PROGRESS', 'COMPLETED', 'INCOMPLETE');

-- CreateEnum
CREATE TYPE "PhaseStatus" AS ENUM ('NOT_APPLICABLE', 'PENDING', 'IN_PROGRESS', 'COMPLETED', 'INCOMPLETE');

-- CreateTable
CREATE TABLE "focus_sessions" (
    "id" TEXT NOT NULL,
    "mode" "SessionMode" NOT NULL,
    "status" "SessionStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "focus_duration_sec" INTEGER NOT NULL DEFAULT 0,
    "focus_elapsed_sec" INTEGER NOT NULL DEFAULT 0,
    "focus_status" "PhaseStatus" NOT NULL DEFAULT 'NOT_APPLICABLE',
    "focus_progress_pct" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "relax_duration_sec" INTEGER NOT NULL DEFAULT 0,
    "relax_elapsed_sec" INTEGER NOT NULL DEFAULT 0,
    "relax_status" "PhaseStatus" NOT NULL DEFAULT 'NOT_APPLICABLE',
    "relax_progress_pct" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ended_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "focus_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wheel_options" (
    "id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "color" TEXT NOT NULL,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wheel_options_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "focus_sessions_started_at_idx" ON "focus_sessions"("started_at");

-- CreateIndex
CREATE INDEX "focus_sessions_status_idx" ON "focus_sessions"("status");

-- CreateIndex
CREATE UNIQUE INDEX "wheel_options_label_key" ON "wheel_options"("label");
