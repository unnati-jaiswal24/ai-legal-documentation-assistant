BEGIN;
CREATE TABLE document_collaborations (
 collaboration_id UUID PRIMARY KEY DEFAULT gen_random_uuid(), draft_id UUID NOT NULL REFERENCES drafts(draft_id) ON DELETE CASCADE,
 client_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE, expert_id INTEGER NOT NULL REFERENCES experts(expert_id) ON DELETE RESTRICT,
 sequence_no INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','ACTIVE','PAUSED','NEEDS_REPLACEMENT','CLOSED')),
 revision INTEGER NOT NULL DEFAULT 0 CHECK(revision>=0), expert_name TEXT NOT NULL,
 paused_by_user_id UUID, pause_reason TEXT, end_reason TEXT, ended_at TIMESTAMPTZ,
 handover_note TEXT, handover_summary TEXT, handover_feedback JSONB,
 previous_collaboration_id UUID REFERENCES document_collaborations(collaboration_id) ON DELETE RESTRICT,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 UNIQUE(draft_id,sequence_no), CHECK((status IN ('NEEDS_REPLACEMENT','CLOSED'))=(ended_at IS NOT NULL)), CHECK((status='PAUSED')=(paused_by_user_id IS NOT NULL))
);
CREATE UNIQUE INDEX one_current_collaboration_per_draft ON document_collaborations(draft_id) WHERE status IN ('PENDING','ACTIVE','PAUSED');
CREATE INDEX document_collaborations_expert_id_status_idx ON document_collaborations(expert_id,status);
ALTER TABLE consultations ADD COLUMN collaboration_id UUID UNIQUE REFERENCES document_collaborations(collaboration_id) ON DELETE RESTRICT,
 ADD COLUMN merged_into_id INTEGER REFERENCES consultations(consultation_id) ON DELETE RESTRICT;
ALTER TABLE review_requests ADD COLUMN collaboration_id UUID REFERENCES document_collaborations(collaboration_id) ON DELETE RESTRICT, ADD COLUMN round_no INTEGER;
CREATE UNIQUE INDEX review_requests_collaboration_id_round_no_key ON review_requests(collaboration_id,round_no);
ALTER TABLE consultation_messages ADD COLUMN client_message_id UUID, ADD COLUMN review_request_id UUID REFERENCES review_requests(request_id) ON DELETE RESTRICT,
 ADD COLUMN document_version_no INTEGER, ADD COLUMN source_review_message_id UUID UNIQUE REFERENCES review_messages(message_id) ON DELETE RESTRICT;
CREATE UNIQUE INDEX consultation_messages_consultation_id_sender_user_id_client_me_key ON consultation_messages(consultation_id,sender_user_id,client_message_id);

SELECT setval(pg_get_serial_sequence('consultations','consultation_id'),COALESCE((SELECT max(consultation_id) FROM consultations),1),EXISTS(SELECT 1 FROM consultations));
SELECT setval(pg_get_serial_sequence('consultation_messages','message_id'),COALESCE((SELECT max(message_id) FROM consultation_messages),1),EXISTS(SELECT 1 FROM consultation_messages));

-- Backfill one historical relationship per document/expert pair. Prefer a live
-- assigned review as the current relationship, then the most recent contact.
WITH pairs AS (
 SELECT r.draft_id, e.expert_id, min(r.requested_at) first_at,max(r.requested_at) last_at,
 bool_or(r.status IN ('pending','accepted')) live_review,bool_or(r.status IN ('accepted','completed')) connected,false has_chat
 FROM review_requests r JOIN student_profiles sp ON sp.student_id=r.student_id JOIN experts e ON e.user_id=sp.user_id
 WHERE r.draft_id IS NOT NULL AND r.document_version_id IS NOT NULL GROUP BY r.draft_id,e.expert_id
 UNION ALL
 SELECT c.draft_id,c.expert_id,min(c.created_at),max(c.created_at),false,true,true FROM consultations c WHERE c.expert_id IS NOT NULL GROUP BY c.draft_id,c.expert_id
), grouped AS (
 SELECT draft_id,expert_id,min(first_at) first_at,max(last_at) last_at,bool_or(live_review) live_review,bool_or(connected) connected FROM pairs GROUP BY draft_id,expert_id
), ranked AS (
 SELECT g.*,row_number() OVER(PARTITION BY g.draft_id ORDER BY g.live_review DESC,g.last_at DESC,g.expert_id DESC) preferred,
 row_number() OVER(PARTITION BY g.draft_id ORDER BY g.first_at,g.expert_id)::int sequence_no
 FROM grouped g
)
INSERT INTO document_collaborations(draft_id,client_id,expert_id,sequence_no,status,expert_name,end_reason,ended_at,created_at)
SELECT r.draft_id,d.user_id,r.expert_id,r.sequence_no,
 CASE WHEN r.preferred<>1 THEN 'CLOSED' WHEN u.deleted_at IS NOT NULL OR e.verification_status<>'VERIFIED' OR NOT EXISTS(SELECT 1 FROM user_roles ur JOIN roles ro ON ro.role_id=ur.role_id WHERE ur.user_id=u.user_id AND ro.role_name='EXPERT') THEN 'NEEDS_REPLACEMENT' WHEN r.connected THEN 'ACTIVE' ELSE 'PENDING' END,
 u.full_name,CASE WHEN r.preferred<>1 THEN 'HISTORICAL' WHEN u.deleted_at IS NOT NULL OR e.verification_status<>'VERIFIED' THEN 'EXPERT_UNAVAILABLE' ELSE NULL END,
 CASE WHEN r.preferred<>1 OR u.deleted_at IS NOT NULL OR e.verification_status<>'VERIFIED' OR NOT EXISTS(SELECT 1 FROM user_roles ur JOIN roles ro ON ro.role_id=ur.role_id WHERE ur.user_id=u.user_id AND ro.role_name='EXPERT') THEN now() ELSE NULL END,r.first_at
FROM ranked r JOIN drafts d ON d.draft_id=r.draft_id JOIN experts e ON e.expert_id=r.expert_id JOIN users u ON u.user_id=e.user_id;

UPDATE review_requests r SET collaboration_id=c.collaboration_id FROM document_collaborations c JOIN experts e ON e.expert_id=c.expert_id JOIN student_profiles sp ON sp.user_id=e.user_id WHERE r.draft_id=c.draft_id AND r.student_id=sp.student_id AND r.document_version_id IS NOT NULL;
-- Bind existing pool invitations to an established document relationship.
UPDATE review_requests r SET collaboration_id=c.collaboration_id,student_id=sp.student_id FROM document_collaborations c JOIN experts e ON e.expert_id=c.expert_id JOIN student_profiles sp ON sp.user_id=e.user_id WHERE r.draft_id=c.draft_id AND r.student_id IS NULL AND r.status='pending' AND r.document_version_id IS NOT NULL AND c.status IN ('PENDING','ACTIVE','PAUSED');
WITH rounds AS (SELECT request_id,row_number() OVER(PARTITION BY collaboration_id ORDER BY requested_at,request_id)::int number FROM review_requests WHERE collaboration_id IS NOT NULL) UPDATE review_requests r SET round_no=x.number FROM rounds x WHERE x.request_id=r.request_id;
UPDATE review_requests r SET status='interrupted' FROM document_collaborations c WHERE c.collaboration_id=r.collaboration_id AND c.status IN ('CLOSED','NEEDS_REPLACEMENT') AND r.status IN ('pending','accepted');
UPDATE drafts d SET status='GENERATED' WHERE d.status IN ('REVIEW_PENDING','UNDER_REVIEW') AND NOT EXISTS(SELECT 1 FROM review_requests r WHERE r.draft_id=d.draft_id AND r.status IN ('pending','accepted') AND r.document_version_id IS NOT NULL);

-- Preserve old chat URLs through aliases and merge their messages into one chat.
WITH primary_chat AS (SELECT draft_id,expert_id,min(consultation_id) id FROM consultations WHERE expert_id IS NOT NULL GROUP BY draft_id,expert_id)
UPDATE consultations x SET merged_into_id=p.id,status='CLOSED' FROM primary_chat p WHERE x.draft_id=p.draft_id AND x.expert_id=p.expert_id AND x.consultation_id<>p.id;
UPDATE consultation_messages m SET consultation_id=c.merged_into_id FROM consultations c WHERE c.consultation_id=m.consultation_id AND c.merged_into_id IS NOT NULL;
UPDATE consultations x SET collaboration_id=c.collaboration_id,status=CASE WHEN c.status IN ('CLOSED','NEEDS_REPLACEMENT') THEN 'CLOSED' ELSE x.status END FROM document_collaborations c WHERE x.draft_id=c.draft_id AND x.expert_id=c.expert_id AND x.merged_into_id IS NULL;
INSERT INTO consultations(draft_id,expert_id,status,collaboration_id,created_at) SELECT c.draft_id,c.expert_id,CASE WHEN c.status IN ('CLOSED','NEEDS_REPLACEMENT') THEN 'CLOSED' ELSE 'ASSIGNED' END,c.collaboration_id,c.created_at FROM document_collaborations c WHERE NOT EXISTS(SELECT 1 FROM consultations x WHERE x.collaboration_id=c.collaboration_id);
INSERT INTO consultation_messages(consultation_id,sender_user_id,message_text,sent_at,review_request_id,document_version_no,source_review_message_id)
SELECT c.consultation_id,m.sender_user_id,m.body,m.created_at,r.request_id,v.version_no,m.message_id FROM review_messages m JOIN review_requests r ON r.request_id=m.request_id JOIN document_versions v ON v.version_id=r.document_version_id JOIN consultations c ON c.collaboration_id=r.collaboration_id;

CREATE FUNCTION validate_collaboration_review() RETURNS trigger LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
 IF TG_OP='UPDATE' AND OLD.collaboration_id IS NOT NULL AND (NEW.collaboration_id IS DISTINCT FROM OLD.collaboration_id OR NEW.round_no IS DISTINCT FROM OLD.round_no) THEN RAISE EXCEPTION 'Review collaboration identity is immutable'; END IF;
 IF NEW.collaboration_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM document_collaborations c JOIN experts e ON e.expert_id=c.expert_id JOIN student_profiles sp ON sp.user_id=e.user_id WHERE c.collaboration_id=NEW.collaboration_id AND c.draft_id=NEW.draft_id AND c.client_id=NEW.client_id AND sp.student_id=NEW.student_id) THEN RAISE EXCEPTION 'Review does not belong to collaboration'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER validate_collaboration_review BEFORE INSERT OR UPDATE ON review_requests FOR EACH ROW EXECUTE FUNCTION validate_collaboration_review();
CREATE FUNCTION protect_collaboration_identity() RETURNS trigger LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
 IF NEW.draft_id IS DISTINCT FROM OLD.draft_id OR NEW.client_id IS DISTINCT FROM OLD.client_id OR NEW.expert_id IS DISTINCT FROM OLD.expert_id OR NEW.sequence_no IS DISTINCT FROM OLD.sequence_no OR NEW.handover_feedback IS DISTINCT FROM OLD.handover_feedback OR NEW.handover_summary IS DISTINCT FROM OLD.handover_summary OR NEW.previous_collaboration_id IS DISTINCT FROM OLD.previous_collaboration_id THEN RAISE EXCEPTION 'Collaboration identity and approved handover are immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER protect_collaboration_identity BEFORE UPDATE ON document_collaborations FOR EACH ROW EXECUTE FUNCTION protect_collaboration_identity();
COMMIT;
