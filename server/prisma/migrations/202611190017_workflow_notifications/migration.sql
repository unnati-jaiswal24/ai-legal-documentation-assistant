BEGIN;
ALTER TABLE notifications ADD COLUMN type TEXT NOT NULL DEFAULT 'GENERAL', ADD COLUMN href TEXT, ADD COLUMN event_key TEXT;
CREATE UNIQUE INDEX notifications_user_id_event_key_key ON notifications(user_id,event_key);
CREATE INDEX notifications_user_id_read_created_at_idx ON notifications(user_id,read,created_at);
CREATE TABLE review_messages (
 message_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 request_id UUID NOT NULL REFERENCES review_requests(request_id) ON DELETE CASCADE,
 sender_user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
 client_message_id UUID NOT NULL,
 body TEXT NOT NULL CHECK(length(btrim(body)) BETWEEN 1 AND 5000),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 CONSTRAINT review_messages_request_id_sender_user_id_client_message_id_key UNIQUE(request_id,sender_user_id,client_message_id)
);
CREATE INDEX review_messages_request_id_created_at_idx ON review_messages(request_id,created_at);
-- Seed actionable recent activity for existing local accounts; never copy message bodies.
-- Event keys match live writes so this cannot duplicate later delivery.
INSERT INTO notifications(user_id,title,message,type,href,event_key)
SELECT sp.user_id,'New agreement review request','A saved agreement is waiting for your review.','REVIEW_REQUESTED','/reviews/'||r.request_id,'review:'||r.request_id||':requested'
FROM review_requests r JOIN student_profiles sp ON sp.student_id=r.student_id JOIN users u ON u.user_id=sp.user_id
WHERE r.status='pending' AND r.document_version_id IS NOT NULL AND u.deleted_at IS NULL AND sp.user_id<>r.client_id AND r.requested_at>=now()-interval '30 days'
ON CONFLICT(user_id,event_key) DO NOTHING;
INSERT INTO notifications(user_id,title,message,type,href,event_key)
SELECT r.client_id,CASE WHEN r.status='accepted' THEN 'Expert accepted your review' WHEN r.status='rejected' THEN 'Expert declined your review' WHEN r.outcome='CHANGES_REQUESTED' THEN 'Your expert requested changes' ELSE 'Your expert review is complete' END,
'Open your saved agreement review for the latest update.',CASE WHEN r.status='completed' THEN CASE WHEN r.outcome='CHANGES_REQUESTED' THEN 'REVIEW_CHANGES_REQUESTED' ELSE 'REVIEW_COMPLETED' END ELSE 'REVIEW_'||upper(r.status) END,
'/reviews/'||r.request_id,'review:'||r.request_id||':'||r.status
FROM review_requests r JOIN users u ON u.user_id=r.client_id WHERE r.status IN ('accepted','rejected','completed') AND r.document_version_id IS NOT NULL AND u.deleted_at IS NULL AND r.requested_at>=now()-interval '30 days'
ON CONFLICT(user_id,event_key) DO NOTHING;
INSERT INTO notifications(user_id,title,message,type,href,event_key)
SELECT CASE WHEN m.sender_user_id=d.user_id THEN e.user_id ELSE d.user_id END,
CASE WHEN m.sender_user_id=d.user_id THEN 'A client asked about an agreement' ELSE 'Your expert replied' END,
'Open the consultation to read the latest message.',CASE WHEN m.sender_user_id=d.user_id THEN 'CONSULTATION_CLIENT_REPLY' ELSE 'CONSULTATION_EXPERT_REPLY' END,
'/consultations?chat='||c.consultation_id,CASE WHEN m.sender_user_id=d.user_id AND (SELECT count(*) FROM consultation_messages cm WHERE cm.consultation_id=c.consultation_id)=1 THEN 'consultation:'||c.consultation_id||':created' ELSE 'consultation-message:'||m.message_id END
FROM consultations c JOIN drafts d ON d.draft_id=c.draft_id JOIN experts e ON e.expert_id=c.expert_id
JOIN LATERAL (SELECT * FROM consultation_messages cm WHERE cm.consultation_id=c.consultation_id ORDER BY sent_at DESC,message_id DESC LIMIT 1) m ON true
JOIN users u ON u.user_id=CASE WHEN m.sender_user_id=d.user_id THEN e.user_id ELSE d.user_id END
WHERE u.deleted_at IS NULL AND m.sent_at>=now()-interval '30 days' AND u.user_id<>m.sender_user_id
ON CONFLICT(user_id,event_key) DO NOTHING;
COMMIT;
