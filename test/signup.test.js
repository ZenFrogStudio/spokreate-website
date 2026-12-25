import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../src/index.js';
import { confirmationEmail, alertEmail } from '../src/emails.js';
import { nextMeetup, formatDate, isoDate } from '../src/schedule.js';

const file = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');

// Enough of D1's API over Node's built-in SQLite to run the real queries.
function d1(db) {
	return {
		prepare(sql) {
			let args = [];
			return {
				bind(...values) { args = values; return this; },
				async first() { return db.prepare(sql).get(...args) ?? null; },
				async all() { return { results: db.prepare(sql).all(...args) }; },
				async run() { return db.prepare(sql).run(...args); },
			};
		},
	};
}

function setup({ fail = () => false, limited = false } = {}) {
	const db = new DatabaseSync(':memory:');
	db.exec(file('schema.sql'));
	const sent = [];
	const env = {
		DB: d1(db),
		EMAIL: { async send(m) { if (fail(m)) throw Object.assign(new Error('x'), { code: 'E_DELIVERY_FAILED' }); sent.push(m); } },
		REGISTER_LIMIT: { async limit() { return { success: !limited }; } },
		EMAIL_FROM: 'hello@spokreate.com',
		ORGANIZER_EMAIL: 'organizer@example.com',
	};
	async function post(data) {
		const waits = [];
		const res = await worker.fetch(new Request('https://spokreate.com/api/register', {
			method: 'POST', headers: { Origin: 'https://spokreate.com' }, body: JSON.stringify(data),
		}), env, { waitUntil: (p) => waits.push(p) });
		await Promise.all(waits);
		return res;
	}
	return { db, env, sent, post };
}

test('a new sign-up sends one confirmation and one alert', async () => {
	const { db, sent, post } = setup();
	assert.equal((await post({ name: 'Ana Ruiz', email: 'ana@example.com', goal: 'A <b>game</b>' })).status, 200);
	sent.sort((a, b) => a.to.localeCompare(b.to));
	assert.deepEqual(sent.map((m) => [m.to, m.replyTo]), [['ana@example.com', 'organizer@example.com'], ['organizer@example.com', 'ana@example.com']]);
	assert.ok(sent[1].html.includes('A &lt;b&gt;game&lt;/b&gt;'));
	const row = db.prepare('SELECT * FROM registrations').get();
	assert.deepEqual([row.confirmation_status, row.alert_status], ['sent', 'sent']);
});

test('registering again, the spam trap and the rate limit send nothing', async () => {
	const a = setup();
	await a.post({ name: 'Ana', email: 'ana@example.com' });
	await a.post({ name: 'Ana R', email: 'ANA@example.com' });
	await a.post({ name: 'Bot', email: 'bot@example.com', website: 'x' });
	assert.equal(a.sent.length, 2);
	const b = setup({ limited: true });
	assert.equal((await b.post({ name: 'Ana', email: 'ana@example.com' })).status, 429);
	assert.equal(b.sent.length, 0);
});

test('a failed email never fails the sign-up, and only that email is retried', async () => {
	let down = true;
	const { db, env, sent, post } = setup({ fail: (m) => down && m.to === 'ana@example.com' });
	assert.equal((await post({ name: 'Ana', email: 'ana@example.com' })).status, 200);
	assert.deepEqual(sent.map((m) => m.to), ['organizer@example.com']);
	down = false;
	await worker.scheduled({}, env);
	assert.equal(sent.length, 1, 'too soon to retry');
	db.exec("UPDATE registrations SET email_tried_at = datetime('now', '-11 minutes')");
	await worker.scheduled({}, env);
	await worker.scheduled({}, env);
	assert.deepEqual(sent.map((m) => m.to), ['organizer@example.com', 'ana@example.com']);
});

test('retries back off, stop after twelve attempts, and warn the organizer once', async () => {
	let tries = 0;
	const { db, env, sent, post } = setup({ fail: (m) => m.to === 'ana@example.com' && ++tries > 0 });
	await post({ name: 'Ana', email: 'ana@example.com' });
	db.exec("UPDATE registrations SET email_attempts = 2, email_tried_at = datetime('now', '-15 minutes')");
	await worker.scheduled({}, env);
	assert.equal(tries, 1, 'the third try waits 20 minutes');
	for (let i = 0; i < 20; i++) {
		db.exec("UPDATE registrations SET email_tried_at = datetime('now', '-13 hours')");
		await worker.scheduled({}, env);
	}
	assert.equal(tries, 1 + 10);
	assert.equal(sent.filter((m) => m.subject.includes('not delivered')).length, 1);
});

test('the organizer is still warned after an outage blocks the first warning', async () => {
	let down = true;
	const { db, env, sent, post } = setup({ fail: (m) => down || m.to === 'ana@example.com' });
	await post({ name: 'Ana', email: 'ana@example.com' });
	for (let i = 0; i < 8; i++) {
		if (i === 4) down = false;
		db.exec("UPDATE registrations SET email_tried_at = datetime('now', '-13 hours')");
		await worker.scheduled({}, env);
	}
	assert.equal(sent.filter((m) => m.subject.includes('not delivered')).length, 1);
	assert.equal(sent.length, 2);
});

test('an address refused as the reply address does not lose the alert', async () => {
	const { sent, post } = setup({ fail: (m) => m.replyTo === 'ana@example.com' || m.to === 'ana@example.com' });
	await post({ name: 'Ana', email: 'ana@example.com' });
	assert.deepEqual(sent.map((m) => [m.to, m.replyTo]), [['organizer@example.com', undefined]]);
});

test('mistyped addresses are refused and ordinary ones accepted', async () => {
	const { post } = setup();
	for (const email of ['ana@example.com,', 'ana@example..com', 'ana@example.com.', '<ana@example.com>', '.a@example.com', 'a.@example.com', 'ana@example']) {
		assert.equal((await post({ name: 'Ana', email })).status, 400, email);
	}
	for (const email of ["o'neil+art@mail.example.co.uk", 'A_b-c@ex-ample.org']) {
		assert.equal((await post({ name: 'Ana', email })).status, 200, email);
	}
});

test('two submissions at once save one row and send one pair', async () => {
	const { db, sent, post } = setup();
	await Promise.all([1, 2, 3].map(() => post({ name: 'Ana', email: 'ana@example.com' })));
	assert.equal(db.prepare('SELECT COUNT(*) AS n FROM registrations').get().n, 1);
	assert.equal(sent.length, 2);
});

test('past the hourly cap, sign-ups are saved and emailed later', async () => {
	const { db, env, sent, post } = setup();
	for (let i = 0; i < 42; i++) assert.equal((await post({ name: 'Ana', email: `a${i}@example.com` })).status, 200);
	assert.equal(sent.length, 80);
	db.exec("UPDATE registrations SET email_tried_at = datetime('now', '-2 hours') WHERE email_tried_at IS NOT NULL");
	await worker.scheduled({}, env);
	assert.equal(sent.length, 84);
});

test('requests from outside the site are refused', async () => {
	const { env } = setup();
	const res = await worker.fetch(new Request('https://spokreate.com/api/register', { method: 'POST', body: '{}' }), env, {});
	assert.equal(res.status, 403);
});

test('people on the list before the migration are emailed only if they register again', async () => {
	const { env, sent, post } = setup();
	const db = new DatabaseSync(':memory:');
	db.exec('CREATE TABLE registrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT, goal TEXT, created_at TEXT)');
	db.exec("INSERT INTO registrations (name, email) VALUES ('Old', 'old@example.com')");
	db.exec(file('migrations/0001_signup_emails.sql'));
	env.DB = d1(db);
	await worker.scheduled({}, env);
	assert.equal(sent.length, 0);
	await post({ name: 'Old', email: 'old@example.com' });
	await post({ name: 'Old', email: 'old@example.com' });
	assert.equal(sent.length, 2);
});

test('registering again for a later meetup sends new emails', async () => {
	const { db, sent, post } = setup();
	await post({ name: 'Ana', email: 'ana@example.com', phone: '555' });
	db.exec("UPDATE registrations SET registered_for = '2020-01-07', email_attempts = 5, organizer_warned = 1");
	await post({ name: 'Ana', email: 'ANA@example.com' });
	assert.equal(sent.length, 4);
	const row = db.prepare('SELECT * FROM registrations').get();
	assert.deepEqual([row.phone, row.registered_for, row.location_sent_for, row.email_attempts], ['555', isoDate(nextMeetup()), null, 1]);
});

test('the name field cannot carry a message to a stranger', () => {
	for (const name of ['www.spam.example buy now', 'http://x.example', '<b>Win</b>']) {
		assert.ok(confirmationEmail({ name }, nextMeetup(), null).text.startsWith('Welcome!\n'));
	}
	assert.ok(confirmationEmail({ name: 'Zoë Smith' }, nextMeetup(), null).text.startsWith('Zoë!\n'));
	assert.ok(!alertEmail({ name: 'A\r\nBcc: x@example.com', email: 'a@example.com' }).subject.includes('\n'));
});

test('the confirmation carries the location saved for that meetup only', async () => {
	const { db, sent, post } = setup();
	const date = nextMeetup().toISOString().slice(0, 10);
	db.prepare('INSERT INTO meetup_locations VALUES (?, ?)').run('2020-01-07', 'Old Venue');
	assert.equal((await (await post({ name: 'Ana', email: 'a@example.com' })).json()).locationEmailed, false);
	db.prepare('INSERT INTO meetup_locations VALUES (?, ?)').run(date, 'Test Hall, 1 Example St.');
	assert.equal((await (await post({ name: 'Bo', email: 'b@example.com' })).json()).locationEmailed, true);
	const [a, b] = ['a@example.com', 'b@example.com'].map((to) => sent.find((m) => m.to === to).text);
	assert.ok(a.includes('I’ll send you the location') && !a.includes('Venue'));
	assert.ok(b.includes('We’re meeting at Test Hall, 1 Example St.\n') && !b.includes('I’ll send'));
	assert.deepEqual(db.prepare('SELECT location_sent_for AS l FROM registrations ORDER BY id').all().map((r) => r.l), [null, date]);
	for (const bad of ['Jan 5', '2027-01-06']) {
		assert.throws(() => db.prepare("INSERT INTO meetup_locations VALUES (?, 'x')").run(bad));
	}
});

test('the confirmation names the meetup date', () => {
	const on = (iso) => confirmationEmail({ name: 'Alex' }, nextMeetup(new Date(iso)), null);
	assert.equal(on('2026-12-25T12:00:00Z').subject, 'You’re in! SpoKreate, Tuesday, January 5');
	assert.ok(on('2026-12-25T12:00:00Z').text.includes('our Tuesday, January 5th meetup, 6–8 PM'));
	assert.ok(on('2027-05-30T12:00:00Z').text.includes('June 1st meetup'));
	assert.ok(on('2027-01-25T12:00:00Z').text.includes('February 2nd meetup'));
});

test('the date matches the rule the website uses', () => {
	const on = (iso) => formatDate(nextMeetup(new Date(iso)));
	assert.equal(on('2026-12-24T23:00:00Z'), 'Tuesday, January 5');
	assert.equal(on('2027-01-06T03:59:00Z'), 'Tuesday, January 5');
	assert.equal(on('2027-01-06T04:00:00Z'), 'Tuesday, January 19');
	assert.equal(on('2027-07-07T03:00:00Z'), 'Tuesday, July 20');
});
