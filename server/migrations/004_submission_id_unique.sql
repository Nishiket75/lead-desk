CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_submission_id_unique
  ON leads(submission_id)
  WHERE submission_id IS NOT NULL;