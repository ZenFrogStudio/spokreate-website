-- Sign-ups from the registration form, in the D1 database "spokreate-registrations". For a new database, run only this file.
CREATE TABLE IF NOT EXISTS registrations (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	name TEXT NOT NULL,
	email TEXT NOT NULL,
	phone TEXT,
	goal TEXT,
	created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
	-- Added by migrations/0001_signup_emails.sql; see src/notify.js.
	confirmation_status TEXT,
	alert_status TEXT,
	email_attempts INTEGER NOT NULL DEFAULT 0,
	email_tried_at TEXT,
	organizer_warned INTEGER NOT NULL DEFAULT 0,
	registered_for TEXT, -- date of the meetup last registered for
	location_sent_for TEXT -- date of the meetup whose location this person was last emailed
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_registrations_email ON registrations(lower(email));

-- Where each meetup is held, by date (2027-01-05). Put in the confirmation email; see src/locations.js.
CREATE TABLE IF NOT EXISTS meetup_locations (
	meetup_date TEXT PRIMARY KEY CHECK (meetup_date IS date(meetup_date) AND strftime('%w', meetup_date) = '2'), -- Tuesdays only
	location TEXT NOT NULL
);
