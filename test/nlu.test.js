import { test } from "node:test";
import assert from "node:assert/strict";
import { setClock, addDays, todayIST } from "../server/timeutil.js";
import { ruleParse } from "../server/nlu.js";
import { romanize, normalize, similarity } from "../server/phonetic.js";
import { parseBookingId, makeBookingId } from "../server/hms.js";

setClock(() => Date.UTC(2026, 10, 30, 1, 30)); // Mon 30 Nov 2026, 07:00 IST

test("romanizes all major Indic scripts with one table", () => {
  assert.equal(normalize("शर्मा"), "sarma"); // Devanagari
  assert.equal(normalize("শর্মা"), "sarma"); // Bengali
  assert.ok(similarity(normalize("ਸ਼ਰਮਾ"), "sarma") >= 0.86); // Gurmukhi writes no virama ("sarama")
  assert.equal(normalize("અપોલો"), "apolo"); // Gujarati
  assert.equal(normalize("అపోలో"), "apolo"); // Telugu
  assert.equal(normalize("ಅಪೋಲೋ"), "apolo"); // Kannada
  assert.equal(normalize("ଅପୋଲୋ"), "apolo"); // Odia
  assert.equal(romanize("कल"), "kal"); // word-final schwa deletion
});

test("sound-alike names match across spelling and script variants", () => {
  assert.ok(similarity(normalize("Sharma"), normalize("சர்மா")) >= 0.86);
  assert.ok(similarity(normalize("Mohanty"), normalize("ମହାନ୍ତି")) >= 0.86);
  assert.ok(similarity(normalize("Varghese"), normalize("വർഗീസ്")) >= 0.86);
  assert.equal(similarity(normalize("Sen"), normalize("son")), 0); // short names must be exact
});

test("relative dates in many languages", () => {
  const t1 = addDays(todayIST(), 1);
  for (const s of ["kal", "কাল", "আগামীকাল", "நாளை", "రేపు", "उद्या", "ನಾಳೆ", "આવતીકાલે", "നാളെ", "କାଲି", "tomorrow"]) {
    assert.equal(ruleParse(`${s} appointment`).date, t1, s);
  }
  assert.equal(ruleParse("parso").date, addDays(todayIST(), 2));
  assert.equal(ruleParse("day after tomorrow").date, addDays(todayIST(), 2));
  assert.equal(ruleParse("aaj").date, todayIST());
});

test("clock times, Hindi fractions and time-of-day", () => {
  assert.equal(ruleParse("kal saade das baje").timeMin, 10 * 60 + 30);
  assert.equal(ruleParse("শাম 5 টায়").timeMin, 17 * 60); // clinic hours: 5 => 5 PM
  assert.equal(ruleParse("shaam 6 baje").timeMin, 18 * 60);
  assert.equal(ruleParse("10:30 am").timeMin, 10 * 60 + 30);
  assert.equal(ruleParse("10.45").timeMin, 10 * 60 + 45);
  assert.equal(ruleParse("११ बजे").timeMin, 11 * 60); // Devanagari digits
  assert.equal(ruleParse("paune das baje").timeMin, 9 * 60 + 45);
  assert.equal(ruleParse("subah").timeOfDay, "morning");
  assert.equal(ruleParse("সন্ধ্যায়").timeOfDay, "evening");
  assert.equal(ruleParse("das").timeMin, null); // a bare number is not a time
});

test("confirm / reject / ordinals across languages", () => {
  for (const s of ["haan", "হ্যাঁ", "ஆமாம்", "అవును", "होय", "ಹೌದು", "હા", "അതെ", "ਹਾਂ", "ହଁ", "confirm"]) {
    assert.equal(ruleParse(s).intents.confirm, true, s);
  }
  for (const s of ["nahi", "না", "வேண்டாம்", "వద్దు", "नको", "ಬೇಡ", "ના", "വേണ്ട", "ਨਹੀਂ", "ନା"]) {
    assert.equal(ruleParse(s).intents.reject, true, s);
  }
  assert.equal(ruleParse("pehla wala").ordinal, 1);
  assert.equal(ruleParse("দ্বিতীয়টা").ordinal, 2);
  assert.equal(ruleParse("இரண்டாவது").ordinal, 2);
  assert.equal(ruleParse("2").ordinal, 2);
});

test("patient relation and specialty", () => {
  assert.equal(ruleParse("Amar Baba-r jonno").patient, "Father");
  assert.equal(ruleParse("meri maa ke liye").patient, "Mother");
  assert.equal(ruleParse("dil ka doctor").specialty, "cardiology");
  assert.equal(ruleParse("ত্বক ডাক্তার").specialty, "dermatology");
  assert.equal(ruleParse("MRI scan karwana hai").specialty, "radiology");
});

test("booking IDs carry a check character that catches typos", () => {
  const id = makeBookingId();
  assert.equal(parseBookingId(id), id);
  assert.equal(parseBookingId(id.toLowerCase().replace(/-/g, " ")), id);
  const chars = id.split("");
  const i = 4; // corrupt one character
  chars[i] = chars[i] === "A" ? "B" : "A";
  assert.equal(parseBookingId(chars.join("")), null);
});
