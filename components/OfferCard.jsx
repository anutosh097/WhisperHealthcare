import { Facts } from "./ui";
import { clockTime } from "@/lib/api";

/** A held slot read back to the patient; nothing is booked until they confirm. */
export default function OfferCard({ offer, onConfirm, onReject, busy }) {
  if (!offer) return null;
  return (
    <section className="card offer">
      <h2>Slot available. Please confirm</h2>
      <Facts
        rows={[
          ["Doctor", `${offer.doctor}${offer.specialty ? ` · ${offer.specialty}` : ""}`],
          ["Where", offer.hospital],
          ["Date", offer.dateLabel],
          ["Time", offer.timeLabel],
          ["Token", `#${offer.token}`],
          ["Patient", offer.patient],
        ]}
      />
      {offer.holdExpiresAt && (
        <p className="hold">
          Slot held for you until {clockTime(offer.holdExpiresAt)}. It is booked only when you say “Confirm”.
        </p>
      )}
      <div className="actions">
        <button className="btn primary big" type="button" onClick={onConfirm} disabled={busy}>✓ Confirm booking</button>
        <button className="btn" type="button" onClick={onReject} disabled={busy}>Another time</button>
      </div>
    </section>
  );
}
