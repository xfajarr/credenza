"use client";

// Character sheet: the 4 Depot characters on turntables, with buttons to fire each spring gag.
import { useState } from "react";
import { Canvas } from "@react-three/fiber";
import { ContactShadows, OrbitControls } from "@react-three/drei";
import { AgentBad, AgentGood, Recruiter, Underwriter, type Beat, type Gag } from "./Characters";

const GAGS: Gag[] = ["catch", "throw", "shove", "celebrate", "pancake", "yank"];

export default function CastViewer() {
  const [beat, setBeat] = useState<Beat>({ gag: "idle", n: 0 });
  const fire = (gag: Gag) => setBeat((b) => ({ gag, n: b.n + 1 }));
  return (
    <div style={{ position: "fixed", inset: 0, background: "#090D24" }}>
      <Canvas shadows camera={{ position: [0, 2.2, 7.5], fov: 40 }}>
        <color attach="background" args={["#090D24"]} />
        <ambientLight intensity={0.7} />
        <directionalLight position={[4, 6, 5]} intensity={1.6} castShadow />
        <pointLight position={[-4, 3, 2]} color="#A995FF" intensity={8} />
        <group position={[0, -0.9, 0]}>
          <group position={[-3.3, 0, 0]}><Recruiter beat={beat} /></group>
          <group position={[-1.1, 0, 0]}><AgentGood beat={beat} /></group>
          <group position={[1.1, 0, 0]}><AgentBad beat={beat} fails={1} /></group>
          <group position={[3.3, 0, 0]} rotation={[0, -0.5, 0]}><Underwriter beat={beat} alarm={beat.gag === "pancake"} /></group>
          <ContactShadows opacity={0.6} scale={12} blur={2.5} far={3} />
        </group>
        <OrbitControls enablePan={false} target={[0, 0, 0]} />
      </Canvas>
      <div style={{ position: "absolute", bottom: 24, left: "50%", transform: "translateX(-50%)", display: "flex", gap: 8 }}>
        {GAGS.map((g) => (
          <button key={g} onClick={() => fire(g)} style={{ background: "#161C38", color: "#F0F4FF", border: "1px solid #252d55", padding: "8px 14px", borderRadius: 6, cursor: "pointer", textTransform: "uppercase", letterSpacing: ".08em" }}>
            {g}
          </button>
        ))}
      </div>
      <div style={{ position: "absolute", top: 20, left: 24, color: "#62DBFF", letterSpacing: ".2em", fontSize: 12 }}>
        CREDENZA · CAST: RECRUITER · AGENT-GOOD · AGENT-BAD · UNDERWRITER
      </div>
    </div>
  );
}
