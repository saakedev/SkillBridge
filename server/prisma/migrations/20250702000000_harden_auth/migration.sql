BEGIN;

-- Revoke legacy sessions and remove their plaintext refresh credentials.
DELETE FROM "user_sessions";
ALTER TABLE "user_sessions" RENAME COLUMN "refresh_token" TO "refresh_token_hash";
ALTER INDEX "user_sessions_refresh_token_key" RENAME TO "user_sessions_refresh_token_hash_key";

CREATE TABLE "oauth_states" (
    "state_hash" TEXT NOT NULL,
    "browser_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "oauth_states_pkey" PRIMARY KEY ("state_hash")
);
CREATE INDEX "oauth_states_expires_at_idx" ON "oauth_states"("expires_at");

CREATE TABLE "oauth_grants" (
    "grant_hash" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "oauth_grants_pkey" PRIMARY KEY ("grant_hash")
);
CREATE INDEX "oauth_grants_expires_at_idx" ON "oauth_grants"("expires_at");
ALTER TABLE "oauth_grants" ADD CONSTRAINT "oauth_grants_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
