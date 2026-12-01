BEGIN;
LOCK TABLE user_roles IN SHARE ROW EXCLUSIVE MODE;

-- Keep the existing privileged workspace; never grant a new role during cleanup.
-- Preserve users, profiles, documents, reviews and their historical references.
CREATE TEMP TABLE single_role_cleanup ON COMMIT DROP AS
SELECT user_id, role_id, role_name FROM (
  SELECT ur.user_id, ur.role_id, r.role_name,
    row_number() OVER (PARTITION BY ur.user_id ORDER BY
      CASE r.role_name WHEN 'ADMIN' THEN 0 WHEN 'EXPERT' THEN 1 WHEN 'CLIENT' THEN 2 ELSE 3 END,
      ur.role_id) AS priority,
    count(*) OVER (PARTITION BY ur.user_id) AS role_count
  FROM user_roles ur JOIN roles r ON r.role_id = ur.role_id
) ranked WHERE role_count > 1 AND priority = 1;

INSERT INTO audit_logs (user_id, action, entity_type, entity_id)
SELECT NULL, 'USER_ROLES_CONSOLIDATED_' || role_name, 'User', user_id::text
FROM single_role_cleanup;

UPDATE users SET session_version = session_version + 1
WHERE user_id IN (SELECT user_id FROM single_role_cleanup);

DELETE FROM user_roles ur USING single_role_cleanup kept
WHERE ur.user_id = kept.user_id AND ur.role_id <> kept.role_id;

CREATE UNIQUE INDEX IF NOT EXISTS user_roles_user_id_key ON user_roles(user_id);
COMMIT;
