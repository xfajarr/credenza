"use client";

// "Glass Core Exchange": recruiter, agents and underwriter in bays around a glass test core.
// Everything is a procedural primitive and is driven only by the market state passed in.
import { useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Html, RoundedBox } from "@react-three/drei";
import * as THREE from "three";
import type { Job, Spread } from "@credenza/shared";

export const C = {
  bg: "#090D24", panel: "#161C38", ice: "#F0F4FF", cyan: "#62DBFF", violet: "#A995FF", coral: "#FF8078", steel: "#2a3358",
};
const X = { hirer: -6.6, "agent-good": -3.3, core: 0, "agent-bad": 3.3, bot: 6.6 } as Record<string, number>;
type V3 = [number, number, number];

/** Smoothly moves its children to `to`. */
function Mover({ to, children, speed = 3 }: { to: V3; children: React.ReactNode; speed?: number }) {
  const ref = useRef<THREE.Group>(null);
  const target = useRef(new THREE.Vector3());
  useFrame((_, dt) => {
    if (!ref.current) return;
    target.current.set(...to);
    ref.current.position.lerp(target.current, Math.min(1, dt * speed));
  });
  return <group ref={ref} position={to}>{children}</group>;
}

function Robot({ x, color, eyes, label, sub }: { x: number; color: string; eyes: string; label: string; sub?: string }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (ref.current) ref.current.position.y = 0.35 + Math.sin(clock.elapsedTime * 2 + x) * 0.06;
  });
  return (
    <group position={[x, 0, 0]}>
      <mesh position={[0, 0.1, 0]} receiveShadow>
        <cylinderGeometry args={[1.1, 1.2, 0.2, 40]} />
        <meshStandardMaterial color={C.panel} />
      </mesh>
      <mesh position={[0, 0.21, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.0, 1.12, 48]} />
        <meshBasicMaterial color={color} />
      </mesh>
      <group ref={ref}>
        <RoundedBox args={[0.9, 0.9, 0.7]} radius={0.12} position={[0, 0.75, 0]} castShadow>
          <meshStandardMaterial color="#c9d2ee" metalness={0.4} roughness={0.35} />
        </RoundedBox>
        <mesh position={[0, 0.8, 0.36]}>
          <boxGeometry args={[0.36, 0.36, 0.02]} />
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.6} />
        </mesh>
        <RoundedBox args={[0.8, 0.6, 0.65]} radius={0.12} position={[0, 1.55, 0]} castShadow>
          <meshStandardMaterial color="#dfe5f8" metalness={0.3} roughness={0.3} />
        </RoundedBox>
        <mesh position={[0, 1.55, 0.33]}>
          <boxGeometry args={[0.62, 0.32, 0.02]} />
          <meshStandardMaterial color="#0b1030" />
        </mesh>
        {[-0.14, 0.14].map((ex) => (
          <mesh key={ex} position={[ex, 1.56, 0.35]}>
            <boxGeometry args={[0.1, 0.14, 0.02]} />
            <meshBasicMaterial color={eyes} />
          </mesh>
        ))}
        <mesh position={[0, 2.0, 0]}>
          <cylinderGeometry args={[0.03, 0.03, 0.3]} />
          <meshStandardMaterial color="#9aa6cc" />
        </mesh>
        <mesh position={[0, 2.18, 0]}>
          <sphereGeometry args={[0.07]} />
          <meshBasicMaterial color={eyes} />
        </mesh>
      </group>
      <Html position={[0, -0.35, 1.2]} center distanceFactor={11} zIndexRange={[5, 0]}>
        <div className="tag" style={{ borderColor: color }}>
          {label}
          {sub && <span>{sub}</span>}
        </div>
      </Html>
    </group>
  );
}

function PriceColumn({ x, bps }: { x: number; bps: number }) {
  const ref = useRef<THREE.Mesh>(null);
  const h = Math.max(0.15, (bps / 100) * 0.35);
  const color = bps > 500 ? C.coral : C.cyan;
  useFrame((_, dt) => {
    const m = ref.current;
    if (!m) return;
    m.scale.y += (h - m.scale.y) * Math.min(1, dt * 2);
    m.position.y = m.scale.y / 2 + 0.2;
  });
  return (
    <group position={[x + 1.25, 0, -0.5]}>
      <mesh ref={ref} scale={[1, 0.15, 1]}>
        <boxGeometry args={[0.45, 1, 0.45]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.5} transparent opacity={0.85} />
      </mesh>
      <Html position={[0, h + 0.55, 0]} center distanceFactor={11} zIndexRange={[5, 0]}>
        <div className="price" style={{ color }}>{(bps / 100).toFixed(2)}%</div>
      </Html>
    </group>
  );
}

function GlassCore({ status }: { status?: Job["status"] }) {
  const color = status === "failed" ? C.coral : status === "passed" ? C.cyan : C.violet;
  const ring = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (ring.current) ring.current.rotation.z = clock.elapsedTime * (status === "submitted" ? 3 : 0.6);
  });
  return (
    <group position={[0, 0, 0]}>
      <mesh position={[0, 0.1, 0]}>
        <cylinderGeometry args={[1.3, 1.4, 0.2, 48]} />
        <meshStandardMaterial color={C.panel} />
      </mesh>
      <mesh position={[0, 1.35, 0]}>
        <boxGeometry args={[2, 2.3, 2]} />
        <meshPhysicalMaterial color={color} transparent opacity={0.18} roughness={0.05} metalness={0.1} />
      </mesh>
      <lineSegments position={[0, 1.35, 0]}>
        <edgesGeometry args={[new THREE.BoxGeometry(2, 2.3, 2)]} />
        <lineBasicMaterial color={color} />
      </lineSegments>
      <mesh ref={ring} position={[0, 0.25, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.6, 0.75, 6]} />
        <meshBasicMaterial color={color} />
      </mesh>
      <pointLight position={[0, 1.4, 0]} color={color} intensity={6} distance={5} />
      <Html position={[0, 3.0, 0]} center distanceFactor={11} zIndexRange={[5, 0]}>
        <div className="tag core" style={{ borderColor: color, color }}>
          OBJECTIVE TESTS
          <span>{status === "failed" ? "✕ FAILED" : status === "passed" ? "✓ PASSED" : status === "submitted" ? "running…" : "idle"}</span>
        </div>
      </Html>
    </group>
  );
}

/** Where the latest job's crate sits: travelling to its agent, inside the core, or back with the result. */
function jobSpot(job?: Job): V3 {
  if (!job) return [X.hirer, 0.5, 1.6];
  const ax = X[job.provider] ?? 0;
  if (job.status === "open") return [ax, 0.5, 1.6];
  if (job.status === "submitted") return [0, 1.3, 0];
  if (job.status === "failed") return [0, 0.55, 0];
  return [ax, 0.5, 1.6];
}

function Scene({ spreads, job, payouts }: { spreads: Spread[]; job?: Job; payouts: number }) {
  const s = (p: string) => spreads.find((x) => x.provider === p);
  const cheapest = [...spreads].sort((a, b) => a.bps - b.bps)[0]?.provider;
  const crateColor = job?.status === "failed" ? C.coral : job?.status === "passed" ? C.cyan : C.ice;
  return (
    <>
      {/* drei Html + React 19: the first Html root to mount can be dropped, so mount a dummy one first */}
      <Html><span /></Html>
      <ambientLight intensity={0.5} />
      <directionalLight position={[5, 10, 6]} intensity={1.4} castShadow />
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[40, 20]} />
        <meshStandardMaterial color="#0d1330" />
      </mesh>
      <gridHelper args={[40, 40, "#1f2a5c", "#141b40"]} position={[0, 0.01, 0]} />
      {/* conveyor */}
      <mesh position={[0, 0.06, 1.6]}>
        <boxGeometry args={[15, 0.1, 0.5]} />
        <meshStandardMaterial color={C.steel} />
      </mesh>
      {cheapest && (
        <mesh position={[(X.hirer + X[cheapest]) / 2, 0.12, 1.6]}>
          <boxGeometry args={[Math.abs(X[cheapest] - X.hirer), 0.02, 0.18]} />
          <meshBasicMaterial color={C.cyan} />
        </mesh>
      )}

      <Robot x={X.hirer} color={C.ice} eyes={C.cyan} label="RECRUITER" sub="hires cheapest spread" />
      {(["agent-good", "agent-bad"] as const).map((p) => {
        const sp = s(p);
        const risky = (sp?.bps ?? 0) > 500 || (sp?.recentFails ?? 0) > 0;
        return (
          <group key={p}>
            <Robot
              x={X[p]}
              color={risky ? C.coral : C.cyan}
              eyes={risky ? C.coral : C.cyan}
              label={p.toUpperCase()}
              sub={sp ? `first-loss ${sp.firstLoss} · fails ${sp.recentFails}` : undefined}
            />
            {sp && <PriceColumn x={X[p]} bps={sp.bps} />}
            {/* first-loss coins on the agent's pad */}
            {Array.from({ length: 5 }, (_, i) => (
              <Mover key={i} to={i < Math.ceil((sp?.firstLoss ?? 0) / 10) ? [X[p] - 0.75, 0.25 + i * 0.14, 0.55] : [X.hirer + 0.9, 0.25 + i * 0.14, 0.6]}>
                <mesh>
                  <cylinderGeometry args={[0.22, 0.22, 0.11, 24]} />
                  <meshStandardMaterial color={C.cyan} emissive={C.cyan} emissiveIntensity={0.25} />
                </mesh>
              </Mover>
            ))}
            {/* underwriter backing blocks: leave for the underwriter dock when stake is pulled */}
            {Array.from({ length: 5 }, (_, i) => (
              <Mover key={i} speed={1.5} to={i < Math.ceil((sp?.underwriterStake ?? 0) / 40) ? [X[p] + 0.2 + (i % 3) * 0.32, 0.38 + Math.floor(i / 3) * 0.32, -1.3] : [X.bot - 1.4 + (i % 3) * 0.32 + (p === "agent-bad" ? 0 : 1.0), 0.38 + Math.floor(i / 3) * 0.32, -1.5]}>
                <mesh>
                  <boxGeometry args={[0.28, 0.28, 0.28]} />
                  <meshStandardMaterial color={C.violet} emissive={C.violet} emissiveIntensity={0.35} />
                </mesh>
              </Mover>
            ))}
          </group>
        );
      })}
      <GlassCore status={job?.status === "open" ? undefined : job?.status} />
      <Robot x={X.bot} color={C.violet} eyes={C.violet} label="UNDERWRITER" sub="backs or withdraws" />

      {/* payout coins received by the recruiter */}
      {Array.from({ length: Math.min(payouts, 4) }, (_, i) => (
        <mesh key={i} position={[X.hirer - 0.85, 0.25 + i * 0.14, 0.6]}>
          <cylinderGeometry args={[0.22, 0.22, 0.11, 24]} />
          <meshStandardMaterial color={C.coral} emissive={C.coral} emissiveIntensity={0.3} />
        </mesh>
      ))}

      {job && (
        <Mover to={jobSpot(job)} speed={1.6}>
          <RoundedBox args={[0.55, 0.55, 0.55]} radius={0.06}>
            <meshStandardMaterial color={crateColor} emissive={crateColor} emissiveIntensity={0.4} transparent opacity={0.9} />
          </RoundedBox>
          <Html position={[0, 0.6, 0]} center distanceFactor={11} zIndexRange={[5, 0]}>
            <div className="crate">job #{job.id}</div>
          </Html>
        </Mover>
      )}
    </>
  );
}

export default function FactoryView({ shift = 0, ...props }: { spreads: Spread[]; job?: Job; payouts: number; shift?: number }) {
  return (
    <div className="scene">
      <Canvas shadows camera={{ position: [0, 6, 17], fov: 40 }} onCreated={({ camera }) => camera.lookAt(0, 2.2, 0)}>
        <color attach="background" args={[C.bg]} />
        <fog attach="fog" args={[C.bg, 20, 38]} />
        <Mover to={[shift, 0, 0]} speed={2.5}>
          <Scene {...props} />
        </Mover>
      </Canvas>
    </div>
  );
}
