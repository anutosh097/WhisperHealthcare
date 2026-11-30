// Hospital Management System adapter.
//
// MockHMS simulates a hospital's live appointment roster. A real integration
// (HL7 FHIR Appointment/Slot, ABDM, or a vendor HMS API) implements the same
// four methods: getSchedule, hold, book, verify. The dialog layer never
// trusts cached data for the final booking: book() re-checks the slot live
// inside one synchronous step, so a stale roster can never yield a false
// confirmation.

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { doctorById, branchById, branchLabel, SPECIALTIES } from "./directory.js";
import { todayIST, nowMinutesIST, addDays, weekday, toMin, hhmm, fmtTime, fmtDate, nowMs, isoIST } from "./timeutil.js";

export class SlotUnavailableError extends Error {
  constructor(msg = "Slot is no longer available") { super(msg); this.code = "SLOT_UNAVAILABLE"; }
}

const HOLD_MS = 3 * 60 * 1000;
const MIN_LEAD_MIN = 30; // can't book a slot starting in < 30 minutes
const BOOKING_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; // Crockford base32

function seeded(str) {
  // deterministic 0..1 from a string: simulates other patients' existing bookings
  const h = crypto.createHash("sha1").update(str).digest();
  return h.readUInt32BE(0) / 0xffffffff;
}

function checkChar(body) {
  let sum = 0;
  for (let i = 0; i < body.length; i++) sum += BOOKING_ALPHABET.indexOf(body[i]) * (i + 1);
  return BOOKING_ALPHABET[sum % 32];
}

export function makeBookingId() {
  let body = "";
  const bytes = crypto.randomBytes(7);
  for (const b of bytes) body += BOOKING_ALPHABET[b % 32];
  const id = body + checkChar(body);
  return `WH-${id.slice(0, 4)}-${id.slice(4)}`;
}

/** Normalizes a typed/spoken booking ID and validates its check character. */
export function parseBookingId(raw) {
  const s = String(raw || "").toUpperCase().replace(/[^0-9A-Z]/g, "").replace(/^WH/, "")
    .replace(/O/g, "0").replace(/[IL]/g, "1");
  if (s.length !== 8) return null;
  if ([...s].some((c) => !BOOKING_ALPHABET.includes(c))) return null;
  if (checkChar(s.slice(0, 7)) !== s[7]) return null;
  return `WH-${s.slice(0, 4)}-${s.slice(4)}`;
}

export class MockHMS {
  constructor({ bookingsFile = null, prebookedRatio = 0.45 } = {}) {
    this.bookingsFile = bookingsFile;
    this.prebookedRatio = prebookedRatio;
    this.bookings = new Map(); // id -> booking
    this.slotIndex = new Map(); // "doctor|date|HH:MM" -> booking id
    this.holds = new Map(); // "doctor|date|HH:MM" -> { sessionId, expires }
    this.external = new Set(); // slots taken by other channels (call centre, walk-in)
    this.load();
  }

  load() {
    if (!this.bookingsFile || !fs.existsSync(this.bookingsFile)) return;
    try {
      for (const b of JSON.parse(fs.readFileSync(this.bookingsFile, "utf8"))) {
        this.bookings.set(b.id, b);
        if (b.status === "confirmed") this.slotIndex.set(`${b.doctorId}|${b.date}|${b.time}`, b.id);
      }
    } catch (e) {
      console.warn("Could not read bookings file:", e.message);
    }
  }

  persist() {
    if (!this.bookingsFile) return;
    fs.mkdirSync(path.dirname(this.bookingsFile), { recursive: true });
    fs.writeFileSync(this.bookingsFile, JSON.stringify([...this.bookings.values()], null, 2));
  }

  /** Builds all slots for a doctor/day and their live availability. */
  getSchedule(doctorId, date, { sessionId = null } = {}) {
    const doc = doctorById(doctorId);
    if (!doc) throw new Error(`Unknown doctor ${doctorId}`);
    const today = todayIST();
    const base = { doctorId, date, syncedAt: isoIST(), slots: [] };
    if (date < today) return { ...base, status: "past" };
    const offset = Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
    if ((doc.leaveOffsets || []).includes(offset)) return { ...base, status: "leave" };
    if (!doc.roster.days.includes(weekday(date))) return { ...base, status: "off" };

    const cutoff = date === today ? nowMinutesIST() + MIN_LEAD_MIN : -1;
    const now = nowMs();
    let index = 0;
    for (const [s, e] of doc.roster.sessions) {
      for (let m = toMin(s); m + doc.roster.slotMins <= toMin(e); m += doc.roster.slotMins) {
        const time = hhmm(m);
        const key = `${doctorId}|${date}|${time}`;
        const hold = this.holds.get(key);
        const heldByOther = hold && hold.expires > now && hold.sessionId !== sessionId;
        const prebooked = seeded(key) < this.prebookedRatio;
        const available = m > cutoff && !prebooked && !this.slotIndex.has(key) && !this.external.has(key) && !heldByOther;
        base.slots.push({ time, min: m, label: fmtTime(m), token: ++index, available });
      }
    }
    return { ...base, status: "open" };
  }

  /**
   * Finds the requested slot (or the best slot in a time window) and the next
   * closest alternatives, scanning forward up to `horizonDays`.
   * want: { date, min? (exact minute), window?: [from,to] }
   */
  findSlots(doctorId, want, { sessionId = null, alternatives = 2, horizonDays = 14 } = {}) {
    const today = todayIST();
    const date = want.date && want.date >= today ? want.date : today;
    const day = this.getSchedule(doctorId, date, { sessionId });
    const target = want.min ?? (want.window ? want.window[0] : null);

    let exact = null;
    if (day.status === "open") {
      if (want.min != null) {
        exact = day.slots.find((s) => s.min === want.min && s.available) || null;
      } else if (want.window) {
        exact = day.slots.find((s) => s.available && s.min >= want.window[0] && s.min < want.window[1]) || null;
      } else {
        exact = day.slots.find((s) => s.available) || null;
      }
    }

    // Alternatives: closest available slots to the requested time, same day
    // first (by distance), then following days in order.
    const alts = [];
    if (!exact) {
      if (day.status === "open") {
        const sameDay = day.slots.filter((s) => s.available)
          .sort((a, b) => Math.abs(a.min - (target ?? 0)) - Math.abs(b.min - (target ?? 0)));
        for (const s of sameDay.slice(0, alternatives)) alts.push({ date, ...s });
      }
      for (let i = 1; alts.length < alternatives && i <= horizonDays; i++) {
        const d = addDays(date, i);
        const sch = this.getSchedule(doctorId, d, { sessionId });
        if (sch.status !== "open") continue;
        const free = sch.slots.filter((s) => s.available)
          .sort((a, b) => Math.abs(a.min - (target ?? a.min)) - Math.abs(b.min - (target ?? b.min)) || a.min - b.min);
        for (const s of free) {
          if (alts.length >= alternatives) break;
          alts.push({ date: d, ...s });
        }
      }
    }
    return {
      requested: { date, min: want.min ?? null, window: want.window ?? null },
      dayStatus: day.status,
      exact: exact ? { date, ...exact } : null,
      alternatives: alts,
      day,
    };
  }

  /** Soft-holds a slot for HOLD_MS while the patient confirms. */
  hold(doctorId, date, time, sessionId) {
    const key = `${doctorId}|${date}|${time}`;
    const sch = this.getSchedule(doctorId, date, { sessionId });
    const slot = sch.slots.find((s) => s.time === time);
    if (!slot || !slot.available) throw new SlotUnavailableError();
    for (const [k, h] of this.holds) if (h.sessionId === sessionId) this.holds.delete(k);
    this.holds.set(key, { sessionId, expires: nowMs() + HOLD_MS });
    return { key, expiresAt: isoIST(nowMs() + HOLD_MS) };
  }

  release(sessionId) {
    for (const [k, h] of this.holds) if (h.sessionId === sessionId) this.holds.delete(k);
  }

  /** Atomic: live re-check + commit. Node runs this synchronously, so no interleaving. */
  book({ doctorId, date, time, sessionId, patient = null, lang = "en", transcript = null }) {
    const sch = this.getSchedule(doctorId, date, { sessionId });
    const slot = sch.slots.find((s) => s.time === time);
    if (sch.status !== "open" || !slot || !slot.available) throw new SlotUnavailableError();
    const doc = doctorById(doctorId);
    const branch = branchById(doc.branchId);
    let id;
    do id = makeBookingId(); while (this.bookings.has(id));
    const booking = {
      id,
      status: "confirmed",
      doctorId,
      doctorName: doc.name,
      specialty: SPECIALTIES[doc.specialty],
      hospitalId: branch.hospital.id,
      branchId: branch.id,
      hospitalName: branchLabel(branch.id),
      facilityType: branch.hospital.type,
      date,
      dateLabel: fmtDate(date),
      time,
      timeLabel: fmtTime(slot.min),
      token: slot.token,
      patient,
      language: lang,
      sourceTranscript: transcript,
      createdAt: isoIST(),
      verifiedAgainstHmsAt: isoIST(),
    };
    this.bookings.set(id, booking);
    this.slotIndex.set(`${doctorId}|${date}|${time}`, id);
    this.release(sessionId);
    this.persist();
    return booking;
  }

  /** Re-verifies a booking against the live roster. */
  verify(rawId) {
    const id = parseBookingId(rawId);
    if (!id) return { valid: false, reason: "INVALID_ID" };
    const b = this.bookings.get(id);
    if (!b) return { valid: false, reason: "NOT_FOUND", id };
    const holder = this.slotIndex.get(`${b.doctorId}|${b.date}|${b.time}`);
    const sch = this.getSchedule(b.doctorId, b.date);
    const ok = b.status === "confirmed" && holder === id && sch.status !== "leave";
    return {
      valid: ok,
      reason: ok ? "CONFIRMED" : sch.status === "leave" ? "DOCTOR_ON_LEAVE" : "NOT_CONFIRMED",
      checkedAt: isoIST(),
      booking: b,
    };
  }

  /** Demo hook: another channel (call centre / walk-in) takes a slot. */
  takeExternally(doctorId, date, time) {
    this.external.add(`${doctorId}|${date}|${time}`);
  }
}
