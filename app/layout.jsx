import "./globals.css";

export const metadata = {
  title: "Whisper Healthcare: Book a doctor by voice",
  description: "Book and verify a doctor's appointment by speaking in your own language.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg", apple: "/icon.svg" },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0b4f4a",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
