// Optional Claude-powered translation + extraction.
//
// Enabled when ANTHROPIC_API_KEY / ANTHROPIC_AUTH_TOKEN is set or NLU_ENGINE=claude.
// Claude converts code-mixed regional speech into (a) a faithful English
// translation and (b) structured JSON fields. It never decides availability or
// confirms bookings: names it returns are re-matched against the directory and
// all slot data comes from the HMS.

import Anthropic from "@anthropic-ai/sdk";
import { HOSPITALS, DOCTORS, SPECIALTIES, branchLabel } from "./directory.js";

const MODEL = process.env.CLAUDE_MODEL || "claude-opus-5-5";
const nullable = (schema) => ({ anyOf: [schema, { type: "null" }] });

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "english_translation", "intent", "hospital", "branch_or_city", "doctor_name", "specialty",
    "date", "time", "time_of_day", "patient_relation", "option_number",
  ],
  properties: {
    english_translation: { type: "string", description: "Faithful English translation of what the user said." },
    intent: {
      type: "string",
      enum: ["book", "check_availability", "confirm", "reject", "choose_option", "change", "repeat", "cancel", "other"],
    },
    hospital: nullable({ type: "string", description: "Hospital / diagnostic centre as named, romanized; directory spelling if it clearly matches." }),
    branch_or_city: nullable({ type: "string" }),
    doctor_name: nullable({ type: "string", description: "Doctor's name only (no title), romanized." }),
    specialty: nullable({ type: "string", enum: Object.keys(SPECIALTIES) }),
    date: nullable({ type: "string", description: "YYYY-MM-DD" }),
    time: nullable({ type: "string", description: "HH:MM 24-hour, only if a clock time was said" }),
    time_of_day: nullable({ type: "string", enum: ["morning", "afternoon", "evening", "night"] }),
    patient_relation: nullable({ type: "string", description: "Who the appointment is for, in English (e.g. Father), if said." }),
    option_number: nullable({ type: "integer", description: "1-based option the user picked when choosing from a list." }),
  },
};

function directoryText() {
  const lines = [];
  for (const h of HOSPITALS) {
    for (const b of h.branches) {
      const docs = DOCTORS.filter((d) => d.branchId === b.id).map((d) => `${d.name} (${SPECIALTIES[d.specialty]})`);
      lines.push(`- ${branchLabel(b.id)}: ${docs.join("; ")}`);
    }
  }
  return lines.join("\n");
}

// Stable system prompt (cache-friendly): no dates or per-request values here.
const SYSTEM = `You are the speech-understanding component of a voice app that books doctor appointments in India.
Users speak Hindi, Bengali, Tamil, Telugu, Marathi, Kannada, Gujarati, Malayalam, Punjabi, Odia or Indian English, often code-mixed (Hinglish, Tanglish, Benglish), and the text you get is raw speech-recognition output that may be in native script, romanized, or mixed, with recognition errors on proper nouns.

Return:
- english_translation: a faithful, natural English translation of the utterance. Do not add information.
- intent and the structured fields. Use null for anything not said. Never guess a doctor or hospital that was not mentioned.
- Relative dates ("kal", "naalai", "repu", "agamikal") are resolved against the date given in the request. In a booking context Hindi/Punjabi "kal" means tomorrow.
- If the user is answering a question (see "Conversation state"), map answers like "first one", "pehla", "prothom", "Salt Lake branch" to option_number when they clearly refer to a listed option.
- For names, prefer the directory spelling when the spoken name is a plausible mishearing of a directory entry; otherwise romanize what was heard.

Directory (hospital, branch: doctors):
${directoryText()}`;

export class ClaudeNLU {
  constructor() {
    this.enabled = Boolean(
      process.env.NLU_ENGINE === "claude" ||
      (process.env.NLU_ENGINE !== "rules" && (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN)),
    );
    this.model = MODEL;
    this.client = this.enabled ? new Anthropic({ timeout: 15_000, maxRetries: 1 }) : null;
    this.useFallbacks = true;
  }

  async extract({ text, alternatives = [], lang, today, stage, optionLabels = [] }) {
    if (!this.enabled) return null;
    const user = [
      `Today's date (IST): ${today}`,
      `Selected language: ${lang}`,
      `Conversation state: ${stage}${optionLabels.length ? `; options offered: ${optionLabels.map((o, i) => `${i + 1}) ${o}`).join(" ")}` : ""}`,
      `ASR transcript: ${text}`,
      alternatives.length ? `ASR alternatives: ${alternatives.join(" | ")}` : "",
    ].filter(Boolean).join("\n");

    const params = {
      model: this.model,
      max_tokens: 2048,
      system: SYSTEM,
      messages: [{ role: "user", content: user }],
      output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
    };

    let response;
    try {
      response = this.useFallbacks
        ? await this.client.beta.messages.create({
          ...params,
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
        })
        : await this.client.messages.create(params);
    } catch (err) {
      if (err instanceof Anthropic.BadRequestError && this.useFallbacks) {
        // e.g. platform without server-side fallbacks: retry once without them
        this.useFallbacks = false;
        return this.extract({ text, alternatives, lang, today, stage, optionLabels });
      }
      if (err instanceof Anthropic.AuthenticationError) {
        console.warn("Claude auth failed; continuing with offline rules.");
        this.enabled = false;
      } else if (err instanceof Anthropic.RateLimitError) {
        console.warn("Claude rate limited; using offline rules for this turn.");
      } else if (err instanceof Anthropic.APIError) {
        console.warn(`Claude API error ${err.status}; using offline rules.`);
      } else {
        console.warn("Claude unavailable; using offline rules:", err.message);
      }
      return null;
    }

    if (response.stop_reason === "refusal" || response.stop_reason === "max_tokens") return null;
    const block = response.content.find((b) => b.type === "text");
    if (!block) return null;
    try {
      return JSON.parse(block.text);
    } catch {
      return null;
    }
  }
}
