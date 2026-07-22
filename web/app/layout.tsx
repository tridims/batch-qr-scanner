import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Batch QR Scanner",
  description: "Scan a batch of images for QR codes locally in the browser",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
