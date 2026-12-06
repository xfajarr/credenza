"use client";

// Midnight Parcel Depot set dressing: floor, lanes, racks, parcels, dock doors, truck, lamps, conveyor.
// Static props are cheap primitives; a few things move (rollers, parcels on the belt, swinging lamps).
import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Html, RoundedBox } from "@react-three/drei";
import type { Job } from "@credenza/shared";
import * as THREE from "three";

const P = { floor: "#121838", lane: "#2a3358", wall: "#0f1430", frame: "#3a4478", ice: "#F0F4FF", cyan: "#62DBFF", violet: "#A995FF", coral: "#FF8078", hazard: "#ffcf5a", dark: "#1b2148", steel: "#8a93b8" };
const PARCEL = [P.violet, P.cyan, P.coral, "#c8b6ff", "#9fe7ff"];
const mat = (color: string, rough = 0.7) => <meshStandardMaterial color={color} roughness={rough} />;
const glow = (color: string, i = 1.2) => <meshStandardMaterial color={color} emissive={color} emissiveIntensity={i} toneMapped={false} />;

function Parcel({ position, color, size = 0.5, rot = 0 }: { position: [number, number, number]; color: string; size?: number; rot?: number }) {
  return (
    <group position={position} rotation={[0, rot, 0]}>
      <RoundedBox args={[size, size * 0.8, size]} radius={0.04}>{mat(color, 0.6)}</RoundedBox>
      <mesh position={[0, 0, 0]}><boxGeometry args={[size * 0.18, size * 0.81, size * 1.01]} />{mat(P.ice, 0.5)}</mesh>
    </group>
  );
}

function Rack({ x, z, rot = 0 }: { x: number; z: number; rot?: number }) {
  const W = 3.2, H = 3, D = 0.9;
  return (
    <group position={[x, 0, z]} rotation={[0, rot, 0]}>
      {[-W / 2, W / 2].map((px) => [-D / 2, D / 2].map((pz) => (
        <mesh key={`${px}${pz}`} position={[px, H / 2, pz]}><boxGeometry args={[0.08, H, 0.08]} />{mat(P.frame)}</mesh>
      )))}
      {[0.35, 1.35, 2.35].map((y, i) => (
        <group key={y}>
          <mesh position={[0, y, 0]}><boxGeometry args={[W, 0.06, D]} />{mat(P.coral, 0.5)}</mesh>
          {[-1.1, -0.35, 0.4, 1.1].map((px, j) => ((i + j) % 4 === 3 ? null : (
            <Parcel key={px} position={[px, y + 0.25, 0]} color={PARCEL[(i * 3 + j) % PARCEL.length]} size={0.55} rot={((i + j) % 3) * 0.12} />
          )))}
        </group>
      ))}
    </group>
  );
}

function DockDoor({ x, open = 0.25 }: { x: number; open?: number }) {
  return (
    <group position={[x, 0, -7.4]}>
      <mesh position={[0, 1.8, 0]}><boxGeometry args={[3.2, 3.6, 0.1]} />{mat("#0a0e26")}</mesh>
      {Array.from({ length: 9 }, (_, i) => (
        <mesh key={i} position={[0, 3.5 - i * 0.3 - open * 3.4 * 0 , 0.07]} visible={3.5 - i * 0.3 > open * 3.6}>
          <boxGeometry args={[3, 0.26, 0.05]} />{mat(P.steel, 0.5)}
        </mesh>
      ))}
      {[-1.65, 1.65].map((px) => (
        <group key={px} position={[px, 0.9, 0.12]}>
          {Array.from({ length: 4 }, (_, i) => (
            <mesh key={i} position={[0, i * 0.42 - 0.6, 0]}><boxGeometry args={[0.22, 0.2, 0.04]} />{mat(i % 2 ? "#111" : P.hazard, 0.6)}</mesh>
          ))}
        </group>
      ))}
      <mesh position={[0, 3.85, 0.1]}><boxGeometry args={[0.6, 0.12, 0.05]} />{glow(P.cyan, 0.8)}</mesh>
    </group>
  );
}

function Truck({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]} rotation={[0, Math.PI, 0]}>
      <RoundedBox args={[2.2, 1.8, 3.4]} radius={0.12} position={[0, 1.3, 0.6]}>{mat(P.violet, 0.5)}</RoundedBox>
      <RoundedBox args={[2.0, 1.3, 1.3]} radius={0.2} position={[0, 1.0, -1.7]}>{mat("#c8b6ff", 0.4)}</RoundedBox>
      <mesh position={[0, 1.25, -2.36]}><boxGeometry args={[1.6, 0.5, 0.02]} />{mat("#0b1030", 0.1)}</mesh>
      {[[-1.05, -1.6], [1.05, -1.6], [-1.05, 1.4], [1.05, 1.4]].map(([px, pz]) => (
        <mesh key={`${px}${pz}`} position={[px, 0.38, pz]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.38, 0.38, 0.3, 18]} />{mat("#111", 0.8)}</mesh>
      ))}
      <mesh position={[0, 1.4, 2.32]}><boxGeometry args={[1.6, 0.4, 0.02]} />{glow(P.ice, 0.3)}</mesh>
    </group>
  );
}

function Lamp({ x, z, light = false }: { x: number; z: number; light?: boolean }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (ref.current) ref.current.rotation.z = Math.sin(clock.elapsedTime * 0.8 + x) * 0.04;
  });
  return (
    <group ref={ref} position={[x, 7.5, z]}>
      <mesh position={[0, -1.2, 0]}><cylinderGeometry args={[0.02, 0.02, 2.4]} />{mat("#333a60")}</mesh>
      <mesh position={[0, -2.5, 0]}><coneGeometry args={[0.55, 0.4, 24, 1, true]} /><meshStandardMaterial color="#2b3468" side={THREE.DoubleSide} /></mesh>
      <mesh position={[0, -2.68, 0]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[0.45, 24]} />{glow("#e8f4ff", 2)}</mesh>
      {light && <spotLight position={[0, -2.7, 0]} angle={0.75} penumbra={0.6} intensity={30} distance={11} color="#dfefff" />}
    </group>
  );
}

function Cone({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.03, 0]}><boxGeometry args={[0.45, 0.06, 0.45]} />{mat(P.coral)}</mesh>
      <mesh position={[0, 0.3, 0]}><coneGeometry args={[0.17, 0.5, 16]} />{mat(P.coral, 0.5)}</mesh>
      <mesh position={[0, 0.3, 0]}><cylinderGeometry args={[0.105, 0.125, 0.08, 16]} />{mat(P.ice)}</mesh>
    </group>
  );
}

function Pallet({ x, z, stack = 3, rot = 0 }: { x: number; z: number; stack?: number; rot?: number }) {
  return (
    <group position={[x, 0, z]} rotation={[0, rot, 0]}>
      {[-0.4, 0, 0.4].map((pz) => <mesh key={pz} position={[0, 0.06, pz]}><boxGeometry args={[1.2, 0.12, 0.2]} />{mat("#7a5a3a")}</mesh>)}
      <mesh position={[0, 0.15, 0]}><boxGeometry args={[1.2, 0.05, 1.1]} />{mat("#8a6a46")}</mesh>
      {Array.from({ length: stack }, (_, i) => (
        <Parcel key={i} position={[(i % 2) * 0.5 - 0.25, 0.4 + Math.floor(i / 2) * 0.42, ((i + 1) % 2) * 0.3 - 0.15]} color={PARCEL[(i + 2) % PARCEL.length]} size={0.5} rot={i * 0.2} />
      ))}
    </group>
  );
}

/** Roller conveyor along the front, with parcels drifting along to keep the hall alive. */
const STATUS_COLOR: Record<string, string> = { open: P.ice, submitted: P.violet, passed: P.cyan, failed: P.coral };

/** Conveyor = the job queue. Each parcel is a real job (invoice -> JSON), colored and tagged by status. */
function Conveyor({ from, to, z, jobs }: { from: number; to: number; z: number; jobs: Job[] }) {
  const len = to - from;
  const rollers = Math.floor(len / 0.32);
  const belt = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    belt.current?.children.forEach((c) => {
      c.position.x += dt * 0.6;
      if (c.position.x > to) c.position.x = from;
    });
  });
  return (
    <group position={[0, 0, z]}>
      {[-0.42, 0.42].map((pz) => (
        <mesh key={pz} position={[(from + to) / 2, 0.42, pz]}><boxGeometry args={[len, 0.12, 0.08]} />{mat(P.coral, 0.5)}</mesh>
      ))}
      {Array.from({ length: rollers }, (_, i) => (
        <mesh key={i} position={[from + i * 0.32 + 0.16, 0.34, 0]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.07, 0.07, 0.8, 10]} />{mat("#9aa3c8", 0.35)}</mesh>
      ))}
      {Array.from({ length: Math.ceil(len / 2) }, (_, i) => (
        <mesh key={i} position={[from + i * 2 + 0.5, 0.17, 0]}><boxGeometry args={[0.1, 0.34, 0.8]} />{mat(P.frame)}</mesh>
      ))}
      <group ref={belt}>
        {(jobs.length ? jobs.slice(0, 6) : [undefined, undefined, undefined]).map((j, i, arr) => (
          <group key={j?.id ?? `q${i}`} position={[from + (i * len) / arr.length, 0.62, 0]}>
            <Parcel position={[0, 0, 0]} color={j ? STATUS_COLOR[j.status] ?? P.ice : PARCEL[i + 1]} size={0.46} rot={i * 0.3} />
            <Html position={[0, 0.5, 0]} center distanceFactor={11} zIndexRange={[5, 0]}>
              <div className={`crate parcel-${j?.status ?? "queued"}`}>
                {j ? `job #${j.id} · ${j.amount} HBAR · ${j.status}` : "invoice → JSON"}
              </div>
            </Html>
          </group>
        ))}
      </group>
      <Html position={[0, -0.15, 0.9]} center distanceFactor={11} zIndexRange={[5, 0]}>
        <div className="sign">JOB QUEUE ▸ each parcel = one invoice → JSON job</div>
      </Html>
    </group>
  );
}

export default function Depot({ jobs = [] }: { jobs?: Job[] }) {
  return (
    <group>
      {/* floor + painted lanes */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[60, 40]} />{mat(P.floor, 0.9)}</mesh>
      {[-1.2, 3.6].map((z) => (
        <mesh key={z} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, z]}><planeGeometry args={[22, 0.08]} />{glow(P.lane, 0.6)}</mesh>
      ))}
      {Array.from({ length: 10 }, (_, i) => (
        <mesh key={i} rotation={[-Math.PI / 2, 0, -0.6]} position={[-10.5 + i * 0.5, 0.006, -5.6]}><planeGeometry args={[0.18, 1.1]} />{mat(P.hazard, 0.6)}</mesh>
      ))}
      {/* back wall + doors */}
      <mesh position={[0, 4, -7.6]}><boxGeometry args={[40, 8, 0.2]} />{mat(P.wall, 0.9)}</mesh>
      {Array.from({ length: 13 }, (_, i) => (
        <mesh key={i} position={[-18 + i * 3, 4, -7.45]}><boxGeometry args={[0.25, 8, 0.15]} />{mat("#161d45")}</mesh>
      ))}
      <mesh position={[0, 6.6, -7.45]}><boxGeometry args={[40, 0.25, 0.15]} />{mat("#161d45")}</mesh>
      <DockDoor x={-2} />
      <DockDoor x={2.2} open={0.35} />
      <DockDoor x={6.4} />
      <Truck x={9.8} z={-4.6} />
      {/* racks */}
      <Rack x={-10} z={-5.8} />
      <Rack x={-6.3} z={-5.8} />
      <Rack x={-12.5} z={-1.8} rot={Math.PI / 2} />
      <Rack x={12.6} z={0.5} rot={-Math.PI / 2} />
      {/* clutter */}
      <Pallet x={-9} z={2.6} stack={4} rot={0.2} />
      <Pallet x={10} z={-1.6} stack={5} rot={-0.15} />
      <Pallet x={-2.4} z={-5.6} stack={3} />
      <Cone x={-5.2} z={3.6} /><Cone x={8.6} z={3.2} /><Cone x={1.8} z={-4.8} />
      <Parcel position={[-8.1, 0.2, 4.1]} color={PARCEL[0]} size={0.5} rot={0.4} />
      <Parcel position={[9.4, 0.2, 2.3]} color={PARCEL[2]} size={0.45} rot={-0.3} />
      <Conveyor from={-11} to={11} z={4.6} jobs={jobs} />
      {/* lamps */}
      <Lamp x={-5} z={0} light /><Lamp x={0} z={-1} /><Lamp x={5} z={0} light /><Lamp x={-10} z={-3} /><Lamp x={10} z={-2} />
    </group>
  );
}
