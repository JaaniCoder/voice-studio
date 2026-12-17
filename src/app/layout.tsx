import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Personal Voice Studio — Unlimited TTS & Voice Cloning",
  description:
    "Convert unlimited English, Hindi, and Hinglish text to speech with custom voice cloning and emotion control.",
  openGraph: {
    title: "Personal Voice Studio",
    description:
      "Unlimited English & Hindi/Hinglish Text-to-Speech with Voice Cloning.",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className={`${inter.className} bg-zinc-950 text-zinc-100 antialiased`}>
        {children}
      </body>
    </html>
  );
}