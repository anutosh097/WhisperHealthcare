export async function api(path, body) {
  const res = await fetch(path, {
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || res.statusText), { code: data.error, status: res.status });
  return data;
}

export const verifyUrl = (id) => `${window.location.origin}/verify?id=${encodeURIComponent(id)}`;

export function slipText(b) {
  return [
    "Appointment confirmed (Whisper Healthcare)",
    `Booking ID: ${b.id}`,
    `Token: ${b.token}`,
    b.patient ? `Patient: ${b.patient}` : null,
    `Doctor: ${b.doctorName} (${b.specialty})`,
    `${b.facilityType === "diagnostic" ? "Centre" : "Hospital"}: ${b.hospitalName}`,
    `Date: ${b.dateLabel}`,
    `Time: ${b.timeLabel}`,
    `Verify: ${verifyUrl(b.id)}`,
  ].filter(Boolean).join("\n");
}

export const clockTime = (iso, withSeconds = false) =>
  new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", ...(withSeconds ? { second: "2-digit" } : {}) });
