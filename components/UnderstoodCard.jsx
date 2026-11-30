import { Facts } from "./ui";

const ENGINE_LABEL = { claude: "· AI translation", rules: "· offline engine", tap: "· tapped" };

/** The request in English: for hospital receptionists and family members. */
export default function UnderstoodCard({ understood }) {
  const f = understood?.fields || {};
  if (!understood || (!understood.english && !Object.values(f).some(Boolean))) return null;
  return (
    <section className="card understood">
      <h2>
        Understood (English) <span className="engine">{ENGINE_LABEL[understood.engine] ?? ""}</span>
      </h2>
      {understood.english && <p className="translation">{understood.english}</p>}
      <Facts
        showMissing
        rows={[
          [f.facilityType === "diagnostic" ? "Diagnostic centre" : "Hospital", f.hospital],
          ["Doctor", f.doctor],
          ["Specialty", f.specialty],
          ["Date", f.date],
          ["Time", f.time],
          ["Patient", f.patient],
        ]}
      />
    </section>
  );
}
