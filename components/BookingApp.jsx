"use client";

// Voice-first booking screen. Speech recognition and synthesis run in the
// browser (Web Speech API); understanding, directory matching, slot holds and
// booking happen on the server behind /api/turn.

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api } from "@/lib/api";
import { SAMPLES, WAKE_WORDS } from "@/lib/samples";
import { getRecognizer, voiceFor, measureNoise } from "@/lib/speech";
import { Header } from "./ui";
import LanguagePicker from "./LanguagePicker";
import AssistantBubble from "./AssistantBubble";
import MicButton from "./MicButton";
import OptionsCard from "./OptionsCard";
import OfferCard from "./OfferCard";
import BookingSlip from "./BookingSlip";
import UnderstoodCard from "./UnderstoodCard";
import ScheduleCard from "./ScheduleCard";
import TrySaying from "./TrySaying";
import SettingsPanel from "./SettingsPanel";

const DEFAULT_SETTINGS = { autoListen: true, wakeMode: false, speakOn: true };
const NO_VOICE_INPUT = "Voice input isn't available in this browser. Please use Chrome or Edge (desktop or Android), or type below.";

export default function BookingApp() {
  const searchParams = useSearchParams();
  const [config, setConfig] = useState(null);
  const [lang, setLangState] = useState("hi");
  const [last, setLast] = useState(null);
  const [mic, setMic] = useState("idle");
  const [level, setLevel] = useState(null);
  const [heard, setHeard] = useState({ text: "", interim: false });
  const [banner, setBanner] = useState("");
  const [history, setHistory] = useState([]);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [voiceNote, setVoiceNote] = useState("");
  const [typeOpen, setTypeOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  // Mutable values read by speech-API callbacks, which outlive any one render.
  const ref = useRef({
    booted: false, sessionId: null, busy: false, listening: false, rec: null, wakeRec: null,
    noise: { db: null, at: 0 }, scripted: false, config: null, lang: "hi", settings: DEFAULT_SETTINGS, last: null, historyId: 0,
  });
  const live = ref.current;
  live.settings = settings;

  // ---------------------------------------------------------------- server calls
  function addHistory(who, text, english) {
    setHistory((h) => [...h, { id: ++live.historyId, who, text, english }]);
  }

  async function newSession(forLang = live.lang, { speak = true } = {}) {
    const r = await api("/api/session", { lang: forLang });
    live.sessionId = r.sessionId;
    show(r, { speak });
  }

  async function sendTurn(payload) {
    if (live.busy) return;
    live.busy = true;
    setBusy(true);
    setMic("thinking");
    try {
      let r;
      try {
        r = await api("/api/turn", { sessionId: live.sessionId, lang: live.lang, ...payload });
      } catch (e) {
        if (e.code !== "SESSION_EXPIRED") throw e;
        await newSession(live.lang, { speak: false });
        r = await api("/api/turn", { sessionId: live.sessionId, lang: live.lang, ...payload });
      }
      show(r, { speak: true });
    } catch (e) {
      console.error(e);
      setBanner("Could not reach the booking service. Please check your internet connection and try again.");
      setMic("idle");
    } finally {
      live.busy = false;
      setBusy(false);
    }
  }

  function show(r, { speak }) {
    live.last = r;
    setLast(r);
    const u = r.understood || {};
    if (r.heard?.transcript) addHistory("You", r.heard.transcript, u.english && u.english !== r.heard.transcript ? u.english : null);
    addHistory("Assistant", r.reply.english);
    if (speak) speakReply(r);
    else setMic("idle");
  }

  // ---------------------------------------------------------------- speech out
  function speakReply(r) {
    const after = () => {
      setMic("idle");
      const st = live.settings;
      if (r.expectsReply && st.autoListen && getRecognizer() && !live.scripted) setTimeout(() => startListening(), 250);
      else if (st.wakeMode) startWake();
    };
    if (!live.settings.speakOn || !("speechSynthesis" in window)) return after();
    const voice = voiceFor(live.config?.languages, r.reply.lang);
    if (!voice) return after(); // no voice for this language: the text stays on screen
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(r.reply.text);
    u.voice = voice;
    u.lang = voice.lang;
    u.rate = 0.92; // a little slower, for clarity
    u.onend = after;
    u.onerror = after;
    stopWake();
    setMic("speaking");
    window.speechSynthesis.speak(u);
  }

  // ---------------------------------------------------------------- speech in
  async function startListening() {
    const SR = getRecognizer();
    if (!SR) {
      setBanner(NO_VOICE_INPUT);
      setTypeOpen(true);
      return;
    }
    if (live.listening || live.busy) return;
    window.speechSynthesis?.cancel();
    stopWake();
    setBanner("");
    live.listening = true;
    setMic("listening");

    // Ambient noise (cached 30 s), measured before recognition so they don't share the mic.
    let noiseDb = live.noise.db;
    if (Date.now() - live.noise.at > 30_000) {
      noiseDb = await measureNoise(setLevel);
      live.noise = { db: noiseDb, at: Date.now() };
      setLevel(null);
    }

    const rec = new SR();
    live.rec = rec;
    rec.lang = live.config.languages[live.lang].speech;
    rec.interimResults = true;
    rec.maxAlternatives = 3;
    rec.continuous = false;

    let final = null;
    let failed = false;
    rec.onresult = (ev) => {
      const res = ev.results[ev.results.length - 1];
      const text = Array.from(ev.results).map((x) => x[0].transcript).join(" ");
      setHeard({ text, interim: !res.isFinal });
      if (res.isFinal) {
        final = {
          text,
          confidence: res[0].confidence || 0,
          alternatives: Array.from(res).slice(1).map((a) => a.transcript),
        };
      }
    };
    rec.onerror = (ev) => {
      const name = live.config.languages[live.lang].name;
      const messages = {
        "not-allowed": "Microphone permission is blocked. Allow the microphone for this site, or type below.",
        "service-not-allowed": "Microphone permission is blocked. Allow the microphone for this site, or type below.",
        "language-not-supported": `Speech recognition for ${name} isn't available in this browser. Try Chrome on Android, or type below.`,
        network: "Speech recognition needs an internet connection.",
      };
      if (messages[ev.error]) {
        failed = true;
        setBanner(messages[ev.error]);
        if (ev.error !== "network") setTypeOpen(true);
      }
    };
    rec.onend = () => {
      live.listening = false;
      live.rec = null;
      setHeard((h) => ({ ...h, interim: false }));
      if (final) sendTurn({ ...final, noiseDb });
      else if (failed) setMic("idle");
      else sendTurn({ text: "", noiseDb }); // heard nothing: the server asks again, in the user's language
    };
    try {
      rec.start();
    } catch {
      live.listening = false;
      setMic("idle");
    }
  }

  // Hands-free mode: a continuous recognizer that waits for a greeting.
  function startWake() {
    const SR = getRecognizer();
    if (!SR || !live.settings.wakeMode || live.wakeRec || live.listening || live.busy || !live.config) return;
    const rec = new SR();
    rec.lang = live.config.languages[live.lang].speech;
    rec.continuous = true;
    rec.interimResults = false;
    rec.onresult = (ev) => {
      const res = ev.results[ev.results.length - 1][0];
      const lower = res.transcript.toLowerCase();
      const hit = WAKE_WORDS.find((w) => lower.includes(w));
      if (!hit) return;
      const rest = res.transcript.slice(lower.indexOf(hit) + hit.length).trim();
      stopWake();
      if (rest.split(/\s+/).length >= 3) {
        setHeard({ text: rest, interim: false });
        sendTurn({ text: rest, confidence: res.confidence || 0 });
      } else startListening();
    };
    rec.onend = () => {
      if (live.wakeRec === rec) {
        live.wakeRec = null;
        setTimeout(startWake, 400);
      }
    };
    live.wakeRec = rec;
    try { rec.start(); } catch { live.wakeRec = null; }
  }

  function stopWake() {
    const rec = live.wakeRec;
    live.wakeRec = null;
    rec?.abort();
  }

  // ---------------------------------------------------------------- UI actions
  function onMicClick() {
    if (live.listening) return live.rec?.stop();
    if (mic === "speaking") window.speechSynthesis.cancel();
    startListening();
  }

  function typed(text) {
    setHeard({ text, interim: false });
    sendTurn({ text, confidence: 1, via: "typed" });
  }

  async function changeLang(code) {
    if (code === live.lang) return;
    live.lang = code;
    setLangState(code);
    localStorage.setItem("wh.lang", code);
    stopWake();
    // keep a conversation in progress; otherwise greet in the new language
    if (!live.last || live.last.stage === "collect" || live.last.stage === "done") await newSession(code);
  }

  function changeSetting(key, value) {
    setSettings((s) => ({ ...s, [key]: value }));
    live.settings = { ...live.settings, [key]: value };
    localStorage.setItem(`wh.${key}`, value ? "1" : "0");
    if (key === "wakeMode") (value ? startWake : stopWake)();
  }

  function replay() {
    if (live.last) speakReply({ ...live.last, expectsReply: false });
  }

  function startOver() {
    setHistory([]);
    setHeard({ text: "", interim: false });
    newSession(live.lang);
  }

  // ---------------------------------------------------------------- boot
  useEffect(() => {
    if (live.booted) return; // React strict mode runs effects twice in development
    live.booted = true;
    (async () => {
      let cfg;
      try {
        cfg = await api("/api/config");
      } catch {
        setBanner("Could not reach the booking service.");
        return;
      }
      live.config = cfg;
      setConfig(cfg);

      const wanted = searchParams.get("lang") || localStorage.getItem("wh.lang") || "hi";
      const startLang = cfg.languages[wanted] ? wanted : "hi";
      live.lang = startLang;
      setLangState(startLang);

      const saved = { ...DEFAULT_SETTINGS };
      for (const k of Object.keys(saved)) {
        const v = localStorage.getItem(`wh.${k}`);
        if (v !== null) saved[k] = v === "1";
      }
      live.settings = saved;
      setSettings(saved);

      if (!getRecognizer()) {
        setBanner(NO_VOICE_INPUT);
        setTypeOpen(true);
      }

      // Greeting is shown but not spoken: browsers block audio before the first tap.
      await newSession(startLang, { speak: false });

      // Demo/kiosk helper: /?lang=bn&say=...&say=confirm runs phrases as if spoken.
      const scripted = searchParams.getAll("say");
      live.scripted = scripted.length > 0;
      for (const text of scripted) await sendTurn({ text, confidence: 0.95 });

      if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
        navigator.serviceWorker.register("/sw.js").catch(() => {});
      }
    })();
    return undefined;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Stop speech and recognizers when leaving the page.
  useEffect(() => () => {
    live.rec?.abort();
    live.wakeRec?.abort();
    live.wakeRec = null;
    if (typeof window !== "undefined") window.speechSynthesis?.cancel();
  }, [live]);

  // Which text-to-speech voice will be used (or why there is none).
  useEffect(() => {
    if (!config) return undefined;
    const update = () => {
      if (!("speechSynthesis" in window)) {
        setVoiceNote("This browser cannot speak replies aloud; please read them on screen.");
        return;
      }
      const v = voiceFor(config.languages, lang);
      setVoiceNote(v
        ? `Voice: ${v.name}`
        : `No ${config.languages[lang].name} voice is installed on this device, so replies are shown as text only. Install one in your phone's text-to-speech settings.`);
    };
    update();
    window.speechSynthesis?.addEventListener?.("voiceschanged", update);
    return () => window.speechSynthesis?.removeEventListener?.("voiceschanged", update);
  }, [config, lang]);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  // ---------------------------------------------------------------- view
  return (
    <>
      <Header engine={config?.nluEngine} />
      <main>
        {config && <LanguagePicker languages={config.languages} value={lang} onChange={changeLang} />}
        {banner && <div className="banner" role="status">{banner}</div>}

        <AssistantBubble reply={last?.reply} onReplay={replay} />
        <MicButton state={mic} level={level} heard={heard} onClick={onMicClick} />

        <OptionsCard options={last?.options} stage={last?.stage} onChoose={(n) => sendTurn({ action: { type: "choose", n } })} />
        <OfferCard
          offer={last?.offer}
          busy={busy}
          onConfirm={() => sendTurn({ action: { type: "confirm" } })}
          onReject={() => sendTurn({ action: { type: "reject" } })}
        />
        <BookingSlip booking={last?.booking} onReplay={replay} onNew={startOver} />
        {!last?.booking && <UnderstoodCard understood={last?.understood} />}
        <ScheduleCard schedule={last?.schedule} />

        <TrySaying samples={SAMPLES[lang] || []} lang={lang} onSend={typed} typeOpen={typeOpen} onTypeToggle={setTypeOpen} />
        <SettingsPanel settings={settings} onChange={changeSetting} voiceNote={voiceNote} history={history} />
      </main>
      <footer className="foot">
        <p>Prototype. Sample hospitals and doctors only; no real appointment is made. Speech is processed by your browser&apos;s speech service.</p>
      </footer>
    </>
  );
}
