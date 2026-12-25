// The wording of the two emails sent for each new sign-up.
import { formatDate } from './schedule.js';

function escapeHtml(value) {
	return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function oneLine(value) {
	return value.replace(/[\s\p{Cc}]+/gu, ' ').trim();
}

// Anyone can type any address into the form, so the confirmation never repeats free text to it. It greets by first name
// only when that is a plain word; otherwise a spammer could use the name field to send their own message.
function greeting(name) {
	const first = name.trim().split(/\s+/)[0];
	return /^\p{L}[\p{L}\p{M}'’-]{0,19}$/u.test(first) ? `${first}!` : 'Welcome!';
}

function ordinal(day) {
	const teen = day >= 11 && day <= 13;
	return (!teen && { 1: 'st', 2: 'nd', 3: 'rd' }[day % 10]) || 'th';
}

function layout(paragraphs) {
	const body = paragraphs.map((p) => `<p style="margin:0 0 16px">${p}</p>`).join('');
	return '<!DOCTYPE html><html lang="en"><body style="margin:0;padding:24px;background:#ffffff;color:#000000;'
		+ 'font-family:Helvetica,Arial,sans-serif;font-size:16px;line-height:1.5"><div style="max-width:520px;margin:0 auto">'
		+ '<div style="height:8px;background:#5B12C2;margin:0 0 24px"></div>' + body + '</div></body></html>';
}

// location is what the organizer saved for this meetup, or null if it isn't decided yet.
export function confirmationEmail(row, meetup, location) {
	const date = formatDate(meetup);
	const paragraphs = [
		greeting(row.name),
		`Congrats on joining SpoKreate for our ${date}${ordinal(meetup.getUTCDate())} meetup, 6–8 PM in Spokane. Bring a goal and we’ll help you get started, make a plan of attack, and find the resources you need.`,
		location ? `We’re meeting at ${oneLine(location).replace(/\.$/, '')}.` : 'I’ll send you the location before the meetup.',
		'Come, Build, Grow.\nDan',
	];
	return {
		subject: `You’re in! SpoKreate, ${date}`,
		text: paragraphs.join('\n\n') + '\n\nspokreate.com\n',
		html: layout([...paragraphs.map((p) => escapeHtml(p).replace('\n', '<br>')), '<a href="https://spokreate.com" style="color:#5B12C2">spokreate.com</a>']),
	};
}

export function alertEmail(row) {
	const lines = [
		`Name: ${oneLine(row.name)}`,
		`Email: ${row.email}`,
		`Mobile: ${row.phone ? oneLine(row.phone) : 'not given'}`,
		`Working toward: ${row.goal ? oneLine(row.goal) : 'not given'}`,
	];
	return {
		subject: `New SpoKreate sign-up: ${oneLine(row.name)}`,
		text: lines.join('\n') + '\n\nReply to this email to write to them.\n',
		html: layout([lines.map(escapeHtml).join('<br>'), 'Reply to this email to write to them.']),
	};
}

// Sent to the organizer when someone's confirmation keeps failing, so they can check the address or write themselves.
export function undeliveredEmail(row) {
	const lines = [
		`The confirmation to ${oneLine(row.name)} (${row.email}) hasn’t gone through after several tries.`,
		'Their sign-up is saved. Check the address for a typo, or contact them yourself.',
		`Mobile: ${row.phone ? oneLine(row.phone) : 'not given'}`,
	];
	return {
		subject: `SpoKreate confirmation not delivered: ${oneLine(row.name)}`,
		text: lines.join('\n\n') + '\n',
		html: layout(lines.map(escapeHtml)),
	};
}
