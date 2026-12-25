// Meetups are the 1st and 3rd Tuesdays, 6–8 PM Spokane time.
// public/index.html works out the same date in the visitor's browser: change both together.
const TIME_ZONE = 'America/Los_Angeles';
const MEETUP_ENDS_HOUR = 20;

export function nextMeetup(at = new Date()) {
	const now = {};
	new Intl.DateTimeFormat('en-US', {
		timeZone: TIME_ZONE, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', hourCycle: 'h23',
	}).formatToParts(at).forEach((part) => { now[part.type] = Number(part.value); });
	// A calendar date held at UTC midnight, so no time zone can shift it.
	const date = new Date(Date.UTC(now.year, now.month - 1, now.day));
	if (now.hour >= MEETUP_ENDS_HOUR) date.setUTCDate(date.getUTCDate() + 1);
	while (date.getUTCDay() !== 2 || ![1, 3].includes(Math.ceil(date.getUTCDate() / 7))) {
		date.setUTCDate(date.getUTCDate() + 1);
	}
	return date;
}

export function formatDate(date) {
	return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric' }).format(date);
}

// How a meetup's date is stored in the database, such as 2027-01-05.
export function isoDate(date) {
	return date.toISOString().slice(0, 10);
}
