-- Prevent physical deletion of competition_submissions so versions, media refs, and audit logs cannot be cascade-deleted.
CREATE OR REPLACE FUNCTION prevent_competition_submission_delete()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Physical deletion of competition_submissions is prohibited; competition submissions must be preserved through lifecycle status transitions.'
    USING ERRCODE = 'P0001';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER competition_submissions_prevent_delete_trg
BEFORE DELETE ON "competition_submissions"
FOR EACH ROW
EXECUTE FUNCTION prevent_competition_submission_delete();
