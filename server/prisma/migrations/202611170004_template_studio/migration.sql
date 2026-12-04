BEGIN;
ALTER TABLE document_types ADD COLUMN code TEXT, ADD COLUMN active BOOLEAN NOT NULL DEFAULT true;
UPDATE document_types SET code = 'TYPE_' || document_type_id;
CREATE UNIQUE INDEX document_types_code_key ON document_types(code);
ALTER TABLE templates ADD COLUMN title TEXT, ADD COLUMN description TEXT NOT NULL DEFAULT '',
 ADD COLUMN language_code TEXT NOT NULL DEFAULT 'en', ADD COLUMN change_summary TEXT NOT NULL DEFAULT '',
 ADD COLUMN revision INTEGER NOT NULL DEFAULT 1, ADD COLUMN review_status TEXT NOT NULL DEFAULT 'NOT_SUBMITTED',
 ADD COLUMN submitted_content_hash TEXT, ADD COLUMN created_by_user_id UUID,
 ADD COLUMN published_by_user_id UUID, ADD COLUMN published_at TIMESTAMPTZ(6);
UPDATE templates t SET title=d.type_name FROM document_types d WHERE t.document_type_id=d.document_type_id;
ALTER TABLE template_fields ADD COLUMN placeholder TEXT NOT NULL DEFAULT '', ADD COLUMN default_value TEXT;
CREATE TABLE template_field_options (
 option_id SERIAL PRIMARY KEY, field_id INTEGER NOT NULL REFERENCES template_fields(field_id) ON DELETE CASCADE ON UPDATE CASCADE,
 value TEXT NOT NULL, label TEXT NOT NULL, display_order INTEGER NOT NULL,
 UNIQUE(field_id,value), UNIQUE(field_id,display_order)
);
ALTER TABLE template_reviews ADD COLUMN template_revision INTEGER, ADD COLUMN content_hash TEXT, ADD COLUMN policy_id TEXT;
ALTER TABLE clause_versions ADD COLUMN review_status TEXT NOT NULL DEFAULT 'NOT_SUBMITTED', ADD COLUMN submitted_content_hash TEXT;
CREATE TABLE clause_version_reviews (
 review_id SERIAL PRIMARY KEY,
 clause_version_id INTEGER NOT NULL REFERENCES clause_versions(clause_version_id) ON DELETE RESTRICT ON UPDATE CASCADE,
 expert_id INTEGER NOT NULL REFERENCES experts(expert_id) ON DELETE RESTRICT ON UPDATE CASCADE,
 outcome TEXT NOT NULL, comments TEXT NOT NULL, content_hash TEXT NOT NULL, policy_id TEXT NOT NULL,
 reviewed_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE FUNCTION protect_template_record() RETURNS trigger AS $$
BEGIN
 IF TG_OP='DELETE' THEN
  IF OLD.status <> 'DRAFT' THEN RAISE EXCEPTION 'Published templates are immutable'; END IF;
  RETURN OLD;
 END IF;
 IF OLD.status IN ('APPROVED','ARCHIVED') AND NEW IS DISTINCT FROM OLD THEN
  IF NOT (OLD.status='APPROVED' AND NEW.status='ARCHIVED' AND (to_jsonb(NEW)-'status')=(to_jsonb(OLD)-'status')) THEN
   RAISE EXCEPTION 'Published templates are immutable; create a new version';
  END IF;
 END IF;
 RETURN NEW;
END $$ LANGUAGE plpgsql SET search_path FROM CURRENT;
CREATE TRIGGER protect_template_record BEFORE UPDATE OR DELETE ON templates FOR EACH ROW EXECUTE FUNCTION protect_template_record();
CREATE FUNCTION protect_template_material() RETURNS trigger AS $$
DECLARE parent_id INTEGER; template_status TEXT; material_field_id INTEGER;
BEGIN
 IF TG_TABLE_NAME='template_fields' OR TG_TABLE_NAME='template_states' THEN
  IF TG_OP='UPDATE' AND NEW.template_id<>OLD.template_id THEN RAISE EXCEPTION 'Template material cannot be moved'; END IF;
  IF TG_OP='DELETE' THEN parent_id:=OLD.template_id; ELSE parent_id:=NEW.template_id; END IF;
 ELSE
  IF TG_OP='UPDATE' AND NEW.field_id<>OLD.field_id THEN RAISE EXCEPTION 'Template field material cannot be moved'; END IF;
  IF TG_OP='DELETE' THEN material_field_id:=OLD.field_id; ELSE material_field_id:=NEW.field_id; END IF;
  SELECT template_id INTO parent_id FROM template_fields WHERE field_id=material_field_id;
 END IF;
 SELECT status INTO template_status FROM templates WHERE template_id=parent_id FOR UPDATE;
 IF template_status IS NOT NULL AND template_status<>'DRAFT' THEN RAISE EXCEPTION 'Published template material is immutable'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END $$ LANGUAGE plpgsql SET search_path FROM CURRENT;
CREATE TRIGGER protect_template_fields BEFORE INSERT OR UPDATE OR DELETE ON template_fields FOR EACH ROW EXECUTE FUNCTION protect_template_material();
CREATE TRIGGER protect_template_states BEFORE INSERT OR UPDATE OR DELETE ON template_states FOR EACH ROW EXECUTE FUNCTION protect_template_material();
CREATE TRIGGER protect_template_labels BEFORE INSERT OR UPDATE OR DELETE ON field_labels FOR EACH ROW EXECUTE FUNCTION protect_template_material();
CREATE TRIGGER protect_template_options BEFORE INSERT OR UPDATE OR DELETE ON template_field_options FOR EACH ROW EXECUTE FUNCTION protect_template_material();
CREATE FUNCTION protect_document_type_code() RETURNS trigger AS $$
BEGIN
 IF OLD.code IS NOT NULL AND NEW.code IS DISTINCT FROM OLD.code THEN RAISE EXCEPTION 'Document type code is immutable'; END IF;
 RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER protect_document_type_code BEFORE UPDATE OF code ON document_types FOR EACH ROW EXECUTE FUNCTION protect_document_type_code();
COMMIT;
