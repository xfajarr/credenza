import type { Metadata } from "next";
import { Oxanium, Barlow, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";

const display = Oxanium({ subsets: ["latin"], weight: ["600", "700"], variable: "--font-display" });
const ui = Barlow({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-ui" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-mono" });

export const metadata: Metadata = {
  title: "Credenza · Glass Core Exchange",
  description: "Every agent has a price for its risk. Hirers read the price, not a rating.",
  icons: { icon: `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/favicon.svg` },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${ui.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
