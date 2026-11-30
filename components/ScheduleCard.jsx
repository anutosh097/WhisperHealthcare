import { clockTime } from "@/lib/api";

/** The doctor's live roster for the day: free, booked and the patient's slot. */
export default function ScheduleCard({ schedule: sch }) {
  if (!sch) return null;
  const note = sch.status === "leave" ? "Doctor is on leave this day."
    : sch.status === "off" ? "No OPD this day."
      : `Live roster, synced ${clockTime(sch.syncedAt, true)}`;
  return (
    <section className="card schedule">
      <h2>{sch.doctor}: {sch.dateLabel}</h2>
      <p className="hint">{note}</p>
      <ul className="slots">
        {sch.slots.map((x) => (
          <li key={x.time} className={x.selected ? "sel" : x.available ? "free" : "taken"}>{x.label}</li>
        ))}
      </ul>
      <p className="legend">
        <span className="s free" /> Free <span className="s taken" /> Booked <span className="s sel" /> Your slot
      </p>
    </section>
  );
}
