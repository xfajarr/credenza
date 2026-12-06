"use client";

import dynamic from "next/dynamic";

// The dashboard reads the clock and polls Hedera from the browser, so it renders on the client only.
const App = dynamic(
  async () => {
    const [{ default: Wallet }, { default: Dash }] = await Promise.all([import("./WalletProvider"), import("./App")]);
    return function WithWallet() {
      return <Wallet><Dash /></Wallet>;
    };
  },
  { ssr: false },
);

export default function ClientApp() {
  return <App />;
}
