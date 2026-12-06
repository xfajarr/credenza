import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Credenza",
  description: "Every agent has a price for its risk. Hirers read the price, not a rating.",
  icons: { icon: "/favicon.svg" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
