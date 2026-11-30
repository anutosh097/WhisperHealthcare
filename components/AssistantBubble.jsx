import { SpeakerIcon } from "./ui";

/** What the assistant says: native-language text (spoken) plus its English twin. */
export default function AssistantBubble({ reply, onReplay }) {
  return (
    <section className="assistant" aria-live="polite">
      <div className="bubble">
        <p className="say-native" lang={reply?.lang}>{reply?.text ?? "…"}</p>
        {reply && reply.lang !== "en" && <p className="say-english">{reply.english}</p>}
      </div>
      <button className="icon-btn" type="button" onClick={onReplay} aria-label="Play the message again" disabled={!reply}>
        <SpeakerIcon />
        <span>Replay</span>
      </button>
    </section>
  );
}
