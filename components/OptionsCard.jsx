/** Clarifying question (which doctor / branch / hospital) or the nearest open slots. */
export default function OptionsCard({ options, stage, onChoose }) {
  if (!options?.length) return null;
  return (
    <section className="card options">
      <h2>{stage === "offer" ? "Nearest open slots" : "Which one did you mean?"}</h2>
      <ol className="option-list">
        {options.map((o) => (
          <li key={o.n}>
            <button type="button" onClick={() => onChoose(o.n)}>
              <span className="n">{o.n}</span>
              <span>
                <span className="label">{o.label}</span>
                {o.sub && <span className="sub">{o.sub}</span>}
              </span>
            </button>
          </li>
        ))}
      </ol>
      <p className="hint">Say “first”, “second” … or tap.</p>
    </section>
  );
}
