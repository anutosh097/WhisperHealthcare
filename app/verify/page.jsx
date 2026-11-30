import { Suspense } from "react";
import VerifyBooking from "@/components/VerifyBooking";

export const metadata = {
  title: "Verify appointment: Whisper Healthcare",
};

export default function VerifyPage() {
  return (
    <Suspense fallback={null}>
      <VerifyBooking />
    </Suspense>
  );
}
