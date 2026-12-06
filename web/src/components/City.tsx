"use client";

// Daylight city plaza: the agents work on a town square. Buildings, trees, lamps, traffic,
// and a parcel street in front where each parcel is a real job (invoice -> JSON).
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Html, RoundedBox } from "@react-three/drei";
import * as THREE from "three";
import type { Job } from "@credenza/shared";

export const L = {
  sky: "#dfe8fb", ground: "#e9eefa", plaza: "#f6f8ff", road: "#7d88ab", curb: "#c9d2ea", line: "#ffffff",
  cyan: "#1FA9D6", violet: "#7F6CF0", coral: "#F2665A", ice: "#ffffff", ink: "#1a2040",
  bA: "#c9d6f5", bB: "#d9d1fb", bC: "#ffd9d3", bD: "#cfeefa", glass: "#9fb4e6", leaf: "#7fd1a8", trunk: "#9a7b5b",
};
const PARCEL = [L.violet, L.cyan, L.coral, "#b9a9ff", "#7ed6f2"];
const mat = (color: string, rough = 0.75) => <meshStandardMaterial color={color} roughness={rough} />;
const glow = (color: string, i = 0.6) => <meshStandardMaterial color={color} emissive={color} emissiveIntensity={i} />;

function Parcel({ color, size = 0.46, rot = 0 }: { color: string; size?: number; rot?: number }) {
  return (
    <group rotation={[0, rot, 0]}>
      <RoundedBox args={[size, size * 0.8, size]} radius={0.05}>{mat(color, 0.55)}</RoundedBox>
      <mesh><boxGeometry args={[size * 0.18, size * 0.81, size * 1.01]} />{mat(L.ice, 0.5)}</mesh>
    </group>
  );
}

/** Stylized building: body + window grid + roof cap. */
function Building({ x, z, w, d, h, color, rot = 0 }: { x: number; z: number; w: number; d: number; h: number; color: string; rot?: number }) {
  const rows = Math.max(2, Math.floor(h / 1.1));
  const cols = Math.max(2, Math.floor(w / 0.9));
  return (
    <group position={[x, 0, z]} rotation={[0, rot, 0]}>
      <RoundedBox args={[w, h, d]} radius={0.12} position={[0, h / 2, 0]}>{mat(color, 0.85)}</RoundedBox>
      <mesh position={[0, h + 0.08, 0]}><boxGeometry args={[w * 0.92, 0.16, d * 0.92]} />{mat("#ffffff", 0.6)}</mesh>
      {Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => (
        <mesh key={`${r}-${c}`} position={[-w / 2 + (c + 0.5) * (w / cols), 0.8 + r * ((h - 1.1) / rows), d / 2 + 0.01]}>
          <planeGeometry args={[(w / cols) * 0.55, 0.5]} />
          {(r * 7 + c * 3) % 5 === 0 ? glow("#fff4c2", 0.5) : mat(L.glass, 0.2)}
        </mesh>
      )))}
    </group>
  );
}

function Tree({ x, z, s = 1 }: { x: number; z: number; s?: number }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => { if (ref.current) ref.current.rotation.z = Math.sin(clock.elapsedTime * 1.1 + x) * 0.03; });
  return (
    <group position={[x, 0, z]} scale={s}>
      <mesh position={[0, 0.5, 0]}><cylinderGeometry args={[0.08, 0.11, 1, 8]} />{mat(L.trunk)}</mesh>
      <group ref={ref} position={[0, 1, 0]}>
        <mesh position={[0, 0.45, 0]}><sphereGeometry args={[0.55, 16, 12]} />{mat(L.leaf, 0.9)}</mesh>
        <mesh position={[0.3, 0.75, 0.1]}><sphereGeometry args={[0.35, 14, 10]} />{mat("#93dcb6", 0.9)}</mesh>
      </group>
      <mesh position={[0, 0.06, 0]}><cylinderGeometry args={[0.45, 0.5, 0.12, 16]} />{mat(L.curb)}</mesh>
    </group>
  );
}

function StreetLamp({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 1.4, 0]}><cylinderGeometry args={[0.04, 0.06, 2.8, 8]} />{mat(L.ink, 0.5)}</mesh>
      <mesh position={[0.25, 2.8, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.03, 0.03, 0.5, 6]} />{mat(L.ink, 0.5)}</mesh>
      <mesh position={[0.5, 2.72, 0]}><sphereGeometry args={[0.14, 12, 10]} />{glow("#fff6cf", 0.9)}</mesh>
    </group>
  );
}

function Car({ color, lane, speed, offset }: { color: string; lane: number; speed: number; offset: number }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    const span = 40;
    const p = ((clock.elapsedTime * speed + offset) % span) - span / 2;
    ref.current.position.x = speed > 0 ? p : -p;
  });
  return (
    <group ref={ref} position={[0, 0, lane]} rotation={[0, speed > 0 ? 0 : Math.PI, 0]}>
      <RoundedBox args={[1.5, 0.45, 0.75]} radius={0.15} position={[0, 0.38, 0]}>{mat(color, 0.4)}</RoundedBox>
      <RoundedBox args={[0.8, 0.35, 0.68]} radius={0.12} position={[-0.1, 0.72, 0]}>{mat("#e9f0ff", 0.2)}</RoundedBox>
      {[[-0.5, 0.38], [0.5, 0.38], [-0.5, -0.38], [0.5, -0.38]].map(([px, pz]) => (
        <mesh key={`${px}${pz}`} position={[px, 0.17, pz]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.17, 0.17, 0.1, 14]} />{mat(L.ink, 0.8)}</mesh>
      ))}
    </group>
  );
}

const STATUS_COLOR: Record<string, string> = { open: "#ffffff", submitted: L.violet, passed: L.cyan, failed: L.coral };

/** Parcel street: each parcel rides a little hover cart; parcels are the live job queue. */
function ParcelStreet({ jobs, z }: { jobs: Job[]; z: number }) {
  const belt = useRef<THREE.Group>(null);
  const from = -12, to = 12;
  useFrame(({ clock }, dt) => {
    belt.current?.children.forEach((c, i) => {
      c.position.x += dt * 0.7;
      if (c.position.x > to) c.position.x = from;
      c.position.y = 0.45 + Math.sin(clock.elapsedTime * 3 + i) * 0.05;
    });
  });
  const items = jobs.length ? jobs.slice(0, 6) : [undefined, undefined, undefined];
  return (
    <group position={[0, 0, z]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}><planeGeometry args={[60, 1.4]} />{mat("#d3dbf2", 0.9)}</mesh>
      {Array.from({ length: 30 }, (_, i) => (
        <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[-29 + i * 2, 0.03, 0]}><planeGeometry args={[0.9, 0.06]} />{mat(L.cyan, 0.5)}</mesh>
      ))}
      <group ref={belt}>
        {items.map((j, i) => (
          <group key={j?.id ?? `q${i}`} position={[from + (i * (to - from)) / items.length, 0.45, 0]}>
            <mesh position={[0, -0.28, 0]}><cylinderGeometry args={[0.34, 0.3, 0.08, 20]} />{mat("#ffffff", 0.4)}</mesh>
            <mesh position={[0, -0.33, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.18, 0.28, 20]} />{glow(L.cyan, 0.8)}</mesh>
            <Parcel color={j ? STATUS_COLOR[j.status] ?? "#fff" : PARCEL[i + 1]} rot={i * 0.3} />
            <Html position={[0, 0.5, 0]} center distanceFactor={11} zIndexRange={[5, 0]}>
              <div className={`crate parcel-${j?.status ?? "queued"}`}>{j ? `job #${j.id} · ${j.amount} HBAR · ${j.status}` : "invoice → JSON"}</div>
            </Html>
          </group>
        ))}
      </group>
      <Html position={[0, -0.1, 0.95]} center distanceFactor={11} zIndexRange={[5, 0]}>
        <div className="sign">JOB QUEUE ▸ each parcel = one invoice → JSON job</div>
      </Html>
    </group>
  );
}

/** Puffy drifting cloud made of spheres. */
function Cloud({ x, y, z, s = 1, speed = 0.15 }: { x: number; y: number; z: number; s?: number; speed?: number }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    const span = 50;
    ref.current.position.x = ((x + clock.elapsedTime * speed * 10 + span / 2) % span) - span / 2;
    ref.current.position.y = y + Math.sin(clock.elapsedTime * 0.4 + x) * 0.15;
  });
  return (
    <group ref={ref} position={[x, y, z]} scale={s}>
      {[[0, 0, 0, 1], [0.9, -0.15, 0.1, 0.75], [-0.9, -0.2, 0, 0.7], [0.4, 0.45, -0.1, 0.7], [-0.4, 0.35, 0.1, 0.6]].map(([px, py, pz, r], i) => (
        <mesh key={i} position={[px, py, pz]} scale={[1, 0.8, 0.8]}><sphereGeometry args={[r, 18, 14]} /><meshStandardMaterial color="#ffffff" roughness={1} /></mesh>
      ))}
    </group>
  );
}

/** Hot-air balloon that bobs and slowly drifts. */
function Balloon({ x, y, z, color, s = 1 }: { x: number; y: number; z: number; color: string; s?: number }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    const t = clock.elapsedTime;
    ref.current.position.set(x + Math.sin(t * 0.15 + x) * 2, y + Math.sin(t * 0.7 + x) * 0.35, z);
    ref.current.rotation.z = Math.sin(t * 0.7 + x) * 0.06;
  });
  return (
    <group ref={ref} scale={s}>
      <mesh scale={[1, 1.15, 1]}><sphereGeometry args={[0.7, 20, 16]} /><meshStandardMaterial color={color} roughness={0.6} /></mesh>
      {[0, 1, 2].map((i) => (
        <mesh key={i} rotation={[0, (i * Math.PI) / 3, 0]} scale={[1.01, 1.16, 0.12]}><sphereGeometry args={[0.7, 20, 16]} /><meshStandardMaterial color="#ffffff" roughness={0.6} /></mesh>
      ))}
      {[-0.15, 0.15].map((px) => <mesh key={px} position={[px, -0.95, 0]}><cylinderGeometry args={[0.01, 0.01, 0.4]} /><meshStandardMaterial color="#1a2040" /></mesh>)}
      <mesh position={[0, -1.2, 0]}><boxGeometry args={[0.32, 0.22, 0.32]} /><meshStandardMaterial color="#9a7b5b" /></mesh>
    </group>
  );
}

export default function City({ jobs = [] }: { jobs?: Job[] }) {
  const blocks = useMemo(() => {
    const out: { x: number; z: number; w: number; d: number; h: number; color: string }[] = [];
    const cols = [L.bA, L.bB, L.bC, L.bD];
    let i = 0;
    for (let x = -22; x <= 22; x += 3.4) {
      const h = 1.6 + ((i * 37) % 4) * 0.8 + (Math.abs(x) > 12 ? 1.5 : 0);
      out.push({ x, z: -16 - (i % 2) * 1.6, w: 3, d: 2.4, h, color: cols[i % 4] });
      i++;
    }
    return out;
  }, []);
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[90, 60]} />{mat(L.ground, 0.95)}</mesh>
      {/* plaza the agents stand on */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, -0.4]} receiveShadow><planeGeometry args={[20, 7]} />{mat(L.plaza, 0.9)}</mesh>
      {Array.from({ length: 11 }, (_, i) => (
        <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[-10 + i * 2, 0.015, -0.4]}><planeGeometry args={[0.03, 7]} />{mat("#e3e9f8")}</mesh>
      ))}
      {/* back road with traffic */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, -6.6]}><planeGeometry args={[90, 3.4]} />{mat(L.road, 0.9)}</mesh>
      {Array.from({ length: 30 }, (_, i) => (
        <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[-44 + i * 3, 0.02, -6.6]}><planeGeometry args={[1.4, 0.1]} />{mat(L.line, 0.6)}</mesh>
      ))}
      {[-4.8, -8.4].map((z) => <mesh key={z} position={[0, 0.07, z]}><boxGeometry args={[90, 0.14, 0.3]} />{mat(L.curb)}</mesh>)}
      <Car color={L.coral} lane={-6} speed={2.2} offset={0} />
      <Car color={L.cyan} lane={-7.2} speed={-1.6} offset={13} />
      <Car color="#ffd166" lane={-6} speed={2.2} offset={22} />
      <Car color={L.violet} lane={-7.2} speed={-1.6} offset={31} />
      {/* skyline */}
      {blocks.map((b, i) => <Building key={i} {...b} />)}
      <Building x={-17} z={-3} w={3.2} d={3} h={5} color={L.bB} rot={Math.PI / 2} />
      <Building x={17.5} z={-2.5} w={3.2} d={3} h={6} color={L.bD} rot={-Math.PI / 2} />
      {/* greenery + lamps */}
      {[-11, -7.5, 7.5, 11].map((x) => <Tree key={x} x={x} z={-4} s={1.1} />)}
      <Tree x={-11.5} z={2.6} /><Tree x={11.5} z={2.4} s={0.9} />
      {[-9.5, -3.5, 3.5, 9.5].map((x) => <StreetLamp key={x} x={x} z={-4.4} />)}
      {/* benches */}
      {[-9, 9].map((x) => (
        <group key={x} position={[x, 0, 2.2]}>
          <mesh position={[0, 0.35, 0]}><boxGeometry args={[1.4, 0.08, 0.4]} />{mat(L.trunk)}</mesh>
          <mesh position={[0, 0.6, -0.18]}><boxGeometry args={[1.4, 0.4, 0.06]} />{mat(L.trunk)}</mesh>
          {[-0.6, 0.6].map((px) => <mesh key={px} position={[px, 0.17, 0]}><boxGeometry args={[0.06, 0.34, 0.36]} />{mat(L.ink, 0.5)}</mesh>)}
        </group>
      ))}
      {/* sky life */}
      <Cloud x={-6} y={8.5} z={-14} s={1.3} speed={0.12} />
      <Cloud x={4} y={9.6} z={-18} s={1.6} speed={0.08} />
      <Cloud x={14} y={8} z={-15} s={1.1} speed={0.1} />
      <Cloud x={-16} y={9.2} z={-20} s={1.8} speed={0.06} />
      <Balloon x={-2.5} y={8.2} z={-12} color={L.coral} s={0.9} />
      <Balloon x={7} y={9.5} z={-16} color={L.cyan} s={1.1} />
      <Balloon x={-11} y={7.4} z={-13} color={L.violet} s={0.8} />
      <ParcelStreet jobs={jobs} z={4.4} />
    </group>
  );
}
