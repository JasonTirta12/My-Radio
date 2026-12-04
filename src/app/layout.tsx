import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Radio Jakarta",
  description: "Stream Jakarta radio stations and see what song is playing.",
};

export const viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://stream.rcs.revma.com" />
        <link rel="dns-prefetch" href="https://stream.rcs.revma.com" />
      </head>
      <body>{children}</body>
    </html>
  );
}
