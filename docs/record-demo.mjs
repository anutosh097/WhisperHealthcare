// Records a scripted walkthrough of the Whisper Healthcare frontend.
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.BASE || "http://localhost:3100";
const OUT = process.argv[2];
const W = 1366, H = 820;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--autoplay-policy=no-user-gesture-required"] });
const context = await browser.newContext({
  viewport: { width: W, height: H },
  recordVideo: { dir: OUT, size: { width: W, height: H } },
  locale: "en-IN",
});

// Caption overlay so the silent video explains itself.
await context.addInitScript(() => {
  try { localStorage.setItem("wh.autoListen", "0"); } catch {}
  window.__caption = (title, text) => {
    let el = document.getElementById("__cap");
    if (!el) {
      el = document.createElement("div");
      el.id = "__cap";
      el.style.cssText = "position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:99999;max-width:1100px;" +
        "background:rgba(11,59,60,.94);color:#fff;font:600 19px/1.35 'Segoe UI',Arial,sans-serif;padding:12px 22px;" +
        "border-radius:12px;box-shadow:0 6px 24px rgba(0,0,0,.3);text-align:center;pointer-events:none;transition:opacity .25s";
      document.documentElement.appendChild(el);
    }
    if (!title && !text) { el.style.opacity = "0"; return; }
    el.style.opacity = "1";
    el.innerHTML = (title ? `<div style="font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#9fe0d4;margin-bottom:3px">${title}</div>` : "") +
      `<div style="font-weight:500">${text}</div>`;
  };
});

const page = await context.newPage();
let last = null;
page.on("response", async (r) => {
  if (r.url().includes("/api/turn") || r.url().endsWith("/api/session")) {
    try { last = await r.json(); } catch {}
  }
});

const caption = (title, text, ms = 3200) => page.evaluate(([a, b]) => window.__caption(a, b), [title, text]).then(() => wait(ms));
const input = () => page.locator('input[aria-label="Type your request"]');

async function say(text, note) {
  await caption("Patient says", note ? `“${text}”<br><span style="font-size:15px;color:#cfeee8">${note}</span>` : `“${text}”`, 600);
  const box = input();
  if (!(await box.isVisible())) {
    const sum = page.getByText("Type instead of speaking");
    await sum.scrollIntoViewIfNeeded();
    await sum.click();
    await wait(300);
  }
  await box.scrollIntoViewIfNeeded();
  await box.click();
  await box.fill("");
  await box.pressSequentially(text, { delay: 38 });
  await wait(400);
  const resp = page.waitForResponse((r) => r.url().includes("/api/turn"));
  await box.press("Enter");
  await resp;
  await wait(900);
  await page.locator(".assistant").scrollIntoViewIfNeeded();
  await wait(2200);
  return last;
}

async function show(selector, title, text, ms = 3600) {
  const el = page.locator(selector).first();
  if (await el.count()) await el.scrollIntoViewIfNeeded();
  await caption(title, text, ms);
}

async function tap(locator, title, text) {
  await locator.scrollIntoViewIfNeeded();
  await caption(title, text, 1600);
  const resp = page.waitForResponse((r) => r.url().includes("/api/turn"));
  await locator.click();
  await resp;
  await wait(2200);
  return last;
}

// Go from clarifying questions to an offer, answering naturally.
async function untilOffer(r, answers) {
  for (const a of answers) {
    if (!r || r.offer || r.booking) break;
    if (r.options?.length) await show(".card.options", "Ambiguity handled", "More than one match, so the assistant asks one short question with numbered choices.");
    r = await say(a.text, a.note);
  }
  return r;
}

// ---------------------------------------------------------------- scenes
await page.goto(BASE + "/", { waitUntil: "networkidle" });
await wait(800);
await caption("Whisper Healthcare", "Book a doctor's appointment in India by speaking in your own language.", 3600);
await show(".langs", "10 Indian languages + Indian English", "Pick a language once. Mixed speech such as Hinglish or Tanglish works without switching.", 3600);
await show(".mic", "One big microphone button", "Tap and speak, or turn on hands-free mode and just say “Namaste”. In this recording the speech is typed in, because a screen recorder has no microphone.", 4800);

// Scene 1: Hindi, branch ambiguity, verbal confirm.
await page.locator('button.lang[lang="hi"]').click();
await wait(1500);
let r = await say("Mujhe kal subah Apollo Hospital mein Dr. Sharma ke saath appointment chahiye", "(Hindi: I need an appointment with Dr. Sharma at Apollo Hospital tomorrow morning)");
await show(".card.understood", "Speech → structured English", "The request is turned into English fields for the hospital: hospital, doctor, date and time.", 4200);
r = await untilOffer(r, [{ text: "Delhi wala", note: "(the Delhi one)" }, { text: "pehla", note: "(the first one)" }, { text: "pehla", note: "(the first one)" }]);
if (r?.offer) {
  await show(".card.offer", "Live schedule checked", "The doctor's live roster is checked. The slot is held for 3 minutes and read back aloud in Hindi, with an English card for reception.", 4600);
  if (await page.locator(".card.schedule").count()) await show(".card.schedule", "Doctor's day at a glance", "Free, already booked, and the patient's slot.", 3400);
  r = await say("haan, confirm karo", "(yes, confirm it)");
}
if (r?.booking) {
  await show(".card.slip", "Booked: verified ID and token", "Booking ID with a check character, token number, and buttons to replay or share via WhatsApp or SMS.", 5200);
}
const firstId = r?.booking?.id;

// Scene 2: Bengali, three Dr. Roys, nearest alternatives.
const newBtn = page.getByRole("button", { name: "New booking" });
if (await newBtn.count()) { await newBtn.scrollIntoViewIfNeeded(); await caption("", "Next: a Bengali speaker, and a request that needs alternatives.", 1800); await newBtn.click(); await wait(1500); }
await page.locator('button.lang[lang="bn"]').scrollIntoViewIfNeeded();
await page.locator('button.lang[lang="bn"]').click();
await wait(1500);
r = await say("Amar Baba-r jonno Ruby General Hospital-e Dr. Sen-er slot ache kina dekho", "(Bengali + English: check if Dr. Sen has a slot at Ruby General Hospital for my father)");
r = await untilOffer(r, [{ text: "prothom ta", note: "(the first one)" }, { text: "prothom ta", note: "(the first one)" }]);
if (r?.offer) {
  await show(".card.offer", "Reply in Bengali, card in English", "The patient hears the details in Bengali; family and reception read the English card. “For my father” is recorded as the patient.", 4600);
  // Ask for a time that is already booked, so the app offers the 2 nearest free slots.
  const dir0 = await (await fetch(BASE + "/api/directory")).json();
  const d0 = dir0.flatMap((h) => h.branches.flatMap((b) => b.doctors)).find((d) => d.name === r.offer.doctor);
  let want = "11:45";
  if (d0) {
    const sch = await (await fetch(`${BASE}/api/schedule/${d0.id}/${r.offer.date}`)).json();
    const t = sch.slots.find((x) => !x.available && x.time > r.offer.time && x.time < "12:00" && x.time !== r.offer.time);
    if (t) want = t.time;
  }
  r = await say(`na, ${want}-e hobe?`, `(No, can it be at ${want}?)`);
  console.log("after ask", want, r?.stage, r?.options?.length, !!r?.offer);
  if (r?.options?.length) {
    await show(".card.options", "2 nearest free slots", `${want} is already booked, so the two nearest free slots are offered instead.`, 4600);
    r = await say("prothom ta", "(the first one)");
  }
  if (r?.offer) {
    // The main risk: the slot gets taken through another channel before the patient confirms.
    const dir = await (await fetch(BASE + "/api/directory")).json();
    const docs = dir.flatMap((h) => h.branches.flatMap((b) => b.doctors));
    const doc = docs.find((d) => d.name === r.offer.doctor);
    if (doc) {
      await show(".card.offer", "Main risk: stale schedules", "Meanwhile, the hospital's call centre books this exact slot for someone else…", 4000);
      await fetch(BASE + "/api/dev/take-slot", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ doctorId: doc.id, date: r.offer.date, time: r.offer.time }) });
    }
    r = await say("hyan, confirm", "(yes, confirm)");
    console.log("after confirm", r?.stage, !!r?.booking, r?.reply?.english);
    if (!r?.booking) {
      await show(".assistant", "No false confirmation", "The booking re-checks the live roster in the same step. The slot is gone, so the app says so and offers the nearest alternatives.", 5200);
      r = await untilOffer(r, [{ text: "prothom ta", note: "(the first one)" }]);
      if (r?.offer) r = await say("hyan", "(yes)");
    }
  }
}
if (r?.booking) await show(".card.slip", "Confirmed only after a live re-check", "A booking is confirmed only after the hospital system agrees the slot is still free.", 4600);
const bookingId = r?.booking?.id || firstId;

// Scene 3: reception verification.
if (bookingId) {
  await page.goto(`${BASE}/verify?id=${encodeURIComponent(bookingId)}`, { waitUntil: "networkidle" });
  await wait(1200);
  await caption("Reception desk", `Hospital staff check booking ${bookingId}. It is re-verified live against the hospital system.`, 5200);
  const box = page.locator('input[aria-label="Booking ID"]');
  const bad = bookingId.slice(0, -1) + (bookingId.endsWith("A") ? "B" : "A");
  await box.fill("");
  await box.pressSequentially(bad, { delay: 50 });
  await page.getByRole("button", { name: "Check" }).click();
  await wait(1500);
  await caption("Typo caught", "One mistyped character is caught immediately by the check character.", 3800);
}
await caption("Whisper Healthcare", "Speak your language. Get a verified appointment.", 3500);

const video = page.video();
await context.close();
await browser.close();
const src = await video.path();
fs.renameSync(src, path.join(OUT, "raw.webm"));
console.log("saved", path.join(OUT, "raw.webm"), "lastBooking", bookingId);
