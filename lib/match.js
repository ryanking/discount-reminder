// Pure functions shared by the extension and the node tests. No chrome.* here.

export function normalizeHost(host) {
  return String(host || '').trim().toLowerCase().replace(/\.$/, '').replace(/^www\./, '');
}

// "garmin.com, https://www.mammut.com/us" -> ["garmin.com", "mammut.com"]
export function parseDomains(value) {
  return String(value || '')
    .split(/[,\s]+/)
    .map((d) => d.trim().toLowerCase()
      .replace(/^[a-z]+:\/\//, '')
      .replace(/[/?#].*$/, '')
      .replace(/:\d+$/, '')
      .replace(/^www\./, '')
      .replace(/\.$/, ''))
    .filter(Boolean);
}

// Accepts "2027-10-27", "2027-10", "10/27/2027". Returns "YYYY-MM-DD" or null.
export function toIsoDate(value) {
  const s = String(value || '').trim();
  let m = s.match(/^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/);
  if (m) {
    const day = m[3] || lastDayOfMonth(+m[1], +m[2]);
    return `${m[1]}-${pad(m[2])}-${pad(day)}`;
  }
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return `${m[3]}-${pad(m[1])}-${pad(m[2])}`;
  return null;
}

function lastDayOfMonth(y, mo) {
  return new Date(Date.UTC(y, mo, 0)).getUTCDate();
}
function pad(n) {
  return String(n).padStart(2, '0');
}

export function todayIso(now = new Date()) {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function isExpired(entry, today) {
  const d = toIsoDate(entry.expires);
  return Boolean(d && d < today);
}

export function isActive(entry) {
  const s = String(entry.status || 'active').trim().toLowerCase();
  return s === '' || s === 'active';
}

// A row's `for` is "shared" (or blank) or one person's name. With no person set,
// the browser shows every row.
export function isForPerson(entry, person) {
  const f = String(entry.for || 'shared').trim().toLowerCase();
  const p = String(person || '').trim().toLowerCase();
  return f === '' || f === 'shared' || !p || f === p;
}

export function isVisible(entry, { person, today }) {
  return isActive(entry) && isForPerson(entry, person) && !isExpired(entry, today);
}

export function hostMatchesDomain(host, domain) {
  return host === domain || host.endsWith('.' + domain);
}

export function matchEntries(hostname, entries, { person, today = todayIso() } = {}) {
  const host = normalizeHost(hostname);
  if (!host) return [];
  return entries.filter((e) =>
    isVisible(e, { person, today }) &&
    parseDomains(e.domains).some((d) => hostMatchesDomain(host, d)));
}

export function hostnameFromUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.hostname : '';
  } catch {
    return '';
  }
}

export function isSafeLink(url) {
  return /^https?:\/\//i.test(String(url || '').trim());
}
