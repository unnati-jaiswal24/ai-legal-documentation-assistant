ALTER TABLE users ADD COLUMN theme TEXT NOT NULL DEFAULT 'system' CHECK (theme IN ('light','dark','system'));
ALTER TABLE users ADD COLUMN reduce_motion BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN show_notification_badge BOOLEAN NOT NULL DEFAULT true;
