// Precise, timestamped lookups for queries where a general search excerpt can
// be out of date. Only fixed public services are contacted, never a user URL.
import { quote } from './evidence.js';

function direct(title, url, snippet) {
  return { results: [{ title, url, snippet }], answer: `${quote(snippet)} [1]` };
}
const fmt = n => n.toLocaleString('en-US', { maximumFractionDigits: 6 });
const timestamp = d => new Date(d).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';

function condition(code) {
  if (code === 0) return 'clear sky';
  if (code === 1) return 'mostly clear';
  if (code === 2) return 'partly cloudy';
  if (code === 3) return 'overcast';
  if (code <= 48) return 'fog';
  if (code <= 55) return 'drizzle';
  if (code <= 57 || code >= 66 && code <= 67) return 'freezing precipitation';
  if (code <= 65) return 'rain';
  if (code <= 77 || code === 85 || code === 86) return 'snow';
  return code < 90 ? 'rain showers' : 'thunderstorms';
}
async function local(lookup, place, q, clock) {
  const [city, region] = place.split(/,\s*/);
  const response = await lookup('https://geocoding-api.open-meteo.com/v1/search', { name: city.trim(), count: 12, language: 'en' });
  const location = response.results?.find(p => !region || [p.admin1, p.country, p.country_code, p.country === 'United Kingdom' ? 'UK' : '', p.country_code === 'US' ? 'USA' : ''].some(s => s && s.toLowerCase() === region.toLowerCase()));
  if (!location) return;
  const { latitude, longitude, timezone } = location;
  const name = [...new Set([location.name, location.admin1, location.country].filter(Boolean))].join(', ');
  if (clock && timezone) {
    const display = new Intl.DateTimeFormat('en-US', { dateStyle: 'full', timeStyle: 'long', timeZone: timezone }).format(new Date());
    return direct('Local time · ' + name, `https://www.geonames.org/${location.id}/`, `${name}: ${display} (${timezone}).`);
  }
  const days = /\b(?:week|weekend|days|sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i.test(q) ? 7 : 2;
  const { current, daily } = await lookup('https://api.open-meteo.com/v1/forecast', { latitude, longitude, current: 'temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,weather_code', daily: 'temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code', forecast_days: days, timezone: 'auto' });
  const temp = c => /\bfahrenheit\b|°F\b/i.test(q) ? `${Math.round(32 + 1.8 * c)}°F` : `${c}°C`;
  const date = new Date(daily.time[0]);
  if (Math.abs(Date.now() - date.getTime()) > 48 * 3600000) return;
  const title = `Weather in ${name}`;
  const url = `https://open-meteo.com/en/docs?latitude=${latitude}&longitude=${longitude}`;
  const forecast = daily.time.map((day, i) => `${day}: ${condition(daily.weather_code[i])}, ${temp(daily.temperature_2m_min[i])} to ${temp(daily.temperature_2m_max[i])}${daily.precipitation_probability_max[i] == null ? '' : `, ${daily.precipitation_probability_max[i]}% chance of precipitation`}.`);
  const now = `${name}, ${current.time.replace('T', ' ')} local time: ${condition(current.weather_code)}, ${temp(current.temperature_2m)}, humidity ${current.relative_humidity_2m}%, wind ${current.wind_speed_10m} km/h.`;
  const details = /tomorrow/i.test(q) && !/today/i.test(q) ? `Tomorrow in ${name}, ${forecast[1]}` : now + '\n\n' + forecast.slice(0, days === 7 ? 7 : /forecast|tomorrow/i.test(q) ? 2 : 1).map(s => '- ' + s).join('\n');
  return { answer: quote(details) + ' [1]', results: [{ title, url, snippet: details.slice(0, 540) }] };
}

async function release(lookup, name, q) {
  const label = name.toLowerCase();
  if (label === 'python' || label === 'python3') {
    const data = await lookup('https://www.python.org/api/v2/downloads/release/', { is_published: true });
    const latest = data.filter(r => /^Python \d+\.\d+\.\d+$/i.test(r.name) && !r.pre_release && Date.parse(r.release_date) <= Date.now()).sort((a, b) => b.name.localeCompare(a.name, 'en', { numeric: true }))[0];
    if (latest) return direct('Python downloads · Python.org', 'https://www.python.org/downloads/', `The latest stable release listed by Python.org is ${latest.name}, released ${latest.release_date.slice(0, 10)}.`);
  } else if (/^node(?:\.?js)?$/.test(label)) {
    const data = await lookup('https://nodejs.org/dist/index.json', {});
    const lts = data.find(r => r.lts);
    const snippet = /\blts\b/i.test(q) ? `The latest Node.js LTS release is ${lts.version} (${lts.date}).` : `Node.js lists ${data[0].version} (${data[0].date}) as its latest release and ${lts.version} (${lts.date}) as its latest LTS release.`;
    return direct('Node.js releases', 'https://nodejs.org/en/download/archive', snippet);
  } else if (/\b(?:pypi|pip)\b/i.test(q)) {
    const { info } = await lookup('https://pypi.org/pypi/' + label + '/json', {});
    if (info.version) return direct(`${info.name} · PyPI`, `https://pypi.org/project/${label}/`, `The version of ${info.name} listed on PyPI is ${info.version}.`);
  } else if (/\bnpm\b/i.test(q) || /^(react|react\.js|typescript|vite|next\.?js|vue|vue\.js|svelte|tailwindcss|express|eslint|angular|preact|webpack|react-dom|nuxt|jquery|lodash|axios)$/.test(label)) {
    const pkg = label.replace(/^next\.?js$/, 'next').replace(/\.js$/, '').replace(/^angular$/, '@angular/core');
    const data = await lookup('https://registry.npmjs.org/' + encodeURIComponent(pkg) + '/latest', {});
    if (data.version) return direct(`${pkg} · npm`, `https://www.npmjs.com/package/${pkg}`, `The latest release of ${pkg} on npm is ${data.version}.`);
  }
}

const money = s => ({ dollars: 'USD', dollar: 'USD', euros: 'EUR', euro: 'EUR', pounds: 'GBP', pound: 'GBP', yen: 'JPY', rupees: 'INR', yuan: 'CNY' })[s.toLowerCase()] || s.toUpperCase();
export async function liveResult(lookup, q) {
  const request = q.replace(/^(?:(?:can|would|could) you |please |(?:search|look up|find)(?: the web| online)?(?: for)?\s*:?\s+)+/i, '').replace(/[?!.\s]+$/, '');
  const place = request.match(/\b(weather|temperature|forecast|time|rain|snow)(?: forecast| like| be| is it| today| tomorrow| right now)* (?:in |for |at )?([\p{L} ,.'-]+?)\s*(?:(?:today|tomorrow|right now|this morning|tonight|next week|this week|now|currently|like|in (?:fahrenheit|celsius)|on (?:mon|tues|wednes|thurs|fri|satur|sun)day)\s*)*$/iu);
  if (place && !/\b(?:past|last|yesterday|historical|average|why|compare|between)\b/i.test(request) && !/^(?:me|now|right now|today|tomorrow|it|like|here|zone|to|is it|currently|do|news|near me)$/i.test(place[2])) {
    return local(lookup, place[2], q, place[1].toLowerCase() === 'time');
  }
  if (/\b(versions?|release|lts)\b/i.test(request) && /\b(current|latest|newest|stable|now|today|lts)\b/i.test(request) && !/\b(compare|why|changes?|features?|difference|added|new in|versus|vs)\b/i.test(request)) {
    const name = request.match(/\b(?:versions?|release)(?: number)? (?:of |for )?(?:(?:the |npm |pip |pypi |package )*)([\w.-]+)/i)?.[1] ?? request.match(/([\w.-]+)(?:['’]s)? (?:latest |stable |current |lts |newest )*(?:version|release|lts)\b/i)?.[1];
    if (name && /^[a-z][\w.-]{0,60}$/i.test(name)) return release(lookup, name, request);
  }
  if (/\b(?:yesterday|in 20\d\d|last|historical|why|predict|tomorrow|forecast|compare|change|history|expected|market cap|peak|all.time)\b/i.test(request)) return;
  const conversion = request.match(/(?:^|\s)(?:([\d,.]+)\s*)?([a-z]{3}|dollars?|euros?|pounds?|rupees?|yen|yuan)\s*(?:to|in|into|\/|=)\s*([a-z]{3}|dollars?|euros?|pounds?|rupees?|yen|yuan)\b/i);
  if (conversion) {
    const from = money(conversion[2]), to = money(conversion[3]);
    const value = Number((conversion[1] || '1').replaceAll(',', ''));
    if (/^[A-Z]{3}$/.test(from + '') && /^[A-Z]{3}$/.test(to) && Number.isFinite(value) && !/^(?:BTC|ETH|SOL)$/.test(from)) {
      const url = 'https://api.frankfurter.dev/v1/latest';
      const { rates, date } = await lookup(url, { from, to });
      if (rates?.[to] && Date.now() - Date.parse(date) < 7 * 86400000) return direct(`${from}/${to} · Frankfurter`, `${url}?from=${from}&to=${to}`, `${fmt(value)} ${from} ≈ ${fmt(value * rates[to])} ${to} at the ${date} reference rate (1 ${from} = ${fmt(rates[to])} ${to}).`);
    }
  }
  if (!/\b(?:worth|prices?|stock|shares?|trading|how much|cost|quote|btc|eth)\b/i.test(request)) return;
  const crypto = request.match(/\b(bitcoin|btc|ethereum|eth|litecoin|solana|dogecoin|xrp)\b/i)?.[1]?.toLowerCase();
  if (crypto) {
    const ticker = ({ bitcoin: 'BTC', ethereum: 'ETH', litecoin: 'LTC', solana: 'SOL', dogecoin: 'DOGE' })[crypto] || crypto.toUpperCase();
    const currency = request.match(/\b(USD|EUR|GBP|JPY|AUD|INR|CAD|CHF|euros?|pounds?|yen|rupees?)\b/i)?.[1] ?? 'USD';
    const url = `https://api.coinbase.com/v2/prices/${ticker}-${money(currency)}/spot`;
    const { data } = await lookup(url, {});
    const count = Number(request.match(/([\d.]+)\s*(?:btc|bitcoin|eth|ethereum)\b/i)?.[1] || 1);
    if (data?.amount && Number.isFinite(count)) return direct(`${ticker} spot price · Coinbase`, url, `${fmt(count)} ${ticker} ≈ ${fmt(count * Number(data.amount))} ${data.currency} on Coinbase. Checked ${timestamp(Date.now())}; prices fluctuate.`);
  }
  if (!/\b(stock|shares?|ticker)\b|\$[A-Z]{1,6}\b/i.test(request)) return;
  const company = request.replace(/\b(?:what(?:'s|’s)?|today|right now|is|at|of|for|the|how much|does|are|cost|stock|shares?|ticker|trading|quote|price|live|latest|current)\b/gi, ' ').replace(/['’]s\b|\$/g, '').replace(/\s+/g, ' ').trim();
  if (!company || company.length > 42) return;
  const symbols = await lookup('https://query1.finance.yahoo.com/v1/finance/search', { q: company, quotesCount: 4, newsCount: 0 });
  const match = symbols.quotes?.find(item => /^(EQUITY|ETF)$/.test(item.quoteType) && (item.symbol.toLowerCase() === company.toLowerCase() || (item.longname || item.shortname || '').toLowerCase().includes(company.toLowerCase())));
  if (!match || !/^[A-Z0-9.-]{1,15}$/.test(match.symbol)) return;
  const chart = await lookup('https://query1.finance.yahoo.com/v8/finance/chart/' + match.symbol, { interval: '1d', range: '1d' });
  const m = chart.chart?.result?.[0]?.meta;
  if (m?.regularMarketPrice && m.currency && Date.now() - m.regularMarketTime * 1000 < 7 * 86400000) return direct(`${m.symbol} · Yahoo Finance`, `https://finance.yahoo.com/quote/${m.symbol}/`, `${m.longName || match.shortname} (${m.symbol}): ${fmt(m.regularMarketPrice)} ${m.currency} per share as of ${timestamp(m.regularMarketTime * 1000)}. This regular-session quote may be delayed.`);
}
