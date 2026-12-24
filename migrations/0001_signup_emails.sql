-- Tracks the emails sent for each sign-up. Existing rows keep NULL statuses, so nobody already on the list is emailed.
ALTER TABLE registrations ADD COLUMN confirmation_status TEXT;
ALTER TABLE registrations ADD COLUMN alert_status TEXT;
ALTER TABLE registrations ADD COLUMN email_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE registrations ADD COLUMN email_tried_at TEXT;
