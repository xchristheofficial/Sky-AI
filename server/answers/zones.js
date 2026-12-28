// Time zones and currency symbols: two fields the pack now carries and the readers above did
// not know about.
//
// A zone's standard offset is a fact; the offset *right now* is a clock question, and
// server/clock.js answers that one. Nothing here formats a current time — that would make an
// answer depend on when it was asked, which the reference layer must never do.
import { lookup as packLookup } from '../pack/index.js';

const ZONES = { label: 'countries-and-timezones', link: 'https://www.npmjs.com/package/countries-and-timezones' };
const SYMBOLS = { label: 'currency-symbol-map', link: 'https://www.npmjs.com/package/currency-symbol-map' };

/** +180 minutes → "UTC+03:00". A zone offset is a property of the zone, not of today. */
export function offset(minutes) {
  const sign = minutes < 0 ? '−' : '+';
  const size = Math.abs(minutes);
  return `UTC${sign}${String(Math.floor(size / 60)).padStart(2, '0')}:${String(size % 60).padStart(2, '0')}`;
}

const ZONE_OF = [
  /^(?:what|which) time ?zones? (?:is|are|does|do) (?:the )?(.+?)(?: in| use| have| follow| keep| belong to| span)?$/,
  /^(?:what|which) (?:is|are) the time ?zones? (?:of|for|in) (?:the )?(.+)$/,
  /^(?:is|are) (?:the )?(.+?) in (?:the )?([a-z]+\/[a-z_]+) time ?zone$/,
  /^(?:the )?time ?zones? (?:of|for) (?:the )?(.+)$/,
];

const HOW_MANY_ZONES = [
  /^how many time ?zones (?:does|do|are there in|has|have) (?:the )?(.+?)(?: have| span| use)?$/,
];

const SYMBOL_OF = [
  /^(?:what|which) (?:is|are) the (?:currency )?(?:symbol|sign) (?:for|of|used for) (?:the )?(.+)$/,
  /^(?:what|which) (?:symbol|sign) (?:is|does) (?:the )?(.+?)(?: use| have| go by)?$/,
  /^(?:the )?(?:currency )?(?:symbol|sign) (?:for|of) (?:the )?(.+)$/,
];

/** The shapes a phrase can take and still be a question about a zone or a symbol. */
export const SHAPES = [...ZONE_OF, ...HOW_MANY_ZONES, ...SYMBOL_OF];

const title = name => name.replace(/^./, letter => letter.toUpperCase());

/** The currency row for a name ("the yen") or a code ("KES"). */
function currencyRow(term, lookup) {
  const said = term.trim().replace(/[?.]+$/, '').replace(/^(?:the )/, '').replace(/ (?:currency|symbol|sign)$/, '');
  const direct = lookup('currency', said, true);
  if (direct?.symbol) return direct;
  // "Kenyan shilling" and "shilling" both name a currency the shard holds under its own name.
  const last = said.split(/\s+/).pop();
  if (last && last !== said) {
    const found = lookup('currency', last, true);
    if (found?.symbol) return found;
  }
  return undefined;
}

export function symbols(q, lookup = packLookup) {
  for (const shape of SYMBOL_OF) {
    const match = q.match(shape);
    if (!match) continue;
    const record = currencyRow(match[1], lookup);
    if (!record?.symbol) continue;
    const where = record.countries?.length === 1 ? ` It is used in ${record.countries[0]}.`
      : record.countries?.length ? ` It is used in ${record.countries.length} countries.` : '';
    return { answer: `The symbol for the **${record.currency}** (${record.code}) is **${record.symbol}**.${where}`, ...SYMBOLS };
  }
  return undefined;
}

export function zones(q, lookup = packLookup) {
  for (const shape of HOW_MANY_ZONES) {
    const match = q.match(shape);
    if (!match) continue;
    const record = lookup('timezone', match[1].trim().replace(/[?.]+$/, ''), true);
    if (!record?.zones?.length) continue;
    return {
      answer: `${title(record.country)} keeps **${record.zones.length} time zone${record.zones.length === 1 ? '' : 's'}**: ${record.zones.join(', ')}.`,
      ...ZONES,
    };
  }

  for (const shape of ZONE_OF) {
    const match = q.match(shape);
    if (!match) continue;
    const said = match[1].trim().replace(/[?.]+$/, '');
    const record = lookup('timezone', said, true) ?? lookup('place', said)?.[0];
    if (record?.zones?.length) {
      const first = lookup('timezone', record.zones[0], true);
      const offsetText = Number.isFinite(first?.utc) ? ` (${offset(first.utc)})` : '';
      if (record.zones.length === 1) return { answer: `${title(record.country)} keeps **${record.zones[0]}**${offsetText}.`, ...ZONES };
      const shown = record.zones.slice(0, 6).map(zone => `**${zone}**`);
      return {
        answer: `${title(record.country)} keeps **${record.zones.length} time zones**: ${shown.join(', ')}${record.zones.length > 6 ? `, and ${record.zones.length - 6} more` : ''}.`,
        ...ZONES,
      };
    }
    // A city: the place record already carries its zone.
    const city = lookup('place', said)?.[0];
    if (city?.tz) {
      const zoneRow = lookup('timezone', city.tz, true);
      const offsetText = Number.isFinite(zoneRow?.utc) ? ` (${offset(zoneRow.utc)})` : '';
      return { answer: `${city.name}, ${city.country} is on **${city.tz}**${offsetText}.`, ...ZONES };
    }
  }
  return undefined;
}
