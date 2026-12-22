import type { Metadata } from "next";

import { Geist, Geist_Mono, Pixelify_Sans } from "next/font/google";
import { connection } from "next/server";

import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Display face for headings, buttons and rank letters only.
const pixelifySans = Pixelify_Sans({
  variable: "--font-pixelify-sans",
  subsets: ["latin"],
  weight: ["400", "600"],
});

export const metadata: Metadata = {
  title: "BeetForge — Level Up Your Skills",
  description: "A gamified personal skills tracker. Set goals, complete them, earn XP and rank up your skills.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Render every page per request: the CSP nonce is new for each response, and
  // prerendered HTML would carry no nonce, so its scripts would be blocked (BF-17).
  await connection();
  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${pixelifySans.variable} antialiased`}
      >
        {children}
      </body>
    </html>
  );
}
