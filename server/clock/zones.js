// IANA zone strings, and the local time, date and offset they describe right now.
// "America/New_York" reads badly in a sentence, so the caller gets the parts it needs.

export function validZone(zone) {
  if (typeof zone !== 'string' || !/^[A-Za-z][A-Za-z0-9_+\/-]{0,63}$/.test(zone)) return '';
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: zone });
    return zone;
  } catch {
    return '';
  }
}

export const part = (format, at, type) => format.formatToParts(at).find(item => item.type === type)?.value ?? '';

export function describe(zone, now) {
  const at = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(at.getTime())) return;
  try {
    const clock = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hour12: false });
    const day = new Intl.DateTimeFormat('en-GB', { timeZone: zone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const offset = new Intl.DateTimeFormat('en-GB', { timeZone: zone, timeZoneName: 'shortOffset' });
    return {
      time: clock.format(at),
      date: day.format(at),
      weekday: part(day, at, 'weekday'),
      offset: part(offset, at, 'timeZoneName'),
    };
  } catch {
    return;
  }
}
