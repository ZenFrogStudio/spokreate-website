-- Tracks the emails sent for each sign-up. Existing rows keep NULL statuses, so nobody already on the list is emailed unless they register again.
ALTER TABLE registrations ADD COLUMN confirmation_status TEXT;
ALTER TABLE registrations ADD COLUMN alert_status TEXT;
ALTER TABLE registrations ADD COLUMN email_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE registrations ADD COLUMN email_tried_at TEXT;
ALTER TABLE registrations ADD COLUMN organizer_warned INTEGER NOT NULL DEFAULT 0;
-- Dates of the meetup last registered for, and of the meetup whose location this person was last emailed.
ALTER TABLE registrations ADD COLUMN registered_for TEXT;
ALTER TABLE registrations ADD COLUMN location_sent_for TEXT;

-- One row per address, enforced here so two submissions at once can't both be saved and emailed.
DROP INDEX IF EXISTS idx_registrations_email;
CREATE UNIQUE INDEX idx_registrations_email ON registrations(lower(email));

-- Where each meetup is held, by date (2027-01-05). Put in the confirmation email; see src/locations.js.
CREATE TABLE IF NOT EXISTS meetup_locations (
	meetup_date TEXT PRIMARY KEY CHECK (meetup_date IS date(meetup_date) AND strftime('%w', meetup_date) = '2'), -- Tuesdays only
	location TEXT NOT NULL
);
