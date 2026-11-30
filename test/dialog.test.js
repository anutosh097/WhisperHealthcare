import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { setClock, addDays, todayIST, weekday } from "../server/timeutil.js";
import { MockHMS, parseBookingId } from "../server/hms.js";
import { DialogEngine, SessionStore } from "../server/dialog.js";
import { DOCTORS } from "../server/directory.js";

// Pin "now" to Mon 30 Nov 2026, 07:00 IST so rosters are deterministic.
setClock(() => Date.UTC(2026, 10, 30, 1, 30));

let hms, engine, store;
beforeEach(() => {
  hms = new MockHMS({ prebookedRatio: 0 }); // every slot free unless a test takes it
  engine = new DialogEngine({ hms, llm: null });
  store = new SessionStore();
});

async function chat(lang, ...utterances) {
  const start = engine.start(store, lang);
  const s = store.get(start.sessionId);
  const outs = [];
  for (const u of utterances) {
    const input = typeof u === "string" ? { text: u, confidence: 0.9 } : u;
    outs.push(await engine.turn(s, input));
  }
  return { s, outs, last: outs[outs.length - 1] };
}

const tomorrow = () => addDays(todayIST(), 1);

test("Hindi (Hinglish): ambiguous Apollo branch -> clarify -> offer -> confirm -> verified booking", async () => {
  const { outs, last } = await chat(
    "hi",
    "Mujhe kal subah Apollo Hospital mein Dr. Sharma ke saath appointment chahiye",
    "Delhi wala",
    "haan confirm kar do",
  );
  assert.equal(outs[0].stage, "clarify");
  assert.equal(outs[0].reply.key, "clarify_branch");
  assert.equal(outs[0].options.length, 2);
  assert.equal(outs[1].stage, "offer");
  assert.equal(outs[1].offer.doctor, "Dr. Ramesh Sharma");
  assert.equal(outs[1].offer.date, tomorrow());
  assert.equal(outs[1].offer.time, "09:00"); // first morning slot
  assert.match(outs[1].reply.text, /कन्फर्म/); // spoken in Hindi
  assert.match(outs[1].reply.english, /Say 'Confirm' to book/);
  assert.equal(last.stage, "done");
  assert.ok(parseBookingId(last.booking.id));
  assert.equal(last.booking.token, 1);
  const v = hms.verify(last.booking.id);
  assert.equal(v.valid, true);
});

test("Devanagari script input works the same as romanized input", async () => {
  const { outs } = await chat("hi", "मुझे कल सुबह अपोलो हॉस्पिटल में डॉक्टर शर्मा के साथ अपॉइंटमेंट चाहिए", "पहला");
  assert.equal(outs[0].reply.key, "clarify_branch");
  assert.equal(outs[1].stage, "offer");
  assert.ok(outs[1].offer.doctor.includes("Sharma"));
});

test("Bengali: Ruby General + Dr. Sen for father -> direct offer", async () => {
  const { last } = await chat("bn", "Amar Baba-r jonno Ruby General Hospital-e Dr. Sen-er slot ache kina dekho");
  assert.equal(last.stage, "offer");
  assert.equal(last.offer.doctor, "Dr. Partha Sen");
  assert.equal(last.offer.patient, "Father");
  assert.match(last.reply.text, /কনফার্ম/);
});

test("Bengali script with possessive suffix (সেনের) resolves Dr. Sen", async () => {
  const { last } = await chat("bn", "আমার বাবার জন্য রুবি জেনারেল হাসপাতালে ডাক্তার সেনের স্লট আছে কিনা দেখো");
  assert.equal(last.stage, "offer");
  assert.equal(last.offer.doctor, "Dr. Partha Sen");
});

test("two Dr. Roys at the same branch -> clarifying question, resolved by specialty", async () => {
  const { outs } = await chat("bn", "AMRI Salt Lake e Dr Roy er appointment kal", "heart er doctor");
  assert.equal(outs[0].reply.key, "clarify_doctor");
  assert.equal(outs[0].options.length, 2); // Dhakuria's Dr. Roy is excluded by branch
  assert.equal(outs[1].stage, "offer");
  assert.equal(outs[1].offer.doctor, "Dr. Anirban Roy");
});

test("ambiguous hospital name (two 'Ruby' hospitals) -> clarify hospital by city", async () => {
  const { outs } = await chat("mr", "Ruby hospital madhe appointment pahije", "Pune");
  assert.equal(outs[0].reply.key, "clarify_hospital");
  assert.equal(outs[1].stage, "collect");
  assert.equal(outs[1].reply.key, "ask_doctor");
  assert.match(outs[1].understood.fields.hospital, /Ruby Hall/);
});

test("requested slot taken -> two nearest alternatives -> pick second -> book", async () => {
  const date = tomorrow();
  hms.takeExternally("d-gsingh", date, "10:30");
  const { outs, last } = await chat("pa", "kal saade das baje Fortis Mohali Dr Gurpreet Singh", "dusra", "confirm");
  assert.equal(outs[0].reply.key, "unavailable+alts");
  assert.equal(outs[0].options.length, 2);
  // nearest open slots to 10:30 are 10:15 and 10:45
  assert.deepEqual(outs[0].options.map((o) => o.label.split(" · ")[1]).sort(), ["10:15 AM", "10:45 AM"]);
  assert.equal(outs[1].reply.key, "picked_slot");
  assert.equal(last.stage, "done");
});

test("doctor on leave -> says so and offers next slots", async () => {
  const leaveDate = addDays(todayIST(), 3);
  const doc = DOCTORS.find((d) => d.id === "d-rsharma");
  assert.ok(doc.leaveOffsets.includes(3));
  const { s, last } = await chat("en", "Apollo Delhi Dr Ramesh Sharma");
  s.req.date = leaveDate; // user then asks for that day
  const r = await engine.turn(s, { text: `on ${leaveDate.slice(8)} ${["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"][Number(leaveDate.slice(5, 7)) - 1]}`, confidence: 0.9 });
  assert.equal(last.stage, "offer");
  assert.equal(r.reply.key, "leave+alts");
  assert.ok(r.options.length >= 1);
});

test("stale roster: slot taken by another channel after the offer -> no false confirmation", async () => {
  const { s, outs } = await chat("hi", "Apollo Delhi Dr Ramesh Sharma kal 11 baje");
  assert.equal(outs[0].stage, "offer");
  hms.takeExternally("d-rsharma", outs[0].offer.date, outs[0].offer.time);
  const r = await engine.turn(s, { text: "confirm", confidence: 0.9 });
  assert.notEqual(r.stage, "done");
  assert.equal(r.booking, null);
  assert.match(r.reply.key, /^slot_taken/);
});

test("a held slot is not offered to a second patient", async () => {
  const a = await chat("en", "Apollo Delhi Dr Ramesh Sharma tomorrow 11 am");
  const b = await chat("en", "Apollo Delhi Dr Ramesh Sharma tomorrow 11 am");
  assert.equal(a.last.offer.time, "11:00");
  assert.equal(b.last.stage, "offer");
  assert.equal(b.last.offer, null); // 11:00 is on hold for patient A
  assert.equal(b.last.reply.key, "unavailable+alts");
});

test("noisy audio + unknown doctor name -> asks to repeat the doctor's name", async () => {
  const { last } = await chat("hi", { text: "Apollo Delhi mein doctor xyzabc", confidence: 0.4, noiseDb: -20 });
  assert.equal(last.reply.key, "noise_repeat_doctor");
});

test("clear audio + unknown doctor name -> says the doctor was not found", async () => {
  const { last } = await chat("en", { text: "Apollo Delhi doctor Xyzabc", confidence: 0.95 });
  assert.equal(last.reply.key, "doctor_not_found");
});

test("near-miss doctor name -> 'did you mean' -> yes", async () => {
  const { outs } = await chat("en", "Apollo Hyderabad doctor Venkat Reddi", "yes");
  // "Reddi" is a close variant; either matched directly or confirmed via did-you-mean
  const offered = outs.find((o) => o.stage === "offer");
  assert.ok(offered);
  assert.equal(offered.offer.doctor, "Dr. Venkat Reddy");
});

test("specialty instead of doctor name", async () => {
  const { last } = await chat("ta", "நாளை அப்போலோ சென்னை குழந்தை டாக்டர்");
  assert.equal(last.stage, "offer");
  assert.equal(last.offer.doctor, "Dr. Lakshmi Subramanian");
});

test("cancel resets the conversation", async () => {
  const { last } = await chat("hi", "Apollo Delhi Dr Ramesh Sharma kal", "rehne do, cancel");
  assert.equal(last.reply.key, "cancelled");
  assert.equal(last.stage, "collect");
});

test("tap actions work as an alternative to voice", async () => {
  const { s, outs } = await chat("en", "AMRI Salt Lake doctor Roy tomorrow");
  assert.equal(outs[0].stage, "clarify");
  const r1 = await engine.turn(s, { action: { type: "choose", n: 2 } });
  assert.equal(r1.offer.doctor, "Dr. Sudipta Roy");
  const r2 = await engine.turn(s, { action: { type: "confirm" } });
  assert.equal(r2.stage, "done");
});

test("weekday roster respected (Dr. Sudipta Roy sits Tue/Thu/Sat only)", async () => {
  const { last } = await chat("en", "AMRI Salt Lake doctor Sudipta Roy");
  const wd = weekday(last.offer.date);
  assert.ok([2, 4, 6].includes(wd));
});
