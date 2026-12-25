// Sends the emails for a sign-up and records the result, so a failed send is retried by the scheduled run.
//
// confirmation_status and alert_status hold 'pending' or 'sent'. Rows from before emails existed hold NULL and are not
// emailed unless that person registers again. email_attempts counts tries, and email_tried_at stops two runs from sending the same email at once.
import { alertEmail, confirmationEmail, undeliveredEmail } from './emails.js';
import { meetupLocation } from './locations.js';
import { isoDate, nextMeetup } from './schedule.js';

const MAX_ATTEMPTS = 12;
const WARN_FROM_ATTEMPT = 3;
const MAX_PER_HOUR = 40;

// Ready to send: never tried, or tried long enough ago. The wait doubles from 10 minutes up to 12 hours, which spreads
// the tries over about three days and so outlasts an outage or a used-up daily sending quota.
const DUE = `(confirmation_status = 'pending' OR alert_status = 'pending') AND email_attempts < ${MAX_ATTEMPTS}
	AND (email_tried_at IS NULL
		OR email_tried_at <= datetime('now', '-' || min(720, 10 * (1 << max(0, email_attempts - 1))) || ' minutes'))`;

export async function notify(env, id) {
	// Claims the row in one statement. Over the hourly cap nothing is claimed, and a later scheduled run picks it up.
	const row = await env.DB.prepare(
		`UPDATE registrations SET email_attempts = email_attempts + 1, email_tried_at = datetime('now')
		WHERE id = ? AND ${DUE}
			AND (SELECT COUNT(*) FROM registrations WHERE email_tried_at > datetime('now', '-1 hour')) < ${MAX_PER_HOUR}
		RETURNING *`,
	).bind(id).first();
	if (!row) return;

	// The two emails are independent, so a problem with one never holds back the other.
	const jobs = [];
	if (row.confirmation_status === 'pending') jobs.push(sendConfirmation(env, row));
	if (row.alert_status === 'pending') jobs.push(sendAlert(env, row));
	await Promise.all(jobs);
}

export async function retryPending(env) {
	const { results } = await env.DB.prepare(`SELECT id FROM registrations WHERE ${DUE} ORDER BY id LIMIT 20`).all();
	for (const { id } of results) await notify(env, id);
}

function sender(env) {
	return { email: env.EMAIL_FROM, name: 'SpoKreate' };
}

async function sendConfirmation(env, row) {
	try {
		const meetup = nextMeetup();
		const location = await meetupLocation(env, meetup);
		const email = confirmationEmail(row, meetup, location);
		await env.EMAIL.send({ from: sender(env), to: row.email, replyTo: env.ORGANIZER_EMAIL, ...email });
		await env.DB.prepare("UPDATE registrations SET confirmation_status = 'sent', location_sent_for = COALESCE(?, location_sent_for) WHERE id = ?")
			.bind(location && isoDate(meetup), row.id).run();
	} catch (e) {
		logFailure('Confirmation', row, e);
		if (row.email_attempts < WARN_FROM_ATTEMPT || row.organizer_warned) return;
		try {
			await env.EMAIL.send({ from: sender(env), to: env.ORGANIZER_EMAIL, ...undeliveredEmail(row) });
			await env.DB.prepare('UPDATE registrations SET organizer_warned = 1 WHERE id = ?').bind(row.id).run();
		} catch (e2) {
			logFailure('Undelivered notice', row, e2);
		}
	}
}

async function sendAlert(env, row) {
	const message = { from: sender(env), to: env.ORGANIZER_EMAIL, ...alertEmail(row) };
	try {
		try {
			await env.EMAIL.send({ ...message, replyTo: row.email });
		} catch (e) {
			// The typed address may be what was refused. It is in the alert's text too, so send without it as the reply address.
			logFailure('Alert with reply address', row, e);
			await env.EMAIL.send(message);
		}
		await env.DB.prepare("UPDATE registrations SET alert_status = 'sent' WHERE id = ?").bind(row.id).run();
	} catch (e) {
		logFailure('Alert', row, e);
	}
}

// Logs the row's id and the reason, never the person's details.
function logFailure(what, row, e) {
	console.error(`${what} email failed for registration ${row.id}, attempt ${row.email_attempts}: ${e.code || e.name}`);
}
