import express from "express";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MockHMS, parseBookingId } from "./hms.js";
import { DialogEngine, SessionStore } from "./dialog.js";
import { ClaudeNLU } from "./llm.js";
import { LANGUAGES } from "./i18n.js";
import { HOSPITALS, DOCTORS, SPECIALTIES, branchLabel } from "./directory.js";
import { todayIST, isoIST } from "./timeutil.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");

export function createApp({
  hms = new MockHMS({ bookingsFile: path.join(root, "data", "bookings.json") }),
  llm = new ClaudeNLU(),
} = {}) {
  const app = express();
  const sessions = new SessionStore({ ttlMs: 24 * 60 * 60 * 1000 });
  const engine = new DialogEngine({ hms, llm });
  const demo = process.env.DEMO_MODE !== "off";

  app.use(express.json({ limit: "32kb" }));

  app.get("/api/config", (_req, res) => {
    res.json({
      languages: LANGUAGES,
      nluEngine: llm.enabled ? `claude (${llm.model})` : "offline rules",
      demo,
      today: todayIST(),
    });
  });

  app.get("/api/directory", (_req, res) => {
    res.json(HOSPITALS.map((h) => ({
      id: h.id, name: h.name, type: h.type,
      branches: h.branches.map((b) => ({
        id: b.id, label: branchLabel(b.id), city: b.city,
        doctors: DOCTORS.filter((d) => d.branchId === b.id).map((d) => ({ id: d.id, name: d.name, specialty: SPECIALTIES[d.specialty] })),
      })),
    })));
  });

  app.post("/api/session", (req, res) => {
    res.json(engine.start(sessions, req.body?.lang));
  });

  app.post("/api/turn", async (req, res, next) => {
    try {
      const s = sessions.get(req.body?.sessionId);
      if (!s) return res.status(404).json({ error: "SESSION_EXPIRED" });
      const { text, alternatives, confidence, noiseDb, lang, action, via } = req.body;
      res.json(await engine.turn(s, { text, alternatives, confidence, noiseDb, lang, action, via }));
    } catch (e) {
      next(e);
    }
  });

  app.get("/api/metrics", (_req, res) => res.json(sessions.metrics()));

  // Verification for receptionists / family: re-checks against the live HMS.
  app.get("/api/bookings/:id/verify", (req, res) => {
    const result = hms.verify(req.params.id);
    res.status(result.reason === "INVALID_ID" ? 400 : result.reason === "NOT_FOUND" ? 404 : 200).json(result);
  });

  app.get("/api/schedule/:doctorId/:date", (req, res) => {
    try {
      res.json(hms.getSchedule(req.params.doctorId, req.params.date));
    } catch {
      res.status(404).json({ error: "UNKNOWN_DOCTOR" });
    }
  });

  if (demo) {
    // Simulates another channel (call centre / walk-in) grabbing a slot, to
    // demonstrate that a stale offer can never become a false confirmation.
    app.post("/api/dev/take-slot", (req, res) => {
      const { doctorId, date, time } = req.body || {};
      if (!doctorId || !date || !time) return res.status(400).json({ error: "doctorId, date, time required" });
      hms.takeExternally(doctorId, date, time);
      res.json({ ok: true, at: isoIST() });
    });
  }

  app.use((_req, res) => res.status(404).json({ error: "NOT_FOUND" }));

  app.use((err, _req, res, _next) => {
    console.error(err);
    res.status(500).json({ error: "INTERNAL", message: "Something went wrong" });
  });

  return app;
}

export { parseBookingId };

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // One process, one port: Express serves /api/*, Next.js renders the React UI.
  //   npm run dev    -> Next.js in development mode (hot reload)
  //   npm run build  -> next build;  npm start -> production (--prod)
  const prod = process.argv.includes("--prod");
  process.env.NODE_ENV = prod ? "production" : "development";
  const { default: next } = await import("next");
  const nextApp = next({ dev: !prod, dir: root });
  await nextApp.prepare();

  const port = Number(process.env.PORT) || 3000;
  const llm = new ClaudeNLU();
  const api = createApp({ llm });
  const renderPage = nextApp.getRequestHandler();
  const isApi = (url = "") => url === "/api" || url.startsWith("/api/") || url.startsWith("/api?");
  createServer((req, res) => {
    if (isApi(req.url)) return api(req, res);
    // Node 27 gives req.headers a null prototype; Next.js 16 still calls
    // headers.hasOwnProperty(). Restore a normal prototype (no-op on Node <= 24).
    if (Object.getPrototypeOf(req.headers) === null) Object.setPrototypeOf(req.headers, Object.prototype);
    return renderPage(req, res);
  }).listen(port, () => {
    console.log(`Whisper Healthcare (${prod ? "production" : "development"}) at http://localhost:${port}`);
    console.log(`Understanding engine: ${llm.enabled ? `Claude (${llm.model})` : "offline rules (set ANTHROPIC_API_KEY to enable Claude)"}`);
  });
}
