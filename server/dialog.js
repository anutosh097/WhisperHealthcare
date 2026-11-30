// Voice dialog state machine.
//
//   collect ──► clarify (hospital / branch / doctor / did-you-mean) ──► collect
//      │
//      └──► offer (one held slot, or 2 nearest alternatives)
//               │  "confirm"  ──► HMS live re-check + book ──► done (booking ID, token)
//               │  "first"/"second" ──► picked slot held ──► offer
//               │  new date/time ──► search again
//               └  "no"/"other" ──► collect (ask for another day/time)
//
// Safety rules (the "main risk" in the brief):
//   * names must resolve to directory entries; ties => clarifying question
//   * every booking needs an explicit spoken/tapped confirmation of a read-back
//   * the final commit re-checks the slot against the live HMS roster

import crypto from "node:crypto";
import { ruleParse, mergeParses, TIME_WINDOWS } from "./nlu.js";
import { resolve, matchOption, doctorsAt } from "./resolver.js";
import { HOSPITALS, SPECIALTIES, doctorById, branchById, hospitalById, branchLabel } from "./directory.js";
import { SlotUnavailableError } from "./hms.js";
import { say, spellId, dateWord, supportedLang, welcome } from "./i18n.js";
import { SPECIALTY_WORDS } from "./lexicon.js";
import { normalize } from "./phonetic.js";
import { todayIST, fmtTime, fmtDate, fmtDateRelative, hhmm, isoIST } from "./timeutil.js";

const LOW_CONFIDENCE = 0.55; // Web Speech confidence (0 = not reported)
const NOISY_DB = -32; // ambient level (dBFS) above which we treat the room as noisy

// ---------------------------------------------------------------- sessions

export class SessionStore {
  constructor({ ttlMs = 30 * 60 * 1000 } = {}) {
    this.ttlMs = ttlMs;
    this.map = new Map();
  }
  create(lang = "hi") {
    const s = {
      id: crypto.randomUUID(),
      lang: supportedLang(lang),
      createdAt: Date.now(),
      lastActive: Date.now(),
      history: [],
      metrics: { startedAt: Date.now(), turns: 0, voiceTurns: 0, typedTurns: 0, tapTurns: 0, bookedAt: null },
    };
    reset(s);
    this.map.set(s.id, s);
    this.gc();
    return s;
  }
  get(id) {
    const s = this.map.get(id);
    if (s) s.lastActive = Date.now();
    return s || null;
  }
  /** Success metrics from the brief: voice-only completion and time-to-booking. */
  metrics() {
    const all = [...this.map.values()].filter((s) => s.metrics.turns > 0);
    const booked = all.filter((s) => s.metrics.bookedAt);
    const voiceOnly = booked.filter((s) => s.metrics.typedTurns === 0 && s.metrics.tapTurns === 0);
    const secs = booked.map((s) => (s.metrics.bookedAt - s.metrics.startedAt) / 1000).sort((a, b) => a - b);
    const median = secs.length ? secs[Math.floor(secs.length / 2)] : null;
    return {
      conversations: all.length,
      bookings: booked.length,
      completionRate: all.length ? booked.length / all.length : null,
      voiceOnlyCompletionRate: all.length ? voiceOnly.length / all.length : null,
      medianSecondsToBooking: median,
      under60s: secs.length ? secs.filter((x) => x < 60).length / secs.length : null,
      avgTurnsToBooking: booked.length ? booked.reduce((a, s) => a + s.metrics.turns, 0) / booked.length : null,
      note: "In-memory, since server start. Targets: >=85% voice-only completion, <60 s to booking.",
    };
  }

  gc() {
    const cutoff = Date.now() - this.ttlMs;
    for (const [id, s] of this.map) if (s.lastActive < cutoff) this.map.delete(id);
  }
}

function reset(s) {
  s.stage = "collect";
  s.req = { hospitalId: null, branchId: null, doctorId: null, specialty: null, date: null, timeMin: null, timeOfDay: null, patient: null };
  s.pending = null;
  s.offer = null;
  s.alts = [];
  s.booking = null;
  s.schedule = null;
  s.lastReply = null;
  s.misses = 0;
}

// ---------------------------------------------------------------- options

const doctorLabel = (d) => `${d.name}, ${SPECIALTIES[d.specialty]}`;

function hospitalOption(h) {
  const cities = [...new Set(h.branches.map((b) => b.city))].join(", ");
  return {
    kind: "hospital", id: h.id, label: h.name, sub: cities,
    spoken: () => `${h.name}, ${cities}`,
    matchTerms: [...new Set([h.name, ...h.aliases, ...h.branches.flatMap((b) => [b.city, ...b.aliases])].map(normalize))]
      .filter((t) => t !== "rubi"), // the ambiguous part itself can't disambiguate
  };
}

function branchOption(b) {
  return {
    kind: "branch", id: b.id, label: `${b.name}, ${b.city}`, sub: b.hospital?.name ?? "",
    spoken: () => `${b.name}, ${b.city}`,
    matchTerms: [b.name, b.city, ...b.aliases].map(normalize),
  };
}

function doctorOption(d, { withHospital = false } = {}) {
  const where = branchLabel(d.branchId);
  const plain = d.name.replace(/^Dr\.?\s*/, "");
  return {
    kind: "doctor", id: d.id, label: d.name, sub: withHospital ? `${SPECIALTIES[d.specialty]} · ${where}` : SPECIALTIES[d.specialty],
    spoken: () => (withHospital ? `${doctorLabel(d)}, ${where}` : doctorLabel(d)),
    matchTerms: [plain, plain.split(" ")[0], SPECIALTIES[d.specialty], ...(SPECIALTY_WORDS[d.specialty] || []),
      ...(withHospital ? [branchById(d.branchId).name, branchById(d.branchId).city, branchById(d.branchId).hospital.name] : [])]
      .map(normalize).filter((t) => t.length > 2),
  };
}

function slotOption(slot) {
  return {
    kind: "slot", id: `${slot.date}|${slot.time}`, label: `${fmtDate(slot.date)} · ${slot.label}`, sub: `Token ${slot.token}`,
    spoken: (lang) => `${dateWord(slot.date, lang)} ${slot.label}`,
    matchTerms: [],
    slot,
  };
}

const spokenList = (options) => (lang) => options.map((o, i) => `${i + 1}) ${o.spoken(lang)}`).join("; ");

// ---------------------------------------------------------------- helpers

function dedupeDoctors(ids) { return [...new Set(ids)].map(doctorById).filter(Boolean); }

function describeTurn(p, res) {
  // Offline "structured English" rendering of what the user asked this turn.
  if (p.english) return p.english;
  if (p.intents.cancel) return "Cancel.";
  const parts = [];
  const d = res.doctors.length === 1 ? doctorById(res.doctors[0].id) : null;
  const h = res.hospitals.length === 1 ? hospitalById(res.hospitals[0].id) : null;
  const b = res.branches.length === 1 ? branchById(res.branches[0].id) : null;
  if (d) parts.push(`with ${d.name}`);
  else if (res.doctors.length > 1) parts.push(`with Dr. ${doctorById(res.doctors[0].id).name.split(" ").pop()} (${res.doctors.length} doctors match)`);
  else if (res.spokenDoctor) parts.push(`with Dr. ${res.spokenDoctor} (not found)`);
  else if (p.specialty) parts.push(`with a ${SPECIALTIES[p.specialty]} doctor`);
  if (h) parts.push(`at ${h.name}${b && b.hospital.id === h.id ? `, ${b.name}` : ""}`);
  else if (b) parts.push(`at ${b.name}, ${b.city}`);
  if (p.date) parts.push(fmtDateRelative(p.date) === "today" || fmtDateRelative(p.date) === "tomorrow" ? fmtDateRelative(p.date) : `on ${fmtDate(p.date)}`);
  if (p.timeMin != null) parts.push(`at ${fmtTime(p.timeMin)}`);
  else if (p.timeOfDay) parts.push(`in the ${p.timeOfDay}`);
  if (p.patient) parts.push(`for my ${p.patient.toLowerCase()}`);
  if (parts.length) return `${p.intents.reject ? "No — " : ""}Book an appointment ${parts.join(" ")}.`;
  if (p.ordinal) return `Option ${p.ordinal}.`;
  if (p.intents.confirm) return "Yes, confirm.";
  if (p.intents.reject) return "No.";
  if (p.intents.repeat) return "Please repeat.";
  if (p.intents.other) return "Another time, please.";
  return "(Could not extract booking details.)";
}

function fields(s) {
  const r = s.req;
  const d = r.doctorId ? doctorById(r.doctorId) : null;
  const h = r.hospitalId ? hospitalById(r.hospitalId) : null;
  const slot = s.booking || s.offer;
  return {
    hospital: r.branchId ? branchLabel(r.branchId) : h?.name ?? null,
    facilityType: h?.type ?? null,
    doctor: d?.name ?? null,
    specialty: d ? SPECIALTIES[d.specialty] : r.specialty ? SPECIALTIES[r.specialty] : null,
    date: slot ? fmtDate(slot.date) : r.date ? fmtDate(r.date) : null,
    time: slot ? (slot.timeLabel || slot.label) : r.timeMin != null ? fmtTime(r.timeMin) : r.timeOfDay ? `Any time (${r.timeOfDay})` : null,
    patient: r.patient,
  };
}

function scheduleView(s) {
  if (!s.schedule || !s.req.doctorId) return null;
  const d = doctorById(s.req.doctorId);
  const sel = s.offer ? s.offer.time : null;
  return {
    doctor: d.name,
    date: s.schedule.date,
    dateLabel: fmtDate(s.schedule.date),
    status: s.schedule.status,
    syncedAt: s.schedule.syncedAt,
    slots: s.schedule.slots.map((x) => ({
      time: x.time, label: x.label, available: x.available, selected: s.offer?.date === s.schedule.date && x.time === sel,
    })),
  };
}

// ---------------------------------------------------------------- engine

export class DialogEngine {
  constructor({ hms, llm = null }) {
    this.hms = hms;
    this.llm = llm;
  }

  start(store, lang) {
    const s = store.create(lang);
    const reply = welcome(s.lang);
    s.lastReply = reply;
    return this.respond(s, reply, { expectsReply: true });
  }

  respond(s, reply, { expectsReply = true, heard = null, understood = null } = {}) {
    s.lastReply = reply;
    const out = {
      sessionId: s.id,
      stage: s.stage,
      lang: s.lang,
      heard,
      understood: understood ? { ...understood, fields: fields(s) } : { english: null, engine: null, fields: fields(s) },
      reply,
      options: s.stage === "clarify" ? s.pending.options.map((o, i) => ({ n: i + 1, label: o.label, sub: o.sub }))
        : s.stage === "offer" && !s.offer ? s.alts.map((o, i) => ({ n: i + 1, label: o.label, sub: o.sub })) : [],
      offer: s.stage === "offer" && s.offer ? {
        ...fields(s), date: s.offer.date, dateLabel: fmtDate(s.offer.date), time: s.offer.time, timeLabel: s.offer.label,
        token: s.offer.token, holdExpiresAt: s.offer.holdExpiresAt,
      } : null,
      booking: s.booking,
      schedule: scheduleView(s),
      expectsReply,
      at: isoIST(),
    };
    s.history.push({ at: out.at, user: heard?.transcript ?? null, english: understood?.english ?? null, reply: reply.english });
    return out;
  }

  async turn(s, input) {
    if (input.lang) s.lang = supportedLang(input.lang);
    s.metrics.turns++;
    if (input.action) s.metrics.tapTurns++;
    else if (input.via === "typed") s.metrics.typedTurns++;
    else s.metrics.voiceTurns++;
    const lang = s.lang;
    const text = String(input.text || "").trim().slice(0, 500);
    const alternatives = (input.alternatives || []).filter((a) => a && a !== text).slice(0, 3).map(String);
    const confidence = Number(input.confidence) || 0;
    const noiseDb = Number.isFinite(input.noiseDb) ? input.noiseDb : null;
    const lowConf = confidence > 0 && confidence < LOW_CONFIDENCE;
    const noisy = noiseDb != null && noiseDb > NOISY_DB;
    const heard = { transcript: text, alternatives, confidence: confidence || null, noiseDb, lowConfidence: lowConf, noisy };

    // ---- parse (tap actions skip speech understanding)
    let p;
    if (input.action) {
      p = ruleParse("");
      if (input.action.type === "choose") p.ordinal = Number(input.action.n);
      if (input.action.type === "confirm") p.intents.confirm = true;
      if (input.action.type === "reject") p.intents.reject = true;
      if (input.action.type === "cancel") p.intents.cancel = true;
      p.english = input.action.type === "choose" ? `Option ${p.ordinal}.` : `(${input.action.type})`;
      p.source = "tap";
      heard.transcript = `[tap: ${input.action.type}${p.ordinal ? ` ${p.ordinal}` : ""}]`;
    } else {
      if (!text) return this.respond(s, say("noise_repeat", lang), { heard });
      const rule = ruleParse(text);
      let llmOut = null;
      if (this.llm?.enabled) {
        const optionLabels = s.stage === "clarify" ? s.pending.options.map((o) => o.label)
          : s.stage === "offer" && !s.offer ? s.alts.map((o) => o.label) : [];
        llmOut = await this.llm.extract({ text, alternatives, lang, today: todayIST(), stage: s.stage, optionLabels });
      }
      p = mergeParses(rule, llmOut);
    }
    const altParses = alternatives.map(ruleParse);
    const res = input.action ? { hospitals: [], branches: [], doctors: [], nearDoctors: [], spokenDoctor: null } : resolve(p, altParses);
    const understood = { english: describeTurn(p, res), engine: p.source };
    const ctx = { p, res, lang, heard, understood, lowConf, noisy };

    // ---- global intents
    if (p.intents.cancel && !p.intents.confirm) {
      this.hms.release(s.id);
      reset(s);
      return this.respond(s, say("cancelled", lang), { expectsReply: false, heard, understood });
    }
    const hasNewInfo = res.hospitals.length || res.doctors.length || res.branches.length || p.date || p.timeMin != null || p.specialty;
    if (p.intents.repeat && s.lastReply && !hasNewInfo) {
      return this.respond(s, s.lastReply, { heard, understood });
    }
    if (s.stage === "done") {
      // a new request after a completed booking starts fresh (language kept)
      if (!hasNewInfo) return this.respond(s, s.lastReply, { heard, understood, expectsReply: false });
      reset(s);
    }

    // ---- stage-specific handling
    if (s.stage === "offer") {
      const r = this.handleOffer(s, ctx);
      if (r) return r;
    }
    if (s.stage === "clarify") {
      const r = this.handleClarify(s, ctx);
      if (r) return r;
    }

    this.merge(s, ctx);
    return this.advance(s, ctx);
  }

  // ------------------------------------------------------------ offer stage
  handleOffer(s, ctx) {
    const { p, res, lang, heard, understood } = ctx;
    const newEntity = res.doctors.length > 0 || res.hospitals.length > 0;
    const newSlotInfo = Boolean(p.date || p.timeMin != null || p.timeOfDay);

    // choosing among offered alternatives (by ordinal or by saying the time)
    if (!s.offer && s.alts.length && !newEntity) {
      let idx = p.ordinal && p.ordinal <= s.alts.length ? p.ordinal - 1 : -1;
      if (idx < 0 && p.timeMin != null) idx = s.alts.findIndex((a) => a.slot.min === p.timeMin && (!p.date || a.slot.date === p.date));
      if (idx < 0 && p.intents.confirm && s.alts.length === 1) idx = 0;
      if (idx >= 0) {
        const slot = s.alts[idx].slot;
        try {
          const hold = this.hms.hold(s.req.doctorId, slot.date, slot.time, s.id);
          s.offer = { ...slot, holdExpiresAt: hold.expiresAt };
          s.alts = [];
          s.schedule = this.hms.getSchedule(s.req.doctorId, slot.date, { sessionId: s.id });
          const d = doctorById(s.req.doctorId);
          return this.respond(s, say("picked_slot", lang, { doctor: d.name, date: (l) => dateWord(slot.date, l), time: slot.label }), { heard, understood });
        } catch (e) {
          if (!(e instanceof SlotUnavailableError)) throw e;
          return this.offerSlots(s, ctx, { prefix: "slot_taken", want: { date: slot.date, min: slot.min } });
        }
      }
    }

    if (s.offer && p.intents.confirm && !p.intents.reject && !newSlotInfo && !newEntity) {
      return this.book(s, ctx);
    }
    if (newSlotInfo && !newEntity) {
      if (p.date) s.req.date = p.date;
      else if (s.offer) s.req.date = s.offer.date; // "make it 11 instead" keeps the day
      if (p.timeMin != null) { s.req.timeMin = p.timeMin; s.req.timeOfDay = null; }
      else if (p.timeOfDay) { s.req.timeOfDay = p.timeOfDay; s.req.timeMin = null; }
      else if (p.date) { s.req.timeMin = null; s.req.timeOfDay = null; }
      this.hms.release(s.id);
      return this.offerSlots(s, ctx);
    }
    if (p.intents.reject || p.intents.other) {
      this.hms.release(s.id);
      s.offer = null;
      s.alts = [];
      s.stage = "collect";
      s.req.date = null; s.req.timeMin = null; s.req.timeOfDay = null;
      return this.respond(s, say("ask_other_time", lang), { heard, understood });
    }
    if (newEntity) {
      // user switched doctor/hospital mid-offer: start resolution again
      this.hms.release(s.id);
      s.offer = null;
      s.alts = [];
      s.stage = "collect";
      return null;
    }
    // didn't understand: re-ask, with the noise prompt if the audio was bad
    s.misses++;
    if (s.offer) {
      const d = doctorById(s.req.doctorId);
      const key = ctx.lowConf || ctx.noisy ? ["noise_repeat"] : [];
      return this.respond(s, say([...key, "confirm_reprompt"], lang, { doctor: d.name, date: (l) => dateWord(s.offer.date, l), time: s.offer.label }), { heard, understood });
    }
    return this.respond(s, say("alts", lang, { options: spokenList(s.alts) }), { heard, understood });
  }

  // ------------------------------------------------------------ clarify stage
  handleClarify(s, ctx) {
    const { p, res, lang, heard, understood } = ctx;
    const { kind, options } = s.pending;
    let idx = null;
    if (kind === "didyoumean") {
      if (p.intents.confirm && !p.intents.reject) idx = 0;
      else if (p.intents.reject) {
        s.pending = null;
        s.stage = "collect";
        return this.respond(s, say("noise_repeat_doctor", lang), { heard, understood });
      }
    }
    if (idx === null && p.ordinal && p.ordinal <= options.length) idx = p.ordinal - 1;
    if (idx === null) idx = matchOption(p, options);
    if (idx !== null) {
      this.applyOption(s, options[idx]);
      ctx.carry = s.pending.carry; // e.g. "Dr. Sharma" said before the branch question
      s.pending = null;
      s.stage = "collect";
      // keep any date/time said in the same breath
      ctx.res = { ...res, hospitals: [], branches: [], doctors: [] };
      return null;
    }
    // a fresh full request overrides the pending question
    if (res.hospitals.length || res.doctors.length) {
      s.pending = null;
      s.stage = "collect";
      return null;
    }
    s.misses++;
    const again = ctx.lowConf || ctx.noisy ? say(["noise_repeat"], lang) : null;
    const base = s.lastReply;
    const reply = again ? { ...base, text: `${again.text} ${base.text}`, english: `${again.english} ${base.english}` } : base;
    return this.respond(s, reply, { heard, understood });
  }

  applyOption(s, o) {
    if (o.kind === "hospital") {
      s.req.hospitalId = o.id; s.req.branchId = null;
      if (s.req.doctorId && branchById(doctorById(s.req.doctorId).branchId).hospital.id !== o.id) s.req.doctorId = null;
    } else if (o.kind === "branch") {
      s.req.branchId = o.id;
      s.req.hospitalId = branchById(o.id).hospital.id;
    } else if (o.kind === "doctor" || o.kind === "didyoumean") {
      const d = doctorById(o.id);
      s.req.doctorId = d.id;
      s.req.branchId = d.branchId;
      s.req.hospitalId = branchById(d.branchId).hospital.id;
    }
  }

  // ------------------------------------------------------------ merge new info
  merge(s, { p, res, carry }) {
    const r = s.req;
    if (p.date) r.date = p.date;
    if (p.timeMin != null) { r.timeMin = p.timeMin; r.timeOfDay = null; }
    else if (p.timeOfDay) { r.timeOfDay = p.timeOfDay; r.timeMin = null; }
    if (p.specialty) r.specialty = p.specialty;
    if (p.patient) r.patient = p.patient;

    s.cand = {
      hospitals: res.hospitals.map((h) => h.id),
      branches: res.branches,
      doctors: res.doctors.map((d) => d.id),
      near: res.nearDoctors.map((d) => d.id),
      spokenDoctor: res.spokenDoctor,
    };
    if (carry && !s.cand.doctors.length) {
      s.cand.doctors = carry.doctors;
      s.cand.near = carry.near;
      s.cand.spokenDoctor = carry.spokenDoctor;
    }
    // A newly named hospital replaces the old one.
    if (s.cand.hospitals.length === 1 && s.cand.hospitals[0] !== r.hospitalId) {
      r.hospitalId = s.cand.hospitals[0];
      r.branchId = null;
      if (r.doctorId && branchById(doctorById(r.doctorId).branchId).hospital.id !== r.hospitalId) r.doctorId = null;
    } else if (s.cand.hospitals.length > 1 && !s.cand.hospitals.includes(r.hospitalId)) {
      r.hospitalId = null; r.branchId = null;
    }
    // A newly named branch of the current hospital
    const sameHospBranches = s.cand.branches.filter((b) => b.hospitalId === r.hospitalId);
    if (r.hospitalId && sameHospBranches.length === 1 && sameHospBranches[0].id !== r.branchId) {
      r.branchId = sameHospBranches[0].id;
      if (r.doctorId && doctorById(r.doctorId).branchId !== r.branchId) r.doctorId = null;
    }
    // A newly named doctor
    if (s.cand.doctors.length && !s.cand.doctors.includes(r.doctorId)) {
      r.doctorId = null;
      const anyInCurrent = s.cand.doctors.some((id) => !r.branchId || doctorById(id).branchId === r.branchId);
      if (!anyInCurrent && !s.cand.hospitals.length) { r.hospitalId = null; r.branchId = null; }
    }
    if (p.specialty && r.doctorId && doctorById(r.doctorId).specialty !== p.specialty && !s.cand.doctors.length) r.doctorId = null;
  }

  // ------------------------------------------------------------ resolution pipeline
  advance(s, ctx) {
    const { lang, heard, understood, lowConf, noisy } = ctx;
    const r = s.req;
    const c = s.cand || { hospitals: [], branches: [], doctors: [], near: [], spokenDoctor: null };
    const ask = (key, vars = {}) => this.respond(s, say(key, lang, vars), { heard, understood });

    // 1. Hospital
    if (!r.hospitalId) {
      let hs = c.hospitals;
      if (hs.length > 1) {
        const narrowed = hs.filter((h) => c.branches.some((b) => b.hospitalId === h)
          || c.doctors.some((d) => branchById(doctorById(d).branchId).hospital.id === h));
        if (narrowed.length) hs = narrowed;
      }
      if (hs.length === 1) {
        r.hospitalId = hs[0];
      } else if (hs.length > 1) {
        return this.clarify(s, ctx, "hospital", hs.map((id) => hospitalOption(hospitalById(id))));
      } else if (c.doctors.length === 1) {
        const d = doctorById(c.doctors[0]);
        r.doctorId = d.id; r.branchId = d.branchId; r.hospitalId = branchById(d.branchId).hospital.id;
      } else if (c.doctors.length > 1) {
        return this.clarify(s, ctx, "doctor", dedupeDoctors(c.doctors).map((d) => doctorOption(d, { withHospital: true })));
      } else if (c.branches.length === 1) {
        r.branchId = c.branches[0].id; r.hospitalId = c.branches[0].hospitalId;
      } else if (c.spokenDoctor || c.near.length) {
        return ask(lowConf || noisy ? "noise_repeat_doctor" : "ask_hospital");
      } else {
        const nothing = !r.specialty && !r.date && r.timeMin == null && !r.timeOfDay && !r.patient;
        if (nothing && (lowConf || noisy)) return ask("noise_repeat");
        if (nothing && heard.transcript && !heard.transcript.startsWith("[tap")) {
          s.misses++;
          return ask(s.misses >= 2 ? "not_understood" : "ask_hospital");
        }
        return ask("ask_hospital");
      }
    }
    const hosp = hospitalById(r.hospitalId);

    // 2. Branch
    if (!r.branchId) {
      if (hosp.branches.length === 1) {
        r.branchId = hosp.branches[0].id;
      } else {
        let bs = c.branches.filter((b) => b.hospitalId === hosp.id).map((b) => b.id);
        if (bs.length !== 1) {
          const docBranches = [...new Set(c.doctors.map((d) => doctorById(d).branchId))]
            .filter((b) => branchById(b).hospital.id === hosp.id);
          if (docBranches.length) bs = bs.length ? bs.filter((b) => docBranches.includes(b)) : docBranches;
          if (!bs.length) bs = docBranches;
        }
        if (bs.length !== 1 && r.specialty && !c.doctors.length) {
          const specBranches = hosp.branches.filter((b) => doctorsAt(b.id, r.specialty).length).map((b) => b.id);
          if (specBranches.length) bs = specBranches;
        }
        if (bs.length === 1) r.branchId = bs[0];
        else {
          const list = (bs.length ? bs : hosp.branches.map((b) => b.id)).map((id) => branchOption(branchById(id)));
          return this.clarify(s, ctx, "branch", list, { hospital: hosp.name });
        }
      }
    }
    const branch = branchById(r.branchId);
    const hospitalName = branchLabel(branch.id);

    // 3. Doctor
    if (!r.doctorId) {
      const here = c.doctors.filter((id) => doctorById(id).branchId === branch.id);
      if (here.length === 1) {
        r.doctorId = here[0];
      } else if (here.length > 1) {
        return this.clarify(s, ctx, "doctor", dedupeDoctors(here).map((d) => doctorOption(d)));
      } else if (c.doctors.length) {
        const name = doctorById(c.doctors[0]).name.replace(/^Dr\.?\s*/, "");
        return ask("doctor_not_found", { name, hospital: hospitalName });
      } else if (c.near.some((id) => doctorById(id).branchId === branch.id)) {
        const d = doctorById(c.near.find((id) => doctorById(id).branchId === branch.id));
        return this.clarify(s, ctx, "didyoumean", [{ ...doctorOption(d), kind: "didyoumean" }]);
      } else if (c.spokenDoctor) {
        return ask(lowConf || noisy ? "noise_repeat_doctor" : "doctor_not_found", { name: c.spokenDoctor, hospital: hospitalName });
      } else if (r.specialty) {
        const specs = doctorsAt(branch.id, r.specialty);
        if (specs.length === 1) r.doctorId = specs[0].id;
        else if (specs.length > 1) return this.clarify(s, ctx, "doctor", specs.map((d) => doctorOption(d)));
        else return ask("no_specialty", { specialty: SPECIALTIES[r.specialty], hospital: hospitalName });
      } else {
        return ask(lowConf || noisy ? "noise_repeat_doctor" : "ask_doctor", { hospital: hospitalName });
      }
    }
    return this.offerSlots(s, ctx);
  }

  clarify(s, ctx, kind, options, vars = {}) {
    s.stage = "clarify";
    s.pending = { kind, options, carry: s.cand };
    const key = { hospital: "clarify_hospital", branch: "clarify_branch", doctor: "clarify_doctor", didyoumean: "did_you_mean" }[kind];
    return this.respond(s, say(key, ctx.lang, { ...vars, options: spokenList(options) }), { heard: ctx.heard, understood: ctx.understood });
  }

  // ------------------------------------------------------------ slots
  offerSlots(s, ctx, { prefix = null, want = null } = {}) {
    const { lang, heard, understood } = ctx;
    const r = s.req;
    const d = doctorById(r.doctorId);
    const hospitalName = branchLabel(d.branchId);
    const w = want || {
      date: r.date || todayIST(),
      min: r.timeMin,
      window: r.timeMin == null && r.timeOfDay ? TIME_WINDOWS[r.timeOfDay] : null,
    };
    const result = this.hms.findSlots(d.id, w, { sessionId: s.id });
    s.schedule = result.day;
    // No day/time asked for: simply offer the earliest open slot.
    if (!want && !result.exact && !r.date && r.timeMin == null && !r.timeOfDay && result.alternatives.length) {
      result.exact = result.alternatives[0];
      if (result.exact.date !== result.day.date) s.schedule = this.hms.getSchedule(d.id, result.exact.date, { sessionId: s.id });
    }
    const pre = prefix ? [prefix] : [];

    if (result.exact) {
      try {
        const hold = this.hms.hold(d.id, result.exact.date, result.exact.time, s.id);
        s.offer = { ...result.exact, holdExpiresAt: hold.expiresAt };
        s.alts = [];
        s.stage = "offer";
        return this.respond(s, say([...pre, "offer_slot"], lang, {
          doctor: d.name, hospital: hospitalName, date: (l) => dateWord(result.exact.date, l), time: result.exact.label,
        }), { heard, understood });
      } catch (e) {
        if (!(e instanceof SlotUnavailableError)) throw e;
        return this.offerSlots(s, ctx, { prefix, want: w }); // lost a race; that slot is now excluded
      }
    }
    if (result.alternatives.length) {
      s.offer = null;
      s.alts = result.alternatives.map(slotOption);
      s.stage = "offer";
      if (result.alternatives[0].date !== result.day.date) {
        s.schedule = this.hms.getSchedule(d.id, result.alternatives[0].date, { sessionId: s.id });
      }
      const reason = result.dayStatus === "leave" ? "leave" : result.dayStatus === "off" ? "off" : "unavailable";
      return this.respond(s, say([...pre, reason, "alts"], lang, {
        doctor: d.name, date: (l) => dateWord(result.requested.date, l), options: spokenList(s.alts),
      }), { heard, understood });
    }
    s.stage = "collect";
    s.offer = null;
    return this.respond(s, say([...pre, "no_slots"], lang, { doctor: d.name }), { heard, understood });
  }

  book(s, ctx) {
    const { lang, heard, understood } = ctx;
    const o = s.offer;
    try {
      const booking = this.hms.book({
        doctorId: s.req.doctorId, date: o.date, time: o.time, sessionId: s.id, patient: s.req.patient, lang,
        transcript: s.history.map((h) => h.user).filter(Boolean).join(" | "),
      });
      s.booking = booking;
      s.stage = "done";
      s.metrics.bookedAt = Date.now();
      s.schedule = this.hms.getSchedule(booking.doctorId, booking.date, { sessionId: s.id });
      s.offer = { ...o };
      return this.respond(s, say("booked", lang, {
        doctor: booking.doctorName, hospital: booking.hospitalName, date: (l) => dateWord(booking.date, l),
        time: booking.timeLabel, token: booking.token, idSpoken: spellId(booking.id),
      }), { heard, understood, expectsReply: false });
    } catch (e) {
      if (!(e instanceof SlotUnavailableError)) throw e;
      // Live re-check failed (stale roster / race): never claim a booking.
      s.offer = null;
      return this.offerSlots(s, ctx, { prefix: "slot_taken", want: { date: o.date, min: o.min } });
    }
  }
}

export { hhmm, HOSPITALS };
