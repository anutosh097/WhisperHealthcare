// Script-agnostic romanization + phonetic fuzzy matching for Indian proper nouns.
//
// All ten major Indic scripts (Devanagari, Bengali, Gurmukhi, Gujarati, Odia,
// Tamil, Telugu, Kannada, Malayalam) share the ISCII-derived Unicode layout:
// every script occupies a 0x80 block, and the same offset inside a block is the
// same phoneme. We exploit that to romanize any of them with ONE table, then
// compare names with a sound-alike key that tolerates the usual ASR / dialect
// variation (aspiration, vowel length, voicing in Tamil, b/v in Bengali, ...).

const INDIC_START = 0x0900;
const INDIC_END = 0x0d7f;

// Scripts whose word-final inherent "a" is silent (Hindi "kal", Bengali "kal").
const SCHWA_DELETING = new Set([0x0900, 0x0980, 0x0a00, 0x0a80]);
// Scripts where the YA letter is pronounced "j" when standalone (Bengali, Odia).
const YA_AS_JA = new Set([0x0980, 0x0b00]);

const VOWELS = {
  0x05: "a", 0x06: "aa", 0x07: "i", 0x08: "ii", 0x09: "u", 0x0a: "uu",
  0x0b: "ri", 0x0c: "li", 0x0d: "e", 0x0e: "e", 0x0f: "e", 0x10: "ai",
  0x11: "o", 0x12: "o", 0x13: "o", 0x14: "au",
};
const MATRAS = {
  0x3e: "aa", 0x3f: "i", 0x40: "ii", 0x41: "u", 0x42: "uu", 0x43: "ri",
  0x44: "rii", 0x45: "e", 0x46: "e", 0x47: "e", 0x48: "ai", 0x49: "o",
  0x4a: "o", 0x4b: "o", 0x4c: "au", 0x4f: "aw",
};
const CONSONANTS = {
  0x15: "k", 0x16: "kh", 0x17: "g", 0x18: "gh", 0x19: "ng", 0x1a: "ch",
  0x1b: "chh", 0x1c: "j", 0x1d: "jh", 0x1e: "ny", 0x1f: "t", 0x20: "th",
  0x21: "d", 0x22: "dh", 0x23: "n", 0x24: "t", 0x25: "th", 0x26: "d",
  0x27: "dh", 0x28: "n", 0x29: "n", 0x2a: "p", 0x2b: "ph", 0x2c: "b",
  0x2d: "bh", 0x2e: "m", 0x2f: "y", 0x30: "r", 0x31: "r", 0x32: "l",
  0x33: "l", 0x34: "zh", 0x35: "v", 0x36: "sh", 0x37: "sh", 0x38: "s",
  0x39: "h",
  // Nukta / extended consonants (Devanagari qa..yya, Bengali/Odia rra, yya ...)
  0x58: "q", 0x59: "kh", 0x5a: "gh", 0x5b: "z", 0x5c: "r", 0x5d: "rh",
  0x5e: "f", 0x5f: "y",
};
const NUKTA_MAP = { j: "z", ph: "f", d: "r", dh: "rh", k: "q", kh: "kh", g: "g" };
// Malayalam chillu letters: consonants with no inherent vowel.
const CHILLU = { 0x7a: "n", 0x7b: "n", 0x7c: "r", 0x7d: "l", 0x7e: "l", 0x7f: "k" };

/** Convert any digits from Indic scripts (and Devanagari) into ASCII digits. */
export function asciiDigits(text) {
  return String(text).replace(/[ऀ-ൿ]/gu, (ch) => {
    const off = ch.codePointAt(0) & 0x7f;
    return off >= 0x66 && off <= 0x6f ? String(off - 0x66) : ch;
  });
}

/** Roughly romanize text written in any Indic script. Latin text passes through. */
export function romanize(text) {
  const out = [];
  let pendingSchwa = false; // a consonant was emitted and still carries inherent "a"
  let lastCons = null; // index in out[] of the last consonant (for nukta)
  let block = 0;

  const flushSchwa = () => {
    if (pendingSchwa) out.push("a");
    pendingSchwa = false;
  };
  const endWord = () => {
    // word-final schwa: silent in Hindi/Bengali/Punjabi/Gujarati/Marathi
    if (pendingSchwa && !SCHWA_DELETING.has(block)) out.push("a");
    pendingSchwa = false;
    lastCons = null;
  };

  const src = String(text).normalize("NFC")
    // Malayalam: doubled RRA is "tt", NA+RRA is "nt"
    .replace(/റ്റ/g, "ട്ട")
    .replace(/ന്റ/g, "ന്ട");
  for (const ch of src) {
    const cp = ch.codePointAt(0);
    if (cp < INDIC_START || cp > INDIC_END) {
      endWord();
      out.push(ch);
      continue;
    }
    block = cp & ~0x7f;
    const off = cp & 0x7f;
    if (off === 0x64 || off === 0x65) { endWord(); out.push(" "); continue; } // danda
    if (off >= 0x66 && off <= 0x6f) { endWord(); out.push(String(off - 0x66)); continue; }
    if (off === 0x4d) { pendingSchwa = false; continue; } // virama / halant
    if (off === 0x3c) { // nukta modifies previous consonant
      if (lastCons === null) continue;
      if (out[lastCons] === "j" && YA_AS_JA.has(block)) out[lastCons] = "y"; // য় / ୟ (NFC splits them)
      else if (NUKTA_MAP[out[lastCons]]) out[lastCons] = NUKTA_MAP[out[lastCons]];
      continue;
    }
    if (MATRAS[off]) { pendingSchwa = false; out.push(MATRAS[off]); continue; }
    if (off === 0x01 || off === 0x02 || off === 0x70) { flushSchwa(); out.push("n"); continue; } // nasal
    if (off === 0x03) { flushSchwa(); out.push("h"); continue; } // visarga / aytham
    if (VOWELS[off]) { flushSchwa(); out.push(VOWELS[off]); continue; }
    if (block === 0x0d00 && CHILLU[off]) { flushSchwa(); out.push(CHILLU[off]); continue; }
    if (block === 0x0980 && off === 0x4e) { flushSchwa(); out.push("t"); continue; } // khanda ta
    let cons = CONSONANTS[off];
    if (cons) {
      flushSchwa();
      if (off === 0x2f && YA_AS_JA.has(block)) {
        // standalone YA is "j" in Bengali/Odia, but as a conjunct (ya-phala) it is a glide
        const prev = out[out.length - 1];
        cons = prev && /[a-z]$/.test(prev) && !/[aeiou]$/.test(prev) ? "y" : "j";
      }
      out.push(cons);
      lastCons = out.length - 1;
      pendingSchwa = true;
      continue;
    }
    // anything else (addak, length marks, avagraha, om...) is ignored
  }
  endWord();
  return out.join("");
}

/** Lower-case, romanize and simplify spelling so variants converge. */
export function normalize(text) {
  let s = romanize(asciiDigits(text))
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9: ]+/g, " ");
  s = s
    .replace(/aa/g, "a")
    .replace(/ii|ee/g, "i")
    .replace(/uu|oo/g, "u")
    .replace(/ph/g, "f")
    .replace(/chh|ch/g, "c")
    .replace(/sh/g, "s")
    .replace(/([kgtdbj])h/g, "$1")
    .replace(/w/g, "v")
    .replace(/g(?=[ei])/g, "j") // English soft g: "general" ~ "জেনারেল" (jenarel)
    .replace(/y\b/g, "i")
    .replace(/([a-z])\1+/g, "$1") // letters only: "11" must stay "11"
    .replace(/\s+/g, " ")
    .trim();
  return s;
}

export function tokens(text) {
  const n = normalize(text);
  return n ? n.split(" ") : [];
}

/** Consonant skeleton: ignores vowels, voicing and b/v so "Sharma"/"Sarma"/"शर्मा" agree. */
export function soundKey(normalized) {
  const s = normalized.replace(/\s+/g, "");
  if (!s) return "";
  const head = s[0];
  const rest = s
    .slice(1)
    .replace(/[aeiouy]/g, "")
    .replace(/g/g, "k").replace(/d/g, "t").replace(/b/g, "p").replace(/v/g, "p")
    .replace(/[jzc]/g, "s").replace(/q/g, "k").replace(/f/g, "p")
    .replace(/(.)\1+/g, "$1");
  // Tamil writes s/ch with one letter (ச), so c/j/z/s share a class.
  const h = head.replace(/[gdbvjzqfc]/, (c) => ({ g: "k", d: "t", b: "p", v: "p", j: "s", z: "s", q: "k", f: "p", c: "s" })[c]);
  return (h + rest).replace(/(.)\1+/g, "$1");
}

export function jaroWinkler(a, b) {
  if (a === b) return 1;
  if (!a.length || !b.length) return 0;
  const range = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1);
  const am = new Array(a.length).fill(false);
  const bm = new Array(b.length).fill(false);
  let matches = 0;
  for (let i = 0; i < a.length; i++) {
    for (let j = Math.max(0, i - range); j < Math.min(b.length, i + range + 1); j++) {
      if (!bm[j] && a[i] === b[j]) { am[i] = bm[j] = true; matches++; break; }
    }
  }
  if (!matches) return 0;
  let t = 0, k = 0;
  for (let i = 0; i < a.length; i++) {
    if (!am[i]) continue;
    while (!bm[k]) k++;
    if (a[i] !== b[k]) t++;
    k++;
  }
  const jaro = (matches / a.length + matches / b.length + (matches - t / 2) / matches) / 3;
  let prefix = 0;
  while (prefix < 4 && a[prefix] === b[prefix]) prefix++;
  return jaro + prefix * 0.1 * (1 - jaro);
}

/** Similarity (0..1) of two already-normalized strings. */
export function similarity(na, nb) {
  if (!na || !nb) return 0;
  const a = na.replace(/\s+/g, "");
  const b = nb.replace(/\s+/g, "");
  if (a === b) return 1;
  const ka = soundKey(a);
  const kb = soundKey(b);
  const short = Math.min(a.length, b.length) <= 3;
  if (short) {
    // Short names ("Sen", "Roy", "Das") must match almost exactly, otherwise
    // ordinary words ("se", "das baje") would be mistaken for doctors.
    // Spelling variants (Roy/Ray/Rai) are listed explicitly as aliases instead.
    return 0;
  }
  // An identical consonant skeleton is strong evidence only when it is long enough.
  // ...and only when the spellings are already broadly similar ("ace kina" is not "Aisha Khan").
  const plain = jaroWinkler(a, b);
  const keyScore = plain < 0.78 ? 0 : ka === kb ? (ka.length >= 3 ? 0.93 : 0.8) : jaroWinkler(ka, kb) * 0.9;
  let s = Math.max(plain, keyScore);
  const ratio = Math.min(a.length, b.length) / Math.max(a.length, b.length);
  if (ratio < 0.6) s *= 0.8;
  return s;
}

/**
 * Best match of a (normalized, possibly multi-word) alias inside a token list.
 * Tries windows of n-1..n+1 tokens, also glued together ("salt lake" ~ "saltlake").
 * Returns { score, start, end }.
 */
export function bestWindowMatch(alias, toks) {
  const n = alias.split(" ").length;
  let best = { score: 0, start: -1, end: -1 };
  for (let size = Math.max(1, n - 1); size <= n + 1; size++) {
    for (let i = 0; i + size <= toks.length; i++) {
      const window = toks.slice(i, i + size).join(" ");
      // glued/split windows ("saltlake" vs "salt lake") are weaker evidence
      const score = similarity(alias, window) * (size === n ? 1 : 0.95);
      if (score > best.score) best = { score, start: i, end: i + size };
    }
  }
  return best;
}
