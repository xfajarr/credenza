import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import Providers from "@/components/Providers";
import { Nav } from "@/components/ui";
import { isLive } from "@/lib/chains";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Credenza · Agent CDS",
  description: "Star ratings for AI agents can be faked, prices can't.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased dark`}>
      <body className="min-h-full bg-zinc-950 text-zinc-100 font-sans">
        <Providers>
          {!isLive && (
            <div className="bg-amber-500/10 py-1 text-center text-xs text-amber-300">
              Demo data. Contracts not yet deployed on Hedera testnet.
            </div>
          )}
          <Nav />
          <main className="mx-auto max-w-6xl px-6 py-8">{children}</main>
        </Providers>
      </body>
    </html>
  );
}
