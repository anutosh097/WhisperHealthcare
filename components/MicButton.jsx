import { MicIcon } from "./ui";

const LABELS = {
  idle: "Tap and speak",
  listening: "Listening… (tap to stop)",
  thinking: "Checking the hospital schedule…",
  speaking: "Speaking… (tap to talk)",
};

/** The one big button. `level` (1..1.25) drives the ring while measuring room noise. */
export default function MicButton({ state, level, heard, onClick }) {
  const label = LABELS[state] ?? LABELS.idle;
  return (
    <section className="mic-zone">
      <button className="mic" type="button" data-state={state} aria-label={label} onClick={onClick}>
        <span className="ring" style={state === "listening" && level ? { "--level": level } : undefined} />
        <MicIcon />
      </button>
      <p className="mic-label">{label}</p>
      <p className={`heard${heard.interim ? " interim" : ""}`} aria-live="polite">{heard.text}</p>
    </section>
  );
}
