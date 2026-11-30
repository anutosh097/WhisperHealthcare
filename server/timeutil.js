// All scheduling is in India Standard Time (UTC+05:30), independent of server TZ.
const IST_OFFSET_MS = 330 * 60 * 1000;

let clockOverride = null; // tests can pin "now"
export function setClock(fn) { clockOverride = fn; }
export function nowMs() { return clockOverride ? clockOverride() : Date.now(); }

function istDate(ms = nowMs()) { return new Date(ms + IST_OFFSET_MS); }

export function todayIST() { return istDate().toISOString().slice(0, 10); }

export function nowMinutesIST() {
  const d = istDate();
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

export function addDays(dateStr, n) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(a, b) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
}

export function weekday(dateStr) { return new Date(`${dateStr}T00:00:00Z`).getUTCDay(); }

export function toMin(hhmm) {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

export function hhmm(min) {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

export function fmtTime(min) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  const ampm = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${ampm}`;
}

const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function fmtDate(dateStr) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  return `${WD[d.getUTCDay()]}, ${d.getUTCDate()} ${MON[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** "today" / "tomorrow" / "Wed, 2 Dec 2026" in English. */
export function fmtDateRelative(dateStr) {
  const diff = daysBetween(todayIST(), dateStr);
  if (diff === 0) return "today";
  if (diff === 1) return "tomorrow";
  return fmtDate(dateStr);
}

export function isoIST(ms = nowMs()) {
  return istDate(ms).toISOString().replace("Z", "+05:30");
}
