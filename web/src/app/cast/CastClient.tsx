"use client";

import dynamic from "next/dynamic";

const CastViewer = dynamic(() => import("@/components/CastViewer"), { ssr: false });

export default function CastClient() {
  return <CastViewer />;
}
