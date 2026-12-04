BEGIN;
CREATE TABLE template_rules (
 rule_id SERIAL PRIMARY KEY,
 template_id INTEGER NOT NULL REFERENCES templates(template_id) ON DELETE CASCADE ON UPDATE CASCADE,
 name TEXT NOT NULL, effect TEXT NOT NULL CHECK (effect IN ('REQUIRE_CLAUSE','RECOMMEND_CLAUSE','EXCLUDE_CLAUSE','WARNING')),
 condition_json JSONB NOT NULL CHECK (jsonb_typeof(condition_json)='object'),
 target_clause_id INTEGER, message TEXT NOT NULL,
 priority INTEGER NOT NULL DEFAULT 0 CHECK (priority BETWEEN 0 AND 10000), enabled BOOLEAN NOT NULL DEFAULT true,
 UNIQUE(template_id,name),
 FOREIGN KEY(template_id,target_clause_id) REFERENCES template_clauses(template_id,clause_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CHECK ((effect='WARNING' AND target_clause_id IS NULL) OR (effect<>'WARNING' AND target_clause_id IS NOT NULL))
);
CREATE FUNCTION protect_template_rule() RETURNS trigger AS $$
DECLARE parent_id INTEGER; template_status TEXT;
BEGIN
 IF TG_OP='UPDATE' AND NEW.template_id<>OLD.template_id THEN RAISE EXCEPTION 'Template rules cannot be moved'; END IF;
 IF TG_OP='DELETE' THEN parent_id:=OLD.template_id; ELSE parent_id:=NEW.template_id; END IF;
 SELECT status INTO template_status FROM templates WHERE template_id=parent_id FOR UPDATE;
 IF template_status IS NOT NULL AND template_status<>'DRAFT' THEN RAISE EXCEPTION 'Published template rules are immutable'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END $$ LANGUAGE plpgsql SET search_path FROM CURRENT;
CREATE TRIGGER protect_template_rules BEFORE INSERT OR UPDATE OR DELETE ON template_rules FOR EACH ROW EXECUTE FUNCTION protect_template_rule();
COMMIT;
