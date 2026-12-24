// Sends the emails for a sign-up and records the result, so a failed send is retried by the scheduled run.
//
// confirmation_status and alert_status hold 'pending' or 'sent'. Rows from before emails existed hold NULL and are never
// emailed. email_attempts counts tries, and email_tried_at stops two runs from sending the same email at once.
import { alertEmail, confirmationEmail } from './emails.js';

const MAX_ATTEMPTS = 6;
const RETRY_AFTER = '-10 minutes';

export async function notify(env, id) {
	const row = await env.DB.prepare(
		`UPDATE registrations SET email_attempts = email_attempts + 1, email_tried_at = datetime('now')
		WHERE id = ? AND (confirmation_status = 'pending' OR alert_status = 'pending')
			AND email_attempts < ? AND (email_tried_at IS NULL OR email_tried_at <= datetime('now', ?))
		RETURNING *`,
	).bind(id, MAX_ATTEMPTS, RETRY_AFTER).first();
	if (!row) return;

	const from = { email: env.EMAIL_FROM, name: 'SpoKreate' };
	const jobs = [];
	if (row.confirmation_status === 'pending') {
		jobs.push(['confirmation_status', { from, to: row.email, replyTo: env.ORGANIZER_EMAIL, ...confirmationEmail(row) }]);
	}
	if (row.alert_status === 'pending') {
		jobs.push(['alert_status', { from, to: env.ORGANIZER_EMAIL, replyTo: row.email, ...alertEmail(row) }]);
	}
	// Independent, so a mistyped address on the sign-up can't hold back the organizer's alert.
	await Promise.all(jobs.map(async ([column, message]) => {
		try {
			await env.EMAIL.send(message);
			await env.DB.prepare(`UPDATE registrations SET ${column} = 'sent' WHERE id = ?`).bind(id).run();
		} catch (e) {
			// Log the row's id and the reason, never the person's details.
			console.error(`${column} email failed for registration ${id}, attempt ${row.email_attempts}: ${e.code || e.name}`);
		}
	}));
}

export async function retryPending(env) {
	const { results } = await env.DB.prepare(
		`SELECT id FROM registrations WHERE (confirmation_status = 'pending' OR alert_status = 'pending')
			AND email_attempts < ? AND (email_tried_at IS NULL OR email_tried_at <= datetime('now', ?)) ORDER BY id LIMIT 20`,
	).bind(MAX_ATTEMPTS, RETRY_AFTER).all();
	for (const { id } of results) await notify(env, id);
}
