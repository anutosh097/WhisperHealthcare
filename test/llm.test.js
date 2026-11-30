import { test } from "node:test";
import assert from "node:assert/strict";
import { setClock, addDays, todayIST } from "../server/timeutil.js";
import { ClaudeNLU } from "../server/llm.js";
import { MockHMS } from "../server/hms.js";
import { DialogEngine, SessionStore } from "../server/dialog.js";

setClock(() => Date.UTC(2026, 10, 30, 1, 30));

function fakeClaude(payload, { stop = "end_turn" } = {}) {
  const nlu = new ClaudeNLU();
  nlu.enabled = true;
  nlu.client = {
    beta: { messages: { create: async (params) => {
      nlu.lastParams = params;
      return { stop_reason: stop, content: [{ type: "text", text: JSON.stringify(payload) }] };
    } } },
  };
  return nlu;
}

const base = {
  english_translation: "", intent: "book", hospital: null, branch_or_city: null, doctor_name: null, specialty: null,
  date: null, time: null, time_of_day: null, patient_relation: null, option_number: null,
};

test("Claude extraction is used for translation, but names are still matched against the directory", async () => {
  const tomorrow = addDays(todayIST(), 1);
  const llm = fakeClaude({
    ...base,
    english_translation: "I need an appointment with Dr. Karthik Raman at Apollo Chennai tomorrow at 10 AM.",
    hospital: "Apollo", branch_or_city: "Chennai", doctor_name: "Karthik Raman", date: tomorrow, time: "10:00",
  });
  const engine = new DialogEngine({ hms: new MockHMS({ prebookedRatio: 0 }), llm });
  const store = new SessionStore();
  const s = store.get(engine.start(store, "ta").sessionId);
  // a garbled transcript the offline rules alone could not resolve
  const r = await engine.turn(s, { text: "அப்போ லோ கார்த்திக் ராமன் நாளை பத்து மணி", confidence: 0.8 });
  assert.equal(r.understood.engine, "claude");
  assert.match(r.understood.english, /Karthik Raman/);
  assert.equal(r.offer.doctor, "Dr. Karthik Raman");
  assert.equal(r.offer.time, "10:00");
  // request shape
  assert.equal(llm.lastParams.model, "claude-opus-5-5");
  assert.equal(llm.lastParams.output_config.format.type, "json_schema");
  assert.deepEqual(llm.lastParams.betas, ["server-side-fallback-2026-07-01"]);
  assert.ok(!llm.lastParams.system.includes(todayIST()), "system prompt must stay cache-stable");
});

test("a doctor invented by the model is rejected (not in directory)", async () => {
  const llm = fakeClaude({ ...base, hospital: "Apollo", branch_or_city: "Delhi", doctor_name: "Zorawar Fakename" });
  const engine = new DialogEngine({ hms: new MockHMS({ prebookedRatio: 0 }), llm });
  const store = new SessionStore();
  const s = store.get(engine.start(store, "hi").sessionId);
  const r = await engine.turn(s, { text: "Apollo Delhi doctor ...", confidence: 0.9 });
  assert.notEqual(r.stage, "offer");
  assert.equal(r.reply.key, "doctor_not_found");
});

test("refusal or malformed output falls back to offline rules", async () => {
  const llm = fakeClaude(base, { stop: "refusal" });
  assert.equal(await llm.extract({ text: "x", lang: "hi", today: todayIST(), stage: "collect" }), null);
  const engine = new DialogEngine({ hms: new MockHMS({ prebookedRatio: 0 }), llm });
  const store = new SessionStore();
  const s = store.get(engine.start(store, "hi").sessionId);
  const r = await engine.turn(s, { text: "Apollo Delhi Dr Ramesh Sharma kal", confidence: 0.9 });
  assert.equal(r.understood.engine, "rules");
  assert.equal(r.stage, "offer");
});
