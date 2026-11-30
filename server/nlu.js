// Understanding layer: turns a (possibly code-mixed, any-script) transcript
// into structured fields. Two engines:
//   1. ruleParse  - offline, deterministic, always runs (lexicon + romanizer)
//   2. Claude     - optional (llm.js); better translation & extraction of
//                   free-form speech. Its output is merged on top of the rules.
// Proper nouns are NEVER trusted from either engine directly: they are always
// re-matched against the hospital directory in resolver.js.

import { asciiDigits, normalize } from "./phonetic.js";
import {
  LEX, NUMBER_WORDS, SPECIALTY_WORDS, RELATION_WORDS, WEEKDAY_WORDS, hasAny,
} from "./lexicon.js";
import { todayIST, addDays, weekday } from "./timeutil.js";

export const TIME_WINDOWS = {
  morning: [6 * 60, 12 * 60],
  afternoon: [12 * 60, 16 * 60],
  evening: [16 * 60, 21 * 60],
  night: [19 * 60, 23 * 60],
};

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Prepares raw ASR text: Indic digits -> ASCII, "10.30"/"10:30am" -> "10:30 am". */
export function prepare(text) {
  return asciiDigits(String(text || ""))
    .replace(/(\d{1,2})[.](\d{2})\b/g, "$1:$2")
    .replace(/(\d)([a-zA-Zऀ-ൿ])/g, "$1 $2");
}

function numberAt(tok) {
  if (/^\d{1,2}(:\d{2})?$/.test(tok)) {
    const [h, m] = tok.split(":").map(Number);
    return { h, m: m ?? null, colon: tok.includes(":") };
  }
  if (NUMBER_WORDS.has(tok)) return { h: NUMBER_WORDS.get(tok), m: null, colon: false };
  return null;
}

function parseDate(norm, toks) {
  const today = todayIST();
  if (hasAny(norm, LEX.dayAfter)) return addDays(today, 2);
  if (hasAny(norm, LEX.tomorrow)) return addDays(today, 1);
  if (hasAny(norm, LEX.today)) return today;
  for (let wd = 0; wd < 7; wd++) {
    if (hasAny(norm, WEEKDAY_WORDS[wd])) {
      let delta = (wd - weekday(today) + 7) % 7;
      if (delta === 0) delta = 7;
      return addDays(today, delta);
    }
  }
  // "5 december", "december 5", "5 tarikh"
  for (let i = 0; i < toks.length; i++) {
    const n = /^\d{1,2}$/.test(toks[i]) ? Number(toks[i]) : null;
    if (!n || n < 1 || n > 31) continue;
    const next = toks[i + 1] || "";
    const prev = toks[i - 1] || "";
    const mi = MONTHS.findIndex((m) => next.startsWith(m) || prev.startsWith(m));
    // "tarikh"/"tareekh"/"তারিখ" all normalize to "tarik"; Telugu "tedi"
    const isTarikh = next.startsWith("tarik") || next === "tedi" || next === "date";
    if (mi >= 0 || isTarikh) {
      const [y, m] = today.split("-").map(Number);
      let month = mi >= 0 ? mi + 1 : m;
      let year = y;
      let candidate = `${year}-${String(month).padStart(2, "0")}-${String(n).padStart(2, "0")}`;
      if (candidate < today) {
        if (mi >= 0) year += 1; else { month = month === 12 ? 1 : month + 1; if (month === 1) year += 1; }
        candidate = `${year}-${String(month).padStart(2, "0")}-${String(n).padStart(2, "0")}`;
      }
      if (!Number.isNaN(Date.parse(`${candidate}T00:00:00Z`))) return candidate;
    }
  }
  return null;
}

function parseTimeOfDay(norm) {
  if (hasAny(norm, LEX.afternoon)) return "afternoon";
  if (hasAny(norm, LEX.evening)) return "evening";
  if (hasAny(norm, LEX.night)) return "night";
  if (hasAny(norm, LEX.morning)) return "morning";
  return null;
}

function parseTime(toks, timeOfDay) {
  const markers = new Set(LEX.hourMarker);
  const half = new Set(LEX.half);
  const qPast = new Set(LEX.quarterPast);
  const qTo = new Set(LEX.quarterTo);
  // Pass 1: digits ("11 am", "10:30"); pass 2: number words ("das baje").
  // Words need a marker right after them: English "at" normalizes like Hindi "aath" (8).
  for (const pass of [1, 2]) for (let i = 0; i < toks.length; i++) {
    const isDigit = /^\d/.test(toks[i]);
    if ((pass === 1) !== isDigit) continue;
    const num = numberAt(toks[i]);
    if (!num) continue;
    const next = toks[i + 1] || "";
    const next2 = toks[i + 2] || "";
    const prev = toks[i - 1] || "";
    const marked = markers.has(next) || (isDigit && (markers.has(next2) || markers.has(`${next} ${next2}`)));
    const modified = half.has(prev) || qPast.has(prev) || qTo.has(prev);
    if (!num.colon && !marked && !modified) continue;
    let { h, m } = num;
    if (h > 24 || (m != null && m > 59)) continue;
    if (m == null) m = 0;
    if (half.has(prev)) m = 30;
    else if (qPast.has(prev)) m = 15;
    else if (qTo.has(prev)) { h -= 1; m = 45; }
    const ampm = [next, next2].find((t) => t === "am" || t === "pm");
    if (ampm === "pm" && h < 12) h += 12;
    else if (ampm === "am" && h === 12) h = 0;
    else if (!ampm && h < 12) {
      if (timeOfDay === "afternoon" || timeOfDay === "evening" || timeOfDay === "night") h += 12;
      else if (!timeOfDay && h >= 1 && h <= 7) h += 12; // "5 baje" at a clinic means 5 PM
    }
    return h * 60 + m;
  }
  // special Hindi fractions: dedh (1:30), dhai (2:30)
  const t = toks.join(" ");
  if (/\b(ded|dedh)\b/.test(t)) return 13 * 60 + 30;
  if (/\b(dai|dhai)\b/.test(t)) return 14 * 60 + 30;
  return null;
}

function parseSpecialty(norm) {
  let best = null;
  let bestCount = 0;
  for (const [code, words] of Object.entries(SPECIALTY_WORDS)) {
    const count = words.filter((w) => ` ${norm} `.includes(` ${w} `)).length;
    if (count > bestCount) { best = code; bestCount = count; }
  }
  return best;
}

// Case endings that may be glued to a relation word ("babar", "appavukku", "aaila").
const REL_SUFFIXES = new Set(["r", "er", "ar", "ke", "ki", "ka", "ko", "ku", "uku", "vuku", "la", "na", "ne", "nu", "ni",
  "ra", "re", "ji", "ce", "ci", "ca", "nte", "nka", "ge", "ije", "ige", "ila", "ala"]);

function parsePatient(toks) {
  for (const [rel, words] of Object.entries(RELATION_WORDS)) {
    for (const tok of toks) {
      if (words.some((w) => tok === w || (w.length >= 3 && tok.startsWith(w) && REL_SUFFIXES.has(tok.slice(w.length))))) return rel;
    }
  }
  return null;
}

function parseOrdinal(norm, toks) {
  if (hasAny(norm, LEX.ord1)) return 1;
  if (hasAny(norm, LEX.ord2)) return 2;
  if (hasAny(norm, LEX.ord3)) return 3;
  // short answers: "1", "option 2", "number two", "ek"
  const content = toks.filter((t) => !["option", "number", "no", "nambar", "nombor", "wala", "vala", "ta", "ti", "the"].includes(t));
  if (content.length === 1) {
    const n = /^\d$/.test(content[0]) ? Number(content[0]) : NUMBER_WORDS.get(content[0]);
    if (n >= 1 && n <= 5) return n;
  }
  return null;
}

/** Indexes of doctor-title tokens ("dr", "डॉक्टर", "ডাক্তার" ...). */
function titlePositions(toks) {
  const titles = new Set(LEX.doctorTitle);
  return toks.map((t, i) => (titles.has(t) ? i : -1)).filter((i) => i >= 0);
}

/** Offline parse. Always available, no network. */
export function ruleParse(text) {
  const prepared = prepare(text);
  const norm = normalize(prepared);
  const toks = norm ? norm.split(" ") : [];
  const timeOfDay = parseTimeOfDay(norm);
  const timeMin = parseTime(toks, timeOfDay);
  return {
    norm,
    toks,
    date: parseDate(norm, toks),
    timeMin,
    timeOfDay,
    specialty: parseSpecialty(norm),
    patient: parsePatient(toks),
    ordinal: parseOrdinal(norm, toks),
    titles: titlePositions(toks),
    intents: {
      confirm: hasAny(norm, LEX.confirm),
      reject: hasAny(norm, LEX.reject),
      cancel: hasAny(norm, LEX.cancel),
      repeat: hasAny(norm, LEX.repeat),
      other: hasAny(norm, LEX.other),
    },
  };
}

/** Merges a Claude extraction (if any) over the rule parse. */
export function mergeParses(rule, llm) {
  if (!llm) return { ...rule, source: "rules", english: null, llmNames: null };
  const timeMin = llm.time && /^\d{2}:\d{2}$/.test(llm.time)
    ? Number(llm.time.slice(0, 2)) * 60 + Number(llm.time.slice(3))
    : rule.timeMin;
  const intent = llm.intent;
  return {
    ...rule,
    source: "claude",
    english: llm.english_translation || null,
    date: llm.date && /^\d{4}-\d{2}-\d{2}$/.test(llm.date) ? llm.date : rule.date,
    timeMin,
    timeOfDay: llm.time_of_day || rule.timeOfDay,
    specialty: llm.specialty || rule.specialty,
    patient: llm.patient_relation || rule.patient,
    ordinal: llm.option_number ?? rule.ordinal,
    intents: {
      confirm: intent === "confirm" || (rule.intents.confirm && intent !== "reject" && intent !== "cancel"),
      reject: intent === "reject" || (rule.intents.reject && intent !== "confirm"),
      cancel: intent === "cancel",
      repeat: intent === "repeat" || rule.intents.repeat,
      other: intent === "change" || rule.intents.other,
    },
    llmNames: {
      hospital: llm.hospital || null,
      branch: llm.branch_or_city || null,
      doctor: llm.doctor_name || null,
    },
  };
}
