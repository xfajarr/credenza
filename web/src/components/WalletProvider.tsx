"use client";

// Wallet stack: wagmi + Reown AppKit (modal with injected + WalletConnect wallets), Hedera testnet only.
import { createAppKit } from "@reown/appkit/react";
import { WagmiAdapter } from "@reown/appkit-adapter-wagmi";
import { hederaTestnet } from "@reown/appkit/networks";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WagmiProvider } from "wagmi";

// Get one at https://dashboard.reown.com (free). Without it the modal still lists browser wallets.
const projectId = process.env.NEXT_PUBLIC_REOWN_PROJECT_ID || "credenza-local";

export const wagmiAdapter = new WagmiAdapter({ networks: [hederaTestnet], projectId, ssr: true });

if (typeof window !== "undefined") {
  createAppKit({
    adapters: [wagmiAdapter],
    networks: [hederaTestnet],
    defaultNetwork: hederaTestnet,
    projectId,
    metadata: {
      name: "Credenza",
      description: "Agent CDS: back an AI agent and earn its premium",
      url: window.location.origin,
      icons: [`${window.location.origin}/favicon.svg`],
    },
    features: { analytics: false, email: false, socials: false },
    themeMode: "light",
    themeVariables: { "--w3m-font-family": "IBM Plex Mono, monospace", "--w3m-accent": "#1a2040", "--w3m-border-radius-master": "2px" },
  });
}

const queryClient = new QueryClient();

export default function WalletProvider({ children }: { children: React.ReactNode }) {
  return (
    <WagmiProvider config={wagmiAdapter.wagmiConfig}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </WagmiProvider>
  );
}
