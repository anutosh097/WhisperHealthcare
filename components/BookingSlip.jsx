"use client";

import { useEffect, useState } from "react";
import { Facts } from "./ui";
import { slipText, verifyUrl } from "@/lib/api";

/** Verified confirmation slip with replay and share actions. */
export default function BookingSlip({ booking: b, onReplay, onNew }) {
  const [canShare, setCanShare] = useState(false);
  const [links, setLinks] = useState(null);

  useEffect(() => {
    if (!b) return;
    const text = slipText(b);
    setCanShare(Boolean(navigator.share));
    setLinks({
      whatsapp: `https://wa.me/?text=${encodeURIComponent(text)}`,
      sms: `sms:?&body=${encodeURIComponent(text)}`,
      verify: verifyUrl(b.id),
      text,
    });
  }, [b]);

  if (!b) return null;
  return (
    <section className="card slip">
      <div className="slip-head">
        <span className="tick" aria-hidden="true">✓</span>
        <div>
          <h2>Appointment confirmed</h2>
          <p className="verified">Verified with the hospital system at {new Date(b.verifiedAgainstHmsAt).toLocaleString()}</p>
        </div>
      </div>
      <div className="slip-ids">
        <div><span className="k">Booking ID</span><span className="v mono">{b.id}</span></div>
        <div><span className="k">Token</span><span className="v token">{b.token}</span></div>
      </div>
      <Facts
        rows={[
          ["Patient", b.patient],
          ["Doctor", `${b.doctorName} · ${b.specialty}`],
          [b.facilityType === "diagnostic" ? "Centre" : "Hospital", b.hospitalName],
          ["Date", b.dateLabel],
          ["Time", b.timeLabel],
        ]}
      />
      <div className="actions wrap">
        <button className="btn" type="button" onClick={onReplay}>🔊 Replay</button>
        {links && (
          <>
            <a className="btn whatsapp" href={links.whatsapp} target="_blank" rel="noopener noreferrer">WhatsApp</a>
            <a className="btn" href={links.sms}>SMS</a>
            {canShare && (
              <button
                className="btn"
                type="button"
                onClick={() => navigator.share({ title: "Appointment confirmed", text: links.text }).catch(() => {})}
              >
                Share…
              </button>
            )}
            <a className="btn" href={links.verify} target="_blank" rel="noopener noreferrer">Verify</a>
          </>
        )}
        <button className="btn primary" type="button" onClick={onNew}>New booking</button>
      </div>
    </section>
  );
}
