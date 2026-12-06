"use client";

// "Glass Core Exchange": recruiter, agents and underwriter in bays around a glass test core.
// Everything is a procedural primitive and is driven only by the market state passed in.
import { useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Html, RoundedBox } from "@react-three/drei";
import * as THREE from "three";
import { createContext, useContext, useEffect, useState } from "react";

/** Live world x/z of each walking character, so a carried parcel can stay in its hands. */
const LIVE_POS: Record<string, THREE.Vector3> = {};
const SelectCtx = createContext<{ onSelect?: (id: string) => void; selected?: string | null }>({});
import City from "./City";
import { AgentBad, AgentGood, Recruiter, Underwriter, type Beat, type Gag } from "./Characters";
import type { Job, Spread } from "@credenza/shared";

// Daylight palette (light mode).
export const C = {
  bg: "#dfe8fb", panel: "#ffffff", ice: "#1a2040", cyan: "#1FA9D6", violet: "#7F6CF0", coral: "#F2665A", steel: "#c9d2ea",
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

const WALK = 2.4;
const LANE_Z = 2.2; // units per second
/** Walks its children `dx` away from home: lerps x, turns to face the way it goes, hops while moving. */
function Walker({ id, home, dx, children }: { id: string; home: number; dx: number; children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  useFrame(({ clock }, dt) => {
    const g = ref.current, b = body.current;
    if (!g || !b) return;
    const gap = dx - g.position.x;
    g.position.x += Math.sign(gap) * Math.min(Math.abs(gap), dt * WALK);
    const moving = Math.abs(gap) > 0.02;
    // step onto the front walkway while travelling so nobody walks through the core
    const zTarget = Math.abs(dx) > 0.01 || Math.abs(g.position.x) > 0.3 ? LANE_Z : 0;
    g.position.z += (zTarget - g.position.z) * Math.min(1, dt * 5);
    (LIVE_POS[id] ??= new THREE.Vector3()).set(home + g.position.x, b.position.y, g.position.z);
    const face = moving ? (gap > 0 ? 0.5 : -0.5) : 0;
    b.rotation.y += (face - b.rotation.y) * Math.min(1, dt * 8);
    b.position.y = moving ? Math.abs(Math.sin(clock.elapsedTime * 9)) * 0.05 : b.position.y * 0.8;
    b.rotation.z = moving ? 0 : 0;
  });
  return <group ref={ref}><group ref={body}>{children}</group></group>;
}

function Robot({ id, x, dx = 0, doing, color, label, sub, children }: { id: string; x: number; dx?: number; doing?: string; color: string; eyes?: string; label: string; sub?: string; children?: React.ReactNode }) {
  const { onSelect, selected } = useContext(SelectCtx);
  const [hover, setHover] = useState(false);
  useEffect(() => { document.body.style.cursor = hover ? "pointer" : ""; }, [hover]);
  return (
    <group
      position={[x, 0, 0]}
      onClick={(e) => { e.stopPropagation(); onSelect?.(id); }}
      onPointerOver={(e) => { e.stopPropagation(); setHover(true); }}
      onPointerOut={() => setHover(false)}
      scale={hover || selected === id ? 1.06 : 1}
    >
      <mesh position={[0, 0.1, 0]} receiveShadow>
        <cylinderGeometry args={[1.1, 1.2, 0.2, 40]} />
        <meshStandardMaterial color={C.panel} />
      </mesh>
      <mesh position={[0, 0.21, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.0, 1.12, 48]} />
        <meshBasicMaterial color={color} />
      </mesh>
      <Walker id={id} home={x} dx={dx}>
        <group position={[0, 0.2, 0]} scale={1.4}>{children}</group>
        <Html position={[0, 3.55, 0]} center distanceFactor={11} zIndexRange={[5, 0]}>
          <div className="tag" style={{ borderColor: color }}>
            {label}
            {sub && <span>{sub}</span>}
          </div>
        </Html>
        {doing && (
          <Html position={[0, 4.35, 0]} center distanceFactor={11} zIndexRange={[6, 0]}>
            <div className="doing" key={doing}>{doing}</div>
          </Html>
        )}
      </Walker>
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

/** The job parcel: rides in its carrier's hands; on every hand-off it arcs over in a visible toss. */
function Parcel({ carrier, rest, children }: { carrier: string | null; rest: V3; children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const hop = useRef({ key: "", t: 1, from: new THREE.Vector3() });
  const tgt = useRef(new THREE.Vector3());
  useFrame((_, dt) => {
    const g = ref.current;
    if (!g) return;
    const lp = carrier ? LIVE_POS[carrier] : undefined;
    if (lp) tgt.current.set(lp.x, 1.6 + lp.y, lp.z + 1.0);
    else tgt.current.set(...rest);
    const key = `${carrier}|${rest.join()}`;
    const h = hop.current;
    if (key !== h.key) { if (h.key) { h.from.copy(g.position); h.t = 0; } h.key = key; }
    if (h.t < 1) {
      h.t = Math.min(1, h.t + dt / 0.9);
      const k = h.t * h.t * (3 - 2 * h.t);
      g.position.lerpVectors(h.from, tgt.current, k);
      g.position.y += Math.sin(Math.PI * h.t) * 1.4;
      g.rotation.z = Math.sin(Math.PI * h.t) * 0.6;
    } else {
      g.position.lerp(tgt.current, Math.min(1, dt * 20));
      g.rotation.z = 0;
    }
  });
  return <group ref={ref} position={rest}>{children}</group>;
}

type Actor = "hirer" | "agent-good" | "agent-bad" | "bot";
/** Turns market changes into per-character gags. */
function useBeats(spreads: Spread[], job?: Job) {
  const [beats, setBeats] = useState<Record<Actor, Beat>>({
    hirer: { gag: "idle", n: 0 }, "agent-good": { gag: "idle", n: 0 }, "agent-bad": { gag: "idle", n: 0 }, bot: { gag: "idle", n: 0 },
  });
  // trips: how far each actor has walked from home, and who is holding the job crate
  const [away, setAway] = useState<Record<Actor, number>>({ hirer: 0, "agent-good": 0, "agent-bad": 0, bot: 0 });
  const [carrier, setCarrier] = useState<Actor | null>(null);
  const fire = (a: string, gag: Gag, delay = 0) =>
    setTimeout(() => setBeats((b) => (a in b ? { ...b, [a]: { gag, n: b[a as Actor].n + 1 } } : b)), delay);
  const walk = (a: string, dx: number, delay = 0) => setTimeout(() => setAway((w) => (a in w ? { ...w, [a]: dx } : w)), delay);
  const carry = (a: Actor | null, delay = 0) => setTimeout(() => setCarrier(a), delay);
  const [held, setHeld] = useState<Record<string, number | undefined>>({});
  const [botLoad, setBotLoad] = useState(false);
  const [doing, setDoing] = useState<Partial<Record<Actor, string>>>({});
  const say = (a: string, text: string | undefined, delay = 0) => setTimeout(() => setDoing((d) => ({ ...d, [a]: text })), delay);
  const key = job ? `${job.id}:${job.status}` : "";
  const prevKey = useRef("");
  const mounted = useRef(false);
  useEffect(() => { const t = setTimeout(() => { mounted.current = true; }, 0); return () => clearTimeout(t); }, []);
  useEffect(() => {
    if (key === prevKey.current) return;
    // only skip the job that was already there when the page loaded
    const first = prevKey.current === "" && !mounted.current;
    prevKey.current = key;
    mounted.current = true;
    if (first || !job) return;
    const ax = X[job.provider] ?? 0;
    if (job.status === "open") {
      // recruiter carries the parcel over to the hired agent, hands it off, walks home
      carry("hirer"); walk("hirer", ax - X.hirer - 1.6); say("hirer", `delivering job #${job.id} →`);
      const t = Math.abs(ax - X.hirer - 1.6) / WALK * 1000 + 200;
      walk(job.provider, -Math.sign(ax - X.hirer) * 0.6, t - 600); // agent steps up to receive it
      fire("hirer", "throw", t); carry(job.provider as Actor, t + 100); fire(job.provider, "catch", t + 900);
      say("hirer", undefined, t + 300); say(job.provider, `got job #${job.id} · working…`, t + 900);
      walk("hirer", 0, t + 1300); walk(job.provider, 0, t + 1300);
    }
    if (job.status === "submitted") {
      // agent hauls the parcel to the glass core, shoves it in, walks back
      carry(job.provider as Actor); walk(job.provider, -ax * 0.5); say(job.provider, `submitting job #${job.id} to tests`);
      const t = Math.abs(ax * 0.5) / WALK * 1000 + 150;
      fire(job.provider, "shove", t); carry(null, t + 100); walk(job.provider, 0, t + 900); say(job.provider, undefined, t + 900);
    }
    if (job.status === "passed") say(job.provider, "✓ tests passed · paid", 300), say(job.provider, undefined, 4000);
    if (job.status === "failed") say(job.provider, "✕ tests failed · stake slashed", 300), say(job.provider, undefined, 4000);
    if (job.status === "passed") fire(job.provider, "celebrate", 400);
    if (job.status === "failed") fire(job.provider, "pancake", 300);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const stakeKey = spreads.map((x) => `${x.provider}:${x.underwriterStake}`).join("|");
  const prevStake = useRef<Record<string, number>>({});
  useEffect(() => {
    let pulled = false;
    const before0 = { ...prevStake.current };
    for (const x of spreads) {
      const before = prevStake.current[x.provider];
      if (before !== undefined && x.underwriterStake < before) pulled = true;
      prevStake.current[x.provider] = x.underwriterStake;
    }
    const victim = spreads.find((x) => x.underwriterStake < (before0[x.provider] ?? x.underwriterStake))?.provider;
    if (pulled && victim) {
      // underwriter drives to the failed agent's backing, yanks it, hauls it home
      const d = X[victim] + 1.6 - X.bot;
      const t = 500 + Math.abs(d) / WALK * 1000;
      const was = before0[victim];
      setHeld((h) => ({ ...h, [victim]: was })); // backing stays on the agent until the underwriter gets there
      walk("bot", d, 500); say("bot", `withdrawing backing from ${victim}`, 500);
      fire("bot", "yank", t);
      setTimeout(() => { setHeld((h) => ({ ...h, [victim]: undefined })); setBotLoad(true); }, t);
      say("bot", `taking ${was - (spreads.find((x) => x.provider === victim)?.underwriterStake ?? 0)} HBAR back`, t);
      walk("bot", 0, t + 700);
      setTimeout(() => setBotLoad(false), t + 700 + Math.abs(d) / WALK * 1000);
      say("bot", undefined, t + 900 + Math.abs(d) / WALK * 1000);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stakeKey]);
  return { beats, away, carrier, doing, held, botLoad };
}

function Scene({ spreads, job, jobs = [], payouts }: { spreads: Spread[]; job?: Job; jobs?: Job[]; payouts: number }) {
  const { beats, away, carrier, doing, held, botLoad } = useBeats(spreads, job);
  const s = (p: string) => spreads.find((x) => x.provider === p);
  const cheapest = [...spreads].sort((a, b) => a.bps - b.bps)[0]?.provider;
  const crateColor = job?.status === "failed" ? C.coral : job?.status === "passed" ? C.cyan : "#F5B33B";
  return (
    <>
      {/* drei Html + React 19: the first Html root to mount can be dropped, so mount a dummy one first */}
      <Html><span /></Html>
      <hemisphereLight args={["#ffffff", "#c9d2ea", 1.1]} />
      <ambientLight intensity={0.35} />
      <directionalLight position={[6, 12, 8]} intensity={2.2} castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-16} shadow-camera-right={16} shadow-camera-top={12} shadow-camera-bottom={-12} />
      <City jobs={jobs} />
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

      <Robot id="hirer" x={X.hirer} dx={away.hirer} doing={doing.hirer} color={C.ice} label="RECRUITER" sub="hires cheapest spread"><Recruiter beat={beats.hirer} /></Robot>
      {(["agent-good", "agent-bad"] as const).map((p) => {
        const sp = s(p);
        const risky = (sp?.bps ?? 0) > 500 || (sp?.recentFails ?? 0) > 0;
        return (
          <group key={p}>
            <Robot
              id={p}
              x={X[p]}
              dx={away[p]}
              doing={doing[p]}
              color={risky ? C.coral : C.cyan}
              eyes={risky ? C.coral : C.cyan}
              label={p.toUpperCase()}
              sub={sp ? `first-loss ${sp.firstLoss} · fails ${sp.recentFails}` : undefined}
            >
              {p === "agent-good" ? (
                <AgentGood beat={beats[p]} worried={job?.status === "failed"} />
              ) : (
                <AgentBad beat={beats[p]} fails={sp?.recentFails ?? 0} />
              )}
            </Robot>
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
              <Mover key={i} speed={1.5} to={i < Math.ceil((held[p] ?? sp?.underwriterStake ?? 0) / 40) ? [X[p] + 0.2 + (i % 3) * 0.32, 0.38 + Math.floor(i / 3) * 0.32, -1.3] : [X.bot - 1.4 + (i % 3) * 0.32 + (p === "agent-bad" ? 0 : 1.0), 0.38 + Math.floor(i / 3) * 0.32, -1.5]}>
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
      <Robot id="bot" x={X.bot} dx={away.bot} doing={doing.bot} color={C.violet} label="UNDERWRITER" sub="backs or withdraws">
        <group rotation={[0, -0.6, 0]}><Underwriter beat={beats.bot} alarm={job?.status === "failed"} /></group>
      </Robot>

      {/* payout coins received by the recruiter */}
      {Array.from({ length: Math.min(payouts, 4) }, (_, i) => (
        <mesh key={i} position={[X.hirer - 0.85, 0.25 + i * 0.14, 0.6]}>
          <cylinderGeometry args={[0.22, 0.22, 0.11, 24]} />
          <meshStandardMaterial color={C.coral} emissive={C.coral} emissiveIntensity={0.3} />
        </mesh>
      ))}

      {/* backing the underwriter is hauling home */}
      {botLoad && (
        <Parcel carrier="bot" rest={[X.bot, 1, 0]}>
          <RoundedBox args={[0.8, 0.5, 0.6]} radius={0.05}>
            <meshStandardMaterial color={C.violet} emissive={C.violet} emissiveIntensity={0.35} />
          </RoundedBox>
        </Parcel>
      )}
      {job && (
        <Parcel carrier={carrier} rest={jobSpot(job)}>
          <RoundedBox args={[0.75, 0.75, 0.75]} radius={0.06}>
            <meshStandardMaterial color={crateColor} emissive={crateColor} emissiveIntensity={0.4} transparent opacity={0.9} />
          </RoundedBox>
          <Html position={[0, 0.6, 0]} center distanceFactor={11} zIndexRange={[5, 0]}>
            <div className="crate">job #{job.id}</div>
          </Html>
        </Parcel>
      )}
    </>
  );
}

/** Pull the camera back on narrow/portrait screens so the whole street (about 16 units) stays in frame. */
function FitCamera() {
  const { camera, size } = useThree();
  useEffect(() => {
    const aspect = size.width / size.height;
    const z = 17 * Math.max(1, 1.75 / aspect);
    camera.position.set(0, 5 + (z - 17) * 0.25, z);
    camera.lookAt(0, 3 - (z - 17) * 0.06, 0);
    camera.updateProjectionMatrix();
  }, [camera, size]);
  return null;
}

/** Flips the loading veil off once the scene has drawn its first frame. */
function FirstFrame({ onReady }: { onReady: () => void }) {
  const done = useRef(false);
  useFrame(() => { if (!done.current) { done.current = true; onReady(); } });
  return null;
}

export default function FactoryView({ shift = 0, onSelect, selected, ...props }: { spreads: Spread[]; job?: Job; jobs?: Job[]; payouts: number; shift?: number; onSelect?: (id: string) => void; selected?: string | null }) {
  const [ready, setReady] = useState(false);
  return (
    <div className="scene" style={{ backgroundImage: `url(${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/backdrop.jpg)` }}>
      {!ready && <div className="scene-loading" role="status"><span className="spin" /> Loading the exchange from Hedera testnet…</div>}
      <Canvas shadows gl={{ alpha: true }} camera={{ position: [0, 5, 17], fov: 42 }} onCreated={({ camera }) => camera.lookAt(0, 3, 0)}>
        <FirstFrame onReady={() => setReady(true)} />
        <fog attach="fog" args={[C.bg, 26, 60]} />
        <FitCamera />
        <Mover to={[shift, 0, 0]} speed={2.5}>
          <SelectCtx.Provider value={{ onSelect, selected }}>
            <Scene {...props} />
          </SelectCtx.Provider>
        </Mover>
      </Canvas>
    </div>
  );
}
