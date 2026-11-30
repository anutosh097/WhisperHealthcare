"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Header, Facts } from "./ui";

const LANGUAGE_NAMES = {
  hi: "Hindi", bn: "Bengali", ta: "Tamil", te: "Telugu", mr: "Marathi", kn: "Kannada",
  gu: "Gujarati", ml: "Malayalam", pa: "Punjabi", or: "Odia", en: "English",
};

const REASONS = {
  INVALID_ID: "This is not a valid booking ID. Please check each character.",
  NOT_FOUND: "No booking with this ID was found.",
  NOT_CONFIRMED: "This booking is no longer confirmed.",
  DOCTOR_ON_LEAVE: "The doctor has since been marked on leave for this day. Please contact the hospital.",
};

/** Booking check for reception desks and family: re-verified live against the hospital system. */
export default function VerifyBooking() {
  const searchParams = useSearchParams();
  const [id, setId] = useState("");
  const [result, setResult] = useState(null); // null | "loading" | response

  async function check(value) {
    const v = value.trim();
    if (!v) return;
    setResult("loading");
    try {
      const res = await fetch(`/api/bookings/${encodeURIComponent(v)}/verify`);
      setResult(await res.json());
    } catch {
      setResult({ valid: false, reason: "Could not reach the hospital system. Please try again." });
    }
  }

  useEffect(() => {
    const fromUrl = searchParams.get("id");
    if (fromUrl) {
      setId(fromUrl);
      check(fromUrl);
    }
  }, [searchParams]);

  const b = result && result !== "loading" && result.valid ? result.booking : null;

  return (
    <>
      <Header title="Verify an appointment" tagline="For hospital reception desks and family members" />
      <main className="single">
        <form className="card" onSubmit={(e) => { e.preventDefault(); check(id); }}>
          <h2>Booking ID</h2>
          <div className="type-form">
            <input
              className="mono"
              value={id}
              onChange={(e) => setId(e.target.value)}
              placeholder="WH-XXXX-XXXX"
              autoComplete="off"
              aria-label="Booking ID"
              required
            />
            <button className="btn primary" type="submit">Check</button>
          </div>
          <p className="hint">The last character is a check digit, so a mistyped ID is caught immediately.</p>
        </form>

        <div aria-live="polite">
          {result === "loading" && <section className="card">Checking with the hospital system…</section>}
          {result && result !== "loading" && !result.valid && (
            <section className="card offer">
              <h2>✗ Not verified</h2>
              <p>{REASONS[result.reason] || result.reason}</p>
            </section>
          )}
          {b && (
            <section className="card slip">
              <div className="slip-head">
                <span className="tick" aria-hidden="true">✓</span>
                <div>
                  <h2>Confirmed</h2>
                  <p className="verified">Checked live at {new Date(result.checkedAt).toLocaleString()}</p>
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
                  ["Booked in", `${LANGUAGE_NAMES[b.language] ?? b.language} (voice)`],
                ]}
              />
            </section>
          )}
        </div>
        <p className="center"><Link href="/">← Book an appointment</Link></p>
      </main>
    </>
  );
}
