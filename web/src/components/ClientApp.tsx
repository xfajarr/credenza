"use client";

import dynamic from "next/dynamic";

// The dashboard reads the clock and polls Hedera from the browser, so it renders on the client only.
const App = dynamic(() => import("./App"), { ssr: false });

export default function ClientApp() {
  return <App />;
}
