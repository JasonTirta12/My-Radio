import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Radio Jakarta",
  description: "Stream Jakarta radio stations and see what song is playing.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
