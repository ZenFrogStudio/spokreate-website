// Where each meetup is held. Kept in the database, never in this public repository, and set per date so that one meetup's
// venue can't be sent out for another.
import { isoDate } from './schedule.js';

export async function meetupLocation(env, meetup) {
	const row = await env.DB.prepare('SELECT location FROM meetup_locations WHERE meetup_date = ?')
		.bind(isoDate(meetup)).first();
	return row ? row.location.trim() || null : null;
}
