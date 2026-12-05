CREATE TABLE "license_state" (
  "id" TEXT NOT NULL DEFAULT 'main',
  "installation_id" TEXT NOT NULL,
  "license_key" TEXT,
  "activated_at" TIMESTAMP(3),
  "last_seen_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "license_state_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "license_state_installation_id_key"
ON "license_state"("installation_id");
