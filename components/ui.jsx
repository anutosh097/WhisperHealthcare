// Small presentational components shared across the app.

export function Header({ title = "Whisper Healthcare", tagline = "Book a doctor by speaking in your language", engine }) {
  return (
    <header className="top">
      <div className="brand">
        <img src="/icon.svg" alt="" width={40} height={40} />
        <div>
          <h1>{title}</h1>
          <p className="tagline">{tagline}</p>
        </div>
      </div>
      <div className="badges">
        {engine && (
          <span className="badge" title={`Speech understanding: ${engine}`}>
            {engine.startsWith("claude") ? "AI translation on" : "Offline engine"}
          </span>
        )}
        <span className="badge warn" title="Hospitals and doctors are sample data; no real hospital is connected">Demo data</span>
      </div>
    </header>
  );
}

/** Definition list of label/value rows. */
export function Facts({ rows, showMissing = false }) {
  return (
    <dl className="facts">
      {rows.filter(([, v]) => v || showMissing).map(([k, v]) => (
        <FactRow key={k} label={k} value={v} />
      ))}
    </dl>
  );
}

function FactRow({ label, value }) {
  return (
    <>
      <dt>{label}</dt>
      <dd className={value ? undefined : "missing"}>{value || "not said yet"}</dd>
    </>
  );
}

export function SpeakerIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3 10v4h4l5 4V6L7 10H3zm13.5 2a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z" />
    </svg>
  );
}

export function MicIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 15a3.5 3.5 0 0 0 3.5-3.5v-6a3.5 3.5 0 1 0-7 0v6A3.5 3.5 0 0 0 12 15zm6-3.5a6 6 0 0 1-12 0H4a8 8 0 0 0 7 7.9V22h2v-2.6a8 8 0 0 0 7-7.9h-2z" />
    </svg>
  );
}
