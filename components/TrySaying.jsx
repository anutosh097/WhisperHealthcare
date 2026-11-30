"use client";

import { useState } from "react";

/** Tappable example phrases plus a typing fallback for when speaking isn't possible. */
export default function TrySaying({ samples, lang, onSend, typeOpen, onTypeToggle }) {
  const [text, setText] = useState("");
  const submit = (e) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    setText("");
    onSend(t);
  };
  return (
    <section className="card try">
      <h2>Try saying</h2>
      <div className="samples">
        {samples.map((s) => (
          <button key={s} type="button" className="sample" lang={lang} onClick={() => onSend(s)}>{s}</button>
        ))}
      </div>
      <details open={typeOpen} onToggle={(e) => onTypeToggle(e.currentTarget.open)}>
        <summary>Type instead of speaking</summary>
        <form className="type-form" onSubmit={submit}>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            type="text"
            autoComplete="off"
            placeholder="e.g. kal subah Apollo Delhi Dr. Sharma"
            aria-label="Type your request"
          />
          <button className="btn primary" type="submit">Send</button>
        </form>
      </details>
    </section>
  );
}
