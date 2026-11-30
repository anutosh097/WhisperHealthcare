import { Suspense } from "react";
import BookingApp from "@/components/BookingApp";

export default function Home() {
  // BookingApp reads ?lang= / ?say= demo parameters, so it renders inside Suspense.
  return (
    <Suspense fallback={null}>
      <BookingApp />
    </Suspense>
  );
}
