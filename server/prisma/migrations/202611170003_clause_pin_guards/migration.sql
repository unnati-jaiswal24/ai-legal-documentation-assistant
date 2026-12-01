BEGIN;

-- Check both parents when moving a link. Looking only at NEW.template_id would
-- permit moving a published template's assignment into a draft template.
CREATE OR REPLACE FUNCTION validate_template_clause_version() RETURNS trigger AS $$
DECLARE version_status TEXT; template_status TEXT;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    SELECT status INTO template_status FROM templates WHERE template_id = OLD.template_id FOR UPDATE;
    IF template_status IS NOT NULL AND template_status <> 'DRAFT'
      AND (TG_OP = 'DELETE' OR NEW IS DISTINCT FROM OLD) THEN
      RAISE EXCEPTION 'Published template clause assignments are immutable';
    END IF;
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  END IF;
  SELECT status INTO template_status FROM templates WHERE template_id = NEW.template_id FOR UPDATE;
  IF template_status <> 'DRAFT' AND (TG_OP = 'INSERT' OR NEW IS DISTINCT FROM OLD) THEN
    RAISE EXCEPTION 'Published template clause assignments are immutable; create a new template version';
  END IF;
  IF NEW.clause_version_id IS NULL THEN RAISE EXCEPTION 'Template clauses require an explicit clause version'; END IF;
  IF TG_OP = 'INSERT' OR NEW.clause_version_id IS DISTINCT FROM OLD.clause_version_id
    OR NEW.clause_id IS DISTINCT FROM OLD.clause_id OR NEW.template_id IS DISTINCT FROM OLD.template_id THEN
    SELECT status INTO version_status FROM clause_versions
      WHERE clause_version_id = NEW.clause_version_id AND clause_id = NEW.clause_id FOR UPDATE;
    IF version_status IS DISTINCT FROM 'APPROVED' THEN
      RAISE EXCEPTION 'New template clause assignments require an approved matching clause version';
    END IF;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql SET search_path FROM CURRENT;

-- Transitional legacy DRAFT pins must be reviewed before their template can go live.
-- This is an integrity gate, not a substitute for the future legal-review policy.
CREATE FUNCTION validate_template_pins_on_approval() RETURNS trigger AS $$
BEGIN
  IF NEW.status = 'APPROVED' AND OLD.status IS DISTINCT FROM NEW.status
    AND EXISTS (SELECT 1 FROM template_clauses tc LEFT JOIN clause_versions v
      ON v.clause_version_id = tc.clause_version_id AND v.clause_id = tc.clause_id
      WHERE tc.template_id = NEW.template_id AND (v.status IS NULL OR v.status <> 'APPROVED')) THEN
    RAISE EXCEPTION 'Template approval requires approved matching clause versions';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql SET search_path FROM CURRENT;

CREATE TRIGGER validate_template_pins_on_approval BEFORE UPDATE OF status ON templates
FOR EACH ROW EXECUTE FUNCTION validate_template_pins_on_approval();

CREATE FUNCTION protect_approved_clause_identity() RETURNS trigger AS $$
BEGIN
  IF NEW.clause_code IS DISTINCT FROM OLD.clause_code
    AND EXISTS (SELECT 1 FROM clause_versions WHERE clause_id = OLD.clause_id AND status IN ('APPROVED', 'ARCHIVED')) THEN
    RAISE EXCEPTION 'Approved logical clause identity is immutable';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql SET search_path FROM CURRENT;

CREATE TRIGGER protect_approved_clause_identity BEFORE UPDATE OF clause_code ON clauses
FOR EACH ROW EXECUTE FUNCTION protect_approved_clause_identity();

COMMIT;
