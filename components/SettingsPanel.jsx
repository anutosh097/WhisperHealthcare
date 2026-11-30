const TOGGLES = [
  ["autoListen", "Listen again automatically after the assistant speaks"],
  ["wakeMode", "Hands-free: start when I say “Namaste” / “Hello doctor”"],
  ["speakOn", "Speak replies aloud"],
];

export default function SettingsPanel({ settings, onChange, voiceNote, history }) {
  return (
    <details className="card settings">
      <summary>Settings &amp; history</summary>
      {TOGGLES.map(([key, label]) => (
        <label key={key} className="toggle">
          <input type="checkbox" checked={settings[key]} onChange={(e) => onChange(key, e.target.checked)} />
          {label}
        </label>
      ))}
      {voiceNote && <p className="hint">{voiceNote}</p>}
      <h3>Conversation</h3>
      <ol className="history">
        {history.map((h) => (
          <li key={h.id}>
            <b>{h.who}:</b> {h.text}
            {h.english && <i> ({h.english})</i>}
          </li>
        ))}
      </ol>
    </details>
  );
}
