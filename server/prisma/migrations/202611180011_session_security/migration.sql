ALTER TABLE users ADD COLUMN session_version INTEGER NOT NULL DEFAULT 0;
ALTER TABLE student_profiles ALTER COLUMN verification_status SET DEFAULT 'PENDING';
