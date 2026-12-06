"use client";

// Midnight Parcel Depot cast, built from primitives so every part can spring.
// Each character reacts to a `beat` (changes on every story event) with squash & stretch.
import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { RoundedBox } from "@react-three/drei";
import { animated, useSpring } from "@react-spring/three";
import * as THREE from "three";

export type Gag = "idle" | "catch" | "throw" | "shove" | "celebrate" | "pancake" | "yank";
export interface Beat { gag: Gag; n: number }

const C = { ice: "#F0F4FF", cyan: "#62DBFF", violet: "#A995FF", coral: "#FF8078", visor: "#0b1030", steel: "#8a93b8", dark: "#2a3358" };

/** Spring body: plays the gag's keyframes whenever beat.n changes, then settles back with overshoot. */
/** Idle routine per role: where the character is and how it's posed at time t (looping, not just jiggle). */
type Pose = { x?: number; z?: number; y?: number; ry?: number; rz?: number; rx?: number };
type Routine = (t: number) => Pose;
const ease = (v: number) => 0.5 - Math.cos(Math.PI * Math.max(0, Math.min(1, v))) / 2;
/** 0..1..0 bump between a and b inside a cycle of length len. */
const win = (t: number, len: number, a: number, b: number) => {
  const p = t % len;
  if (p < a || p > b) return 0;
  const m = (a + b) / 2;
  return p < m ? ease((p - a) / (m - a)) : ease((b - p) / (b - m));
};
export const ROUTINES: Record<string, Routine> = {
  // rolls up and down its lane, stops to look around and check the clipboard
  hirer: (t) => ({ x: Math.sin(t * 0.5) * 0.6, ry: Math.sin(t * 0.5 + 1.6) * 0.5 + win(t, 9, 5, 7) * 0.9, rx: win(t, 9, 1, 2.5) * 0.25 }),
  // busy worker: hops on the spot taping parcels, turns to the shelf now and then
  "agent-good": (t) => ({ y: Math.max(0, Math.sin(t * 6)) * 0.12 * win(t, 6, 0, 3.5), ry: win(t, 6, 3.6, 5.8) * -1.4, rz: Math.sin(t * 6) * 0.06 * win(t, 6, 0, 3.5) }),
  // dozes off and slumps, then jolts awake and spins around confused
  "agent-bad": (t) => ({ rz: win(t, 8, 0.5, 4.5) * 0.45, y: win(t, 8, 0.5, 4.5) * -0.12 + win(t, 8, 4.6, 5.3) * 0.5, ry: win(t, 8, 5.2, 7.6) * Math.PI * 2 * 0.5 }),
  // patrols in front of its dock, forks nodding as it goes
  bot: (t) => ({ x: Math.sin(t * 0.35) * 0.9, ry: Math.cos(t * 0.35) > 0 ? 0.25 : -0.25, rx: Math.sin(t * 2.2) * 0.04 }),
};

function SpringBody({ beat, children, wobble = 0, routine }: { beat: Beat; children: React.ReactNode; wobble?: number; routine?: Routine }) {
  const [s, api] = useSpring(() => ({ scale: [1, 1, 1], y: 0, rz: 0, ry: 0, rx: 0, config: { tension: 320, friction: 10 } }));
  useEffect(() => {
    if (beat.n === 0) return;
    const seq: Record<Gag, Parameters<typeof api.start>[0][]> = {
      idle: [],
      catch: [{ scale: [1.35, 0.6, 1.35], y: -0.1 }, { scale: [0.9, 1.2, 0.9], y: 0.25 }, { scale: [1, 1, 1], y: 0 }],
      throw: [{ scale: [0.85, 1.25, 0.85], rz: 0.35 }, { scale: [1.15, 0.85, 1.15], rz: -0.5 }, { scale: [1, 1, 1], rz: 0 }],
      shove: [{ scale: [1.2, 0.85, 1.2], rx: -0.3 }, { scale: [0.85, 1.2, 0.85], rx: 0.45 }, { scale: [1, 1, 1], rx: 0 }],
      celebrate: [{ scale: [1.3, 0.7, 1.3] }, { scale: [0.8, 1.35, 0.8], y: 1.1, ry: Math.PI * 2 }, { scale: [1.2, 0.8, 1.2], y: 0 }, { scale: [1, 1, 1], ry: 0, immediate: false }],
      pancake: [{ scale: [1.7, 0.25, 1.7], y: -0.05, rz: 0 }, { scale: [1.6, 0.3, 1.6], config: { duration: 900 } }, { scale: [0.9, 1.15, 0.9], rz: 0.25 }, { scale: [1, 1, 1], rz: 0 }],
      yank: [{ scale: [1.1, 0.9, 1.1], rx: 0.4 }, { scale: [0.95, 1.05, 0.95], rx: -0.25, y: 0.15 }, { scale: [1, 1, 1], rx: 0, y: 0 }],
    };
    const steps = seq[beat.gag];
    api.start({
      to: async (next) => {
        for (const st of steps) await next(st as never);
      },
    });
    if (beat.gag === "celebrate") setTimeout(() => api.set({ ry: 0 }), 1600);
  }, [beat.n, beat.gag, api]);

  const idle = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (!idle.current) return;
    const p = routine?.(t) ?? {};
    const g = idle.current;
    const k = 0.12; // smooth toward the routine pose so it never snaps
    g.position.x += ((p.x ?? 0) - g.position.x) * k;
    g.position.z += ((p.z ?? 0) - g.position.z) * k;
    g.position.y = Math.abs(Math.sin(t * 2.2)) * 0.04 + (p.y ?? 0);
    g.rotation.y += ((p.ry ?? 0) - g.rotation.y) * k;
    g.rotation.x += ((p.rx ?? 0) - g.rotation.x) * k;
    g.rotation.z = Math.sin(t * 1.3) * 0.03 + Math.sin(t * 7.1) * wobble * 0.08 + (p.rz ?? 0);
  });
  return (
    <group ref={idle}>
      <animated.group
        scale={s.scale as never}
        position-y={s.y}
        rotation-z={s.rz}
        rotation-y={s.ry}
        rotation-x={s.rx}
      >
        {children}
      </animated.group>
    </group>
  );
}

/** Lagging accessory: springs a beat after the body, for follow-through. */
function Lag({ children, beat, amount = 0.5 }: { children: React.ReactNode; beat: Beat; amount?: number }) {
  const [s, api] = useSpring(() => ({ rz: 0, config: { tension: 120, friction: 6 } }));
  useEffect(() => {
    if (beat.n === 0) return;
    api.start({ to: async (next) => { await next({ rz: amount }); await next({ rz: 0 }); }, delay: 90 });
  }, [beat.n, api, amount]);
  return <animated.group rotation-z={s.rz}>{children}</animated.group>;
}

function Spin({ children, speed = 1, axis = "y" }: { children: React.ReactNode; speed?: number; axis?: "x" | "y" | "z" }) {
  const ref = useRef<THREE.Group>(null);
  useFrame((_, dt) => { if (ref.current) ref.current.rotation[axis] += dt * speed; });
  return <group ref={ref}>{children}</group>;
}

function Blink({ children, every = 3.5, offset = 0 }: { children: React.ReactNode; every?: number; offset?: number }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    const p = (clock.elapsedTime + offset) % every;
    ref.current.scale.y = p < 0.12 ? 0.1 : 1;
  });
  return <group ref={ref}>{children}</group>;
}

const Glow = ({ color, intensity = 1 }: { color: string; intensity?: number }) => (
  <meshStandardMaterial color={color} emissive={color} emissiveIntensity={intensity} toneMapped={false} />
);
const Toy = ({ color, rough = 0.45 }: { color: string; rough?: number }) => (
  <meshStandardMaterial color={color} roughness={rough} metalness={0.05} />
);

function Visor({ w = 0.62, h = 0.36, z = 0.3, y = 0, children }: { w?: number; h?: number; z?: number; y?: number; children?: React.ReactNode }) {
  return (
    <group position={[0, y, z]}>
      <RoundedBox args={[w, h, 0.12]} radius={0.06}>
        <meshStandardMaterial color={C.visor} roughness={0.2} metalness={0.3} />
      </RoundedBox>
      <group position={[0, 0, 0.065]}>{children}</group>
    </group>
  );
}

/** Happy crescent eyes (^ ^). */
const Crescent = ({ x, color }: { x: number; color: string }) => (
  <mesh position={[x, -0.02, 0]} rotation={[0, 0, 0]}>
    <torusGeometry args={[0.06, 0.018, 8, 16, Math.PI]} />
    <Glow color={color} intensity={1.6} />
  </mesh>
);
const Dot = ({ x, color, r = 0.05, y = 0 }: { x: number; color: string; r?: number; y?: number }) => (
  <mesh position={[x, y, 0]}>
    <sphereGeometry args={[r, 16, 12]} />
    <Glow color={color} intensity={1.6} />
  </mesh>
);

/** Recruiter: white capsule on one big wheel, dispatch cap, clipboard. */
export function Recruiter({ beat }: { beat: Beat }) {
  return (
    <SpringBody beat={beat} routine={ROUTINES.hirer}>
      <mesh position={[0, 0.32, 0]} rotation={[0, 0, Math.PI / 2]}>
        <torusGeometry args={[0.26, 0.1, 12, 28]} />
        <Toy color={C.dark} />
      </mesh>
      <mesh position={[0, 0.32, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.17, 0.17, 0.16, 20]} />
        <Glow color={C.cyan} intensity={0.8} />
      </mesh>
      <mesh position={[0, 1.05, 0]}>
        <capsuleGeometry args={[0.42, 0.55, 8, 20]} />
        <Toy color={C.ice} />
      </mesh>
      <Visor y={1.25} z={0.38} w={0.66}>
        <Blink><Crescent x={-0.14} color={C.cyan} /><Crescent x={0.14} color={C.cyan} /></Blink>
      </Visor>
      {/* cap */}
      <Lag beat={beat} amount={0.4}>
        <group position={[0, 1.72, 0]}>
          <mesh><cylinderGeometry args={[0.36, 0.4, 0.22, 24]} /><Toy color={C.dark} /></mesh>
          <mesh position={[0, -0.08, 0.28]} scale={[1, 0.25, 1]}><cylinderGeometry args={[0.26, 0.26, 0.12, 20]} /><Toy color={C.coral} /></mesh>
          <mesh position={[0, 0.03, 0.36]}><boxGeometry args={[0.12, 0.12, 0.02]} /><Glow color={C.ice} intensity={0.5} /></mesh>
        </group>
      </Lag>
      {/* arms + clipboard */}
      <mesh position={[0.5, 1.0, 0.1]} rotation={[0, 0, -0.6]}><capsuleGeometry args={[0.07, 0.3, 6, 10]} /><Toy color={C.ice} /></mesh>
      <mesh position={[-0.5, 1.0, 0.1]} rotation={[0, 0, 0.6]}><capsuleGeometry args={[0.07, 0.3, 6, 10]} /><Toy color={C.ice} /></mesh>
      <group position={[-0.55, 0.85, 0.3]} rotation={[0.2, 0.3, 0.15]}>
        <RoundedBox args={[0.32, 0.42, 0.04]} radius={0.02}><Toy color={C.dark} /></RoundedBox>
        <mesh position={[0, 0.05, 0.025]}><boxGeometry args={[0.22, 0.22, 0.01]} /><Toy color={C.ice} /></mesh>
      </group>
    </SpringBody>
  );
}

/** Agent Good: cyan pear on roller feet, steady dot eyes, tape spool. */
export function AgentGood({ beat, worried = false }: { beat: Beat; worried?: boolean }) {
  return (
    <SpringBody beat={beat} routine={ROUTINES["agent-good"]}>
      {[-0.22, 0.22].map((x) => (
        <mesh key={x} position={[x, 0.12, 0.05]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.12, 0.12, 0.16, 18]} />
          <Toy color={C.dark} />
        </mesh>
      ))}
      <mesh position={[0, 0.62, 0]} scale={[1, 0.9, 0.9]}><sphereGeometry args={[0.5, 28, 20]} /><Toy color={C.cyan} /></mesh>
      <mesh position={[0, 1.2, 0]}><sphereGeometry args={[0.4, 28, 20]} /><Toy color={C.cyan} /></mesh>
      <mesh position={[0, 0.62, 0.42]} scale={[1, 1, 0.4]}><sphereGeometry args={[0.24, 20, 14]} /><Toy color={C.ice} /></mesh>
      <Visor y={1.22} z={0.33} w={0.56} h={0.3}>
        <Blink offset={1}>
          {worried ? (<><Dot x={-0.12} color={C.ice} r={0.04} /><Dot x={0.12} color={C.ice} r={0.04} /></>) : (<><Dot x={-0.12} color={C.cyan} /><Dot x={0.12} color={C.cyan} /></>)}
        </Blink>
      </Visor>
      {/* antenna */}
      <Lag beat={beat} amount={-0.6}>
        <mesh position={[0, 1.7, 0]}><cylinderGeometry args={[0.025, 0.025, 0.25]} /><Toy color={C.steel} /></mesh>
        <mesh position={[0, 1.85, 0]}><sphereGeometry args={[0.07]} /><Glow color={C.cyan} intensity={1.4} /></mesh>
      </Lag>
      {/* tape spool */}
      <Spin speed={4} axis="x"><group position={[0.55, 0.75, 0.1]} rotation={[0, Math.PI / 2, 0]}>
        <mesh><torusGeometry args={[0.16, 0.07, 10, 20]} /><Toy color={C.ice} /></mesh>
        <mesh><cylinderGeometry args={[0.08, 0.08, 0.1, 12]} /><Toy color={C.coral} /></mesh>
      </group></Spin>
      <mesh position={[-0.5, 0.75, 0.1]} rotation={[0, 0, 0.5]}><capsuleGeometry args={[0.07, 0.25, 6, 10]} /><Toy color={C.cyan} /></mesh>
    </SpringBody>
  );
}

/** Agent Bad: wide coral ball, one big googly eye + one squint, bent antenna, mismatched wheels. */
export function AgentBad({ beat, fails = 0 }: { beat: Beat; fails?: number }) {
  const pupil = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (pupil.current) {
      const t = clock.elapsedTime * (2 + fails);
      pupil.current.position.set(Math.sin(t) * 0.035, Math.cos(t * 1.3) * 0.03, 0.05);
    }
  });
  return (
    <SpringBody beat={beat} wobble={Math.min(1, 0.3 + fails * 0.35)} routine={ROUTINES["agent-bad"]}>
      <mesh position={[-0.28, 0.16, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.16, 0.16, 0.14, 18]} /><Toy color={C.dark} /></mesh>
      <mesh position={[0.3, 0.1, 0]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.1, 0.1, 0.18, 6]} /><Toy color={C.steel} /></mesh>
      <mesh position={[0, 0.72, 0]} scale={[1.15, 0.95, 1]}><sphereGeometry args={[0.58, 28, 20]} /><Toy color={C.coral} /></mesh>
      {/* patch */}
      <mesh position={[0.25, 0.45, 0.48]} rotation={[0, 0, 0.6]}><boxGeometry args={[0.2, 0.05, 0.02]} /><Toy color={C.ice} /></mesh>
      <mesh position={[0.25, 0.45, 0.48]} rotation={[0, 0, -0.6]}><boxGeometry args={[0.2, 0.05, 0.02]} /><Toy color={C.ice} /></mesh>
      <Visor y={0.88} z={0.5} w={0.7} h={0.34}>
        {/* googly eye */}
        <mesh position={[-0.15, 0.01, 0]}><sphereGeometry args={[0.11, 18, 12]} /><Toy color={C.ice} rough={0.2} /></mesh>
        <mesh ref={pupil} position={[-0.15, 0, 0.05]}><sphereGeometry args={[0.05, 12, 10]} /><meshBasicMaterial color="#000" /></mesh>
        {/* squint */}
        <mesh position={[0.16, 0, 0.06]} rotation={[0, 0, 0.25]}><boxGeometry args={[0.13, 0.03, 0.02]} /><Glow color={C.coral} intensity={1.6} /></mesh>
        {/* tongue */}
        <mesh position={[0.02, -0.14, 0.04]} scale={[1, 0.6, 0.5]}><sphereGeometry args={[0.05, 12, 8]} /><Toy color="#ff5a7a" /></mesh>
      </Visor>
      {/* bent antenna that whips around */}
      <Lag beat={beat} amount={1.1}>
        <group position={[0.18, 1.25, 0]} rotation={[0, 0, -0.4]}>
          <mesh position={[0, 0.12, 0]}><cylinderGeometry args={[0.025, 0.025, 0.25]} /><Toy color={C.steel} /></mesh>
          <mesh position={[0.08, 0.3, 0]} rotation={[0, 0, -0.9]}><cylinderGeometry args={[0.022, 0.022, 0.2]} /><Toy color={C.steel} /></mesh>
          <mesh position={[0.17, 0.36, 0]}><sphereGeometry args={[0.07]} /><Glow color={C.coral} intensity={1.6} /></mesh>
        </group>
      </Lag>
      <mesh position={[-0.62, 0.75, 0.1]} rotation={[0, 0, 1.1]}><capsuleGeometry args={[0.07, 0.25, 6, 10]} /><Toy color={C.coral} /></mesh>
      <mesh position={[0.64, 0.9, 0.1]} rotation={[0, 0, -2.2]}><capsuleGeometry args={[0.07, 0.25, 6, 10]} /><Toy color={C.coral} /></mesh>
    </SpringBody>
  );
}

/** Underwriter: violet forklift with treads, sleepy slit eyes, beacon, forks. */
export function Underwriter({ beat, alarm = false }: { beat: Beat; alarm?: boolean }) {
  const beacon = useRef<THREE.MeshStandardMaterial>(null);
  useFrame(({ clock }) => {
    if (beacon.current) beacon.current.emissiveIntensity = alarm ? 1 + Math.sin(clock.elapsedTime * 12) * 1 : 0.6;
  });
  return (
    <SpringBody beat={beat} routine={ROUTINES.bot}>
      {/* treads */}
      {[-0.32, 0.32].map((z) => (
        <group key={z} position={[0, 0.17, z]}>
          <RoundedBox args={[1.0, 0.3, 0.18]} radius={0.12}><Toy color={C.dark} /></RoundedBox>
          {[-0.3, 0, 0.3].map((x) => (
            <mesh key={x} position={[x, 0, 0.1]} rotation={[Math.PI / 2, 0, 0]}><cylinderGeometry args={[0.09, 0.09, 0.03, 14]} /><Toy color={C.steel} /></mesh>
          ))}
        </group>
      ))}
      <RoundedBox args={[0.95, 0.75, 0.75]} radius={0.18} position={[0, 0.72, 0]}><Toy color={C.violet} /></RoundedBox>
      {/* hazard stripe */}
      <mesh position={[0.48, 0.6, 0]}><boxGeometry args={[0.02, 0.12, 0.6]} /><Toy color={C.ice} /></mesh>
      <Visor y={0.82} z={0.38} w={0.62} h={0.3}>
        {/* sleepy slits with half-lids */}
        {[-0.13, 0.13].map((x) => (
          <mesh key={x} position={[x, -0.02, 0]}><boxGeometry args={[0.14, 0.035, 0.02]} /><Glow color={C.violet} intensity={1.8} /></mesh>
        ))}
        <mesh position={[0, 0.07, 0.01]}><boxGeometry args={[0.5, 0.06, 0.02]} /><Toy color={C.violet} /></mesh>
      </Visor>
      {/* beacon */}
      <mesh position={[0, 1.15, 0]}><cylinderGeometry args={[0.1, 0.12, 0.06, 16]} /><Toy color={C.dark} /></mesh>
      <mesh position={[0, 1.22, 0]}><sphereGeometry args={[0.1, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial ref={beacon} color={alarm ? C.coral : C.violet} emissive={alarm ? C.coral : C.violet} toneMapped={false} />
      </mesh>
      {/* mast + forks facing -x (towards the agents) */}
      <Lag beat={beat} amount={0.25}>
        <Forks>
          {[-0.2, 0.2].map((z) => (
            <mesh key={z} position={[0, 0.25, z]}><boxGeometry args={[0.06, 0.8, 0.06]} /><Toy color={C.steel} /></mesh>
          ))}
          {[-0.18, 0.18].map((z) => (
            <mesh key={z} position={[-0.25, -0.12, z]}><boxGeometry args={[0.5, 0.04, 0.08]} /><Toy color={C.ice} /></mesh>
          ))}
        </Forks>
      </Lag>
    </SpringBody>
  );
}

/** Forks slowly lift and drop like it's showing off. */
function Forks({ children }: { children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => { if (ref.current) ref.current.position.y = 0.45 + Math.max(0, Math.sin(clock.elapsedTime * 0.9)) * 0.35; });
  return <group ref={ref} position={[-0.6, 0.45, 0]}>{children}</group>;
}
