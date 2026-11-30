// Matches spoken (and/or LLM-extracted) names against the hospital directory.
// This is the guard against misheard proper nouns: nothing is booked unless it
// maps to a real directory entry with high phonetic similarity, and ties are
// surfaced to the user as a clarifying question instead of being guessed.

import { HOSPITALS, DOCTORS, branchById } from "./directory.js";
import { normalize, tokens, bestWindowMatch } from "./phonetic.js";

export const MATCH = 0.86; // accept
export const NEAR = 0.74; // "did you mean ...?"
const TIE = 0.015;

const prep = (aliases) => [...new Set(aliases.map(normalize).filter(Boolean))];

// Generic words would make "Sterling Hospital" look like "Apollo Hospital".
const GENERIC = /\b(hospitals?|clinic|diagnostics?|medcity|centre|center)\b/g;
const HOSP_INDEX = HOSPITALS.map((h) => ({
  id: h.id,
  aliases: prep([h.name, ...h.aliases].map((a) => a.toLowerCase().replace(GENERIC, " ").trim())),
}));
const BRANCH_INDEX = HOSPITALS.flatMap((h) => h.branches.map((b) => ({
  id: b.id, hospitalId: h.id, aliases: prep([b.name, ...b.aliases]),
})));
const DOCTOR_INDEX = DOCTORS.map((d) => {
  const plain = normalize(d.name.replace(/^Dr\.?\s*/i, ""));
  const surname = plain.split(" ").pop();
  return {
    id: d.id,
    branchId: d.branchId,
    aliases: prep([plain, ...d.aliases]).map((a) => ({
      a,
      // single short words and bare first names need a "Dr"/"डॉक्टर" cue nearby
      needsTitle: !a.includes(" ") && (a.length <= 3 || a !== surname),
    })),
  };
});

function scoreAlias(alias, sources, { needsTitle = false } = {}) {
  let best = 0;
  for (const src of sources) {
    if (!src.toks.length) continue;
    const m = bestWindowMatch(alias, src.toks);
    if (m.score <= 0) continue;
    if (needsTitle && !src.trusted && src.toks.length > 3) {
      const ok = src.titles.some((t) => t >= m.start - 2 && t <= m.end);
      if (!ok) continue;
    }
    // Prefer the more specific alias ("Ruby General" over just "Ruby").
    const bonus = m.score >= 0.9 ? 0.05 * (alias.split(" ").length - 1) : 0;
    best = Math.max(best, m.score * (src.weight ?? 1) + bonus);
  }
  return best;
}

function ranked(entries, threshold = MATCH) {
  const sorted = entries.filter((e) => e.score >= threshold).sort((a, b) => b.score - a.score);
  if (!sorted.length) return [];
  return sorted.filter((e) => e.score >= sorted[0].score - TIE);
}

// Case/possessive endings glued to names in speech: Bengali "Sen-er"/"সেনের",
// Tamil "Ramanukku", Telugu "Reddy-ki", Kannada "Gowdaru", Odia "Mohantynka" ...
const SUFFIXES = ["avaru", "garu", "ukku", "idam", "nka", "nte", "ere", "er", "ku", "ki", "ke", "ge", "ne", "ra", "re", "ar", "r", "e"];
const STOP = new Set(["ke", "ka", "ki", "ko", "se", "er", "e", "r", "ji", "sab", "sahab", "saheb", "babu", "garu", "sir", "madam", "ma", "am"]);

function stripSuffixes(toks) {
  return toks.map((t) => {
    for (const suf of SUFFIXES) if (t.length - suf.length >= 3 && t.endsWith(suf)) return t.slice(0, -suf.length).replace(/y$/, "i"); // same rule as normalize()
    return t;
  });
}

/**
 * parse: output of ruleParse/mergeParses; altParses: rule parses of ASR alternatives.
 * Returns top-tied candidates for hospitals, branches and doctors.
 */
export function resolve(parse, altParses = []) {
  const transcriptSources = [
    { toks: parse.toks, titles: parse.titles },
    { toks: stripSuffixes(parse.toks), titles: parse.titles, weight: 0.98 },
    ...altParses.map((p) => ({ toks: p.toks, titles: p.titles, weight: 0.97 })),
  ];
  const n = parse.llmNames || {};
  const hospSources = [...transcriptSources];
  const branchSources = [...transcriptSources];
  const docSources = [...transcriptSources];
  if (n.hospital) hospSources.push({ toks: tokens(n.hospital), titles: [], trusted: true });
  if (n.branch) branchSources.push({ toks: tokens(n.branch), titles: [], trusted: true });
  if (n.hospital) branchSources.push({ toks: tokens(n.hospital), titles: [], trusted: true });
  if (n.doctor) docSources.push({ toks: tokens(n.doctor.replace(/^(dr\.?|doctor)\s*/i, "")), titles: [], trusted: true });

  const hospitals = ranked(HOSP_INDEX.map((h) => ({
    id: h.id, score: Math.max(...h.aliases.map((a) => scoreAlias(a, hospSources))),
  })));
  // All branches above threshold (not only ties): a city can match several.
  const branches = BRANCH_INDEX.map((b) => ({
    id: b.id, hospitalId: b.hospitalId, score: Math.max(...b.aliases.map((a) => scoreAlias(a, branchSources))),
  })).filter((b) => b.score >= MATCH).sort((a, b) => b.score - a.score);

  const docScores = DOCTOR_INDEX.map((d) => ({
    id: d.id,
    branchId: d.branchId,
    score: Math.max(...d.aliases.map(({ a, needsTitle }) => scoreAlias(a, docSources, { needsTitle }))),
  }));
  const doctors = ranked(docScores);

  // What the user called the doctor (for "couldn't find Dr. X"): words after a title.
  let spokenDoctor = n.doctor || null;
  if (!spokenDoctor && parse.titles.length) {
    const t = parse.titles[0];
    const name = [];
    for (const tok of parse.toks.slice(t + 1, t + 2)) {
      if (STOP.has(tok)) break;
      name.push(tok);
    }
    spokenDoctor = name.join(" ").replace(/\b\w/g, (c) => c.toUpperCase()) || null;
  }
  // Near misses ("did you mean ...?") only for a name the user explicitly gave.
  let nearDoctors = [];
  if (!doctors.length && spokenDoctor) {
    const nameSrc = [{ toks: stripSuffixes(tokens(spokenDoctor)), titles: [], trusted: true }];
    nearDoctors = DOCTOR_INDEX.map((d) => ({
      id: d.id, branchId: d.branchId, score: Math.max(...d.aliases.map(({ a }) => scoreAlias(a, nameSrc))),
    })).filter((d) => d.score >= NEAR).sort((a, b) => b.score - a.score).slice(0, 2);
  }

  return { hospitals, branches, doctors, nearDoctors, spokenDoctor };
}

/** Scores free speech against a list of option match-terms (for clarifications). */
export function matchOption(parse, options) {
  const sources = [{ toks: parse.toks, titles: parse.titles, trusted: true }];
  const n = parse.llmNames || {};
  for (const v of [n.hospital, n.branch, n.doctor]) if (v) sources.push({ toks: tokens(v), titles: [], trusted: true });
  const scored = options.map((o, i) => ({
    i, score: Math.max(0, ...o.matchTerms.map((t) => scoreAlias(t, sources))),
  }));
  const top = ranked(scored);
  return top.length === 1 ? top[0].i : null;
}

export function doctorsAt(branchId, specialty = null) {
  return DOCTORS.filter((d) => d.branchId === branchId && (!specialty || d.specialty === specialty));
}

export function hospitalOfBranch(branchId) {
  return branchById(branchId)?.hospital.id ?? null;
}

export { prep as normalizeAliases };
