import * as v from 'valibot';

const ISO_TIMESTAMP_PATTERN =
  /^(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})T(?<hour>\d{2}):(?<minute>\d{2}):(?<second>\d{2})(?:\.\d{1,3})?(?<zone>Z|[+-]\d{2}:\d{2})$/;

function isIsoTimestamp(value: string): boolean {
  const match = ISO_TIMESTAMP_PATTERN.exec(value);
  if (!match?.groups) {
    return false;
  }
  const millis = Date.parse(value);
  if (Number.isNaN(millis)) {
    return false;
  }
  // `Date.parse` silently rolls impossible calendar fields over (Feb 30 becomes Mar 2), so
  // the written fields are compared with the parsed date after removing the zone offset.
  const zone = match.groups.zone ?? 'Z';
  const zoneMinutes = zone === 'Z' ? 0 : Number(zone.slice(1, 3)) * 60 + Number(zone.slice(4));
  const offsetMinutes = zone.startsWith('-') ? -zoneMinutes : zoneMinutes;
  const shifted = new Date(millis + offsetMinutes * 60_000);
  const field = (name: 'year' | 'month' | 'day' | 'hour' | 'minute' | 'second'): number =>
    Number(match.groups?.[name]);

  return (
    shifted.getUTCFullYear() === field('year') &&
    shifted.getUTCMonth() === field('month') - 1 &&
    shifted.getUTCDate() === field('day') &&
    shifted.getUTCHours() === field('hour') &&
    shifted.getUTCMinutes() === field('minute') &&
    shifted.getUTCSeconds() === field('second')
  );
}

/**
 * ISO 8601 timestamp as produced by `Date.prototype.toISOString()`, milliseconds included.
 * (valibot's own `isoDateTime` rejects the millisecond part and is therefore not usable here.)
 */
export const IsoTimestampSchema = v.pipe(
  v.string(),
  v.check(isIsoTimestamp, 'Invalid ISO timestamp'),
);
