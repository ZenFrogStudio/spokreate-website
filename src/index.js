// SpoKreate website Worker.
// Static files in ./public are served directly. This script only handles the registration endpoint,
// which saves sign-ups to the D1 database bound as DB (see wrangler.jsonc and schema.sql) and emails each new one.
import { notify, retryPending } from './notify.js';

const LIMITS = { name: 100, email: 254, phone: 40, goal: 1000 };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function json(body, status = 200, headers = {}) {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
	});
}

function clean(value) {
	return typeof value === 'string' ? value.trim() : '';
}

async function register(request, env, ctx, url) {
	// Only accept the form posting from this site itself.
	const origin = request.headers.get('Origin');
	if (origin) {
		let host = '';
		try {
			host = new URL(origin).host;
		} catch (e) {
			host = '';
		}
		if (host !== url.host) return json({ error: 'Forbidden' }, 403);
	}

	// Each new sign-up sends an email to the address typed in, so cap how fast one visitor can submit.
	const { success } = await env.REGISTER_LIMIT.limit({ key: request.headers.get('CF-Connecting-IP') || 'unknown' });
	if (!success) return json({ error: 'Too many tries. Wait a minute and try again.' }, 429);

	const raw = await request.text();
	if (raw.length > 8000) return json({ error: 'Too much text. Please shorten it and try again.' }, 413);

	let data;
	try {
		data = JSON.parse(raw);
	} catch (e) {
		return json({ error: 'Could not read the form.' }, 400);
	}
	if (!data || typeof data !== 'object') return json({ error: 'Could not read the form.' }, 400);

	// Spam trap: a field people never see. If it is filled in, pretend it worked and save nothing.
	if (clean(data.website)) return json({ ok: true });

	const name = clean(data.name);
	const email = clean(data.email);
	const phone = clean(data.phone);
	const goal = clean(data.goal);

	if (!name) return json({ error: 'Enter your name.' }, 400);
	if (!EMAIL.test(email)) return json({ error: 'Enter a full email address, like name@example.com.' }, 400);
	if (name.length > LIMITS.name || email.length > LIMITS.email || phone.length > LIMITS.phone || goal.length > LIMITS.goal) {
		return json({ error: 'One of the answers is too long. Please shorten it and try again.' }, 400);
	}

	let newId = null;
	try {
		// One row per email address: registering again updates the earlier row and keeps any answer left blank.
		const existing = await env.DB.prepare('SELECT id FROM registrations WHERE lower(email) = lower(?) LIMIT 1').bind(email).first();
		if (existing) {
			await env.DB.prepare('UPDATE registrations SET name = ?, phone = COALESCE(?, phone), goal = COALESCE(?, goal) WHERE id = ?')
				.bind(name, phone || null, goal || null, existing.id)
				.run();
		} else {
			const inserted = await env.DB.prepare(
				`INSERT INTO registrations (name, email, phone, goal, confirmation_status, alert_status)
				VALUES (?, ?, ?, ?, 'pending', 'pending') RETURNING id`,
			).bind(name, email, phone || null, goal || null).first();
			newId = inserted.id;
		}
	} catch (e) {
		return json({ error: 'We could not save your registration. Please try again.' }, 500);
	}
	// The sign-up is saved, so answer now and send the emails after. A failed send is retried by scheduled().
	if (newId !== null) ctx.waitUntil(notify(env, newId));
	return json({ ok: true });
}

export default {
	async fetch(request, env, ctx) {
		const url = new URL(request.url);
		if (url.pathname === '/api/register') {
			if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405, { Allow: 'POST' });
			return register(request, env, ctx, url);
		}
		return env.ASSETS.fetch(request);
	},
	async scheduled(controller, env) {
		await retryPending(env);
	},
};
