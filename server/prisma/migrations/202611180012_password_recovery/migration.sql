CREATE TABLE password_reset_tokens (
 reset_id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
 token_hash VARCHAR(64) NOT NULL UNIQUE, session_version INTEGER NOT NULL,
 expires_at TIMESTAMPTZ NOT NULL, used_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 delivery_status TEXT NOT NULL DEFAULT 'PENDING' CHECK(delivery_status IN ('PENDING','SENDING','SENT','FAILED','EXPIRED')),
 encrypted_payload TEXT, attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts>=0 AND attempts<=3),
 next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(), lease_id UUID, locked_at TIMESTAMPTZ
);
CREATE INDEX password_reset_tokens_user_id_created_at_idx ON password_reset_tokens(user_id,created_at);
CREATE INDEX password_reset_tokens_delivery_status_next_attempt_at_idx ON password_reset_tokens(delivery_status,next_attempt_at);
