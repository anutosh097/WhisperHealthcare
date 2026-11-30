export default function LanguagePicker({ languages, value, onChange }) {
  return (
    <section className="langs" role="radiogroup" aria-label="Choose your language">
      {Object.entries(languages).map(([code, l]) => (
        <button
          key={code}
          type="button"
          className="lang"
          role="radio"
          aria-checked={code === value}
          lang={code}
          onClick={() => onChange(code)}
        >
          {l.native}
          <small>{l.name}</small>
        </button>
      ))}
    </section>
  );
}
