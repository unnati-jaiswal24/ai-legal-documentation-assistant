-- Older local installations constrained drafts to the original three statuses.
-- Expand that constraint for the version-bound expert review workflow, retaining
-- ARCHIVED so existing archived records remain valid. Apply atomically.
BEGIN;
ALTER TABLE drafts DROP CONSTRAINT IF EXISTS drafts_status_check;
ALTER TABLE drafts ADD CONSTRAINT drafts_status_check CHECK (status IN (
  'IN_PROGRESS', 'GENERATED', 'ARCHIVED', 'REVIEW_PENDING', 'UNDER_REVIEW',
  'CHANGES_REQUESTED', 'REVIEWED', 'FINALIZED'
));
COMMIT;
