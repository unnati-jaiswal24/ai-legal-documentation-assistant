-- EXPERT is the single reviewer/approver role. Keep existing foreign keys and
-- review-profile UUIDs so saved reviews and legal approval history remain intact.
BEGIN;
ALTER TABLE experts ALTER COLUMN bar_council_id DROP NOT NULL;
ALTER TABLE student_profiles ALTER COLUMN university DROP NOT NULL;
ALTER TABLE student_profiles ALTER COLUMN degree DROP NOT NULL;
ALTER TABLE student_profiles ALTER COLUMN academic_year DROP NOT NULL;
-- Some historical fixtures assigned numeric IDs explicitly; align their sequences.
SELECT setval(pg_get_serial_sequence('roles','role_id'),COALESCE((SELECT max(role_id) FROM roles),1),EXISTS(SELECT 1 FROM roles));
SELECT setval(pg_get_serial_sequence('experts','expert_id'),COALESCE((SELECT max(expert_id) FROM experts),1),EXISTS(SELECT 1 FROM experts));
SELECT setval(pg_get_serial_sequence('audit_logs','audit_id'),COALESCE((SELECT max(audit_id) FROM audit_logs),1),EXISTS(SELECT 1 FROM audit_logs));
INSERT INTO roles(role_name) VALUES ('EXPERT') ON CONFLICT (role_name) DO NOTHING;

INSERT INTO audit_logs(user_id,action,entity_type,entity_id)
SELECT NULL,'USER_ROLE_CONSOLIDATED_EXPERT','User',u.user_id::text
FROM users u JOIN user_roles ur ON ur.user_id=u.user_id JOIN roles r ON r.role_id=ur.role_id
WHERE r.role_name='LAW_STUDENT' AND u.deleted_at IS NULL;
UPDATE users SET session_version=session_version+1
WHERE deleted_at IS NULL AND user_id IN
 (SELECT ur.user_id FROM user_roles ur JOIN roles r ON r.role_id=ur.role_id WHERE r.role_name='LAW_STUDENT');
INSERT INTO user_roles(user_id,role_id)
SELECT ur.user_id,(SELECT role_id FROM roles WHERE role_name='EXPERT')
FROM user_roles ur JOIN roles r ON r.role_id=ur.role_id JOIN users u ON u.user_id=ur.user_id
WHERE r.role_name='LAW_STUDENT' AND u.deleted_at IS NULL
ON CONFLICT DO NOTHING;

INSERT INTO experts(user_id,verification_status,is_available)
SELECT u.user_id,COALESCE(sp.verification_status,'PENDING'),true
FROM users u JOIN user_roles ur ON ur.user_id=u.user_id JOIN roles r ON r.role_id=ur.role_id
LEFT JOIN student_profiles sp ON sp.user_id=u.user_id
WHERE r.role_name='EXPERT' AND u.deleted_at IS NULL
ON CONFLICT(user_id) DO NOTHING;
INSERT INTO student_profiles(user_id,verification_status,expertise,rating)
SELECT e.user_id,e.verification_status,
 COALESCE((SELECT array_agg(s.specialization_name) FROM expert_specializations es JOIN specializations s ON s.specialization_id=es.specialization_id WHERE es.expert_id=e.expert_id),ARRAY[]::text[]),NULL
FROM experts e JOIN users u ON u.user_id=e.user_id WHERE u.deleted_at IS NULL
ON CONFLICT(user_id) DO NOTHING;
UPDATE student_profiles sp SET verification_status=e.verification_status
FROM experts e WHERE e.user_id=sp.user_id;
DELETE FROM user_roles WHERE role_id IN (SELECT role_id FROM roles WHERE role_name='LAW_STUDENT');
DELETE FROM roles WHERE role_name='LAW_STUDENT';
COMMIT;
