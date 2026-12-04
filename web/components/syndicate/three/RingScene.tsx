"use client";

/**
 * The three metal rings: the intro's combination lock and the dashboard's gauge
 * are the same scene in two modes, so the rings that unlock the page are the
 * rings that then measure the loan.
 *
 *   outer  copper   fill: funded / principal
 *   middle gold     price: clearing rate / borrower's reserve
 *   inner  emerald  discipline: the largest member's share, against the 40% cap
 *
 * Each ring is described by two angles, s (its clockwise, leading end) and e
 * (its other end), both driven by springs. In "intro" the rings are whole but
 * for a notch and spin like tumblers; locking one springs its notch to twelve
 * o'clock. In "gauge" the same two ends spring to the values. Nothing is loaded
 * from the network: the metals are lit by an environment built from
 * Lightformers in the scene itself.
 */
import { Canvas, useFrame } from "@react-three/fiber";
import { Environment, Lightformer, Sparkles } from "@react-three/drei";
import { Bloom, EffectComposer } from "@react-three/postprocessing";
import { useCallback, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { CAMERA_Z, FOV, GAUGE_TILT, TAU, TOP } from "./geometry";

export type RingValues = { copper: number; gold: number; emerald: number; cap: number };
export type SceneMode = "intro" | "gauge";

const GAP = 0.46;
const RADII = [2.55, 2.05, 1.55] as const;
const TUBE = 0.13;
const SPIN = [0.95, -1.35, 1.8] as const;

type Metal = "copper" | "gold" | "emerald";
const METALS: Metal[] = ["copper", "gold", "emerald"];
const GLOW: Record<Metal, string> = { copper: "#ffb27e", gold: "#ffe7b8", emerald: "#7ff0c8" };

function makeMetal(m: Metal): THREE.MeshPhysicalMaterial {
  const base = {
    copper: { color: "#c9733e", roughness: 0.24, clearcoat: 0.55 },
    gold: { color: "#e3bd7b", roughness: 0.2, clearcoat: 0.6 },
    emerald: { color: "#1d9a72", roughness: 0.17, clearcoat: 1 },
  }[m];
  return new THREE.MeshPhysicalMaterial({
    color: base.color,
    metalness: m === "emerald" ? 0.86 : 1,
    roughness: base.roughness,
    clearcoat: base.clearcoat,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.65,
    iridescence: m === "emerald" ? 0.25 : 0,
  });
}

/** Critically-ish damped spring step. Returns [position, velocity]. */
function spring(x: number, v: number, target: number, k: number, c: number, dt: number): [number, number] {
  const a = -k * (x - target) - c * v;
  const nv = v + a * dt;
  return [x + nv * dt, nv];
}

type RingState = {
  s: number;
  e: number;
  vs: number;
  ve: number;
  phi: number;
  vphi: number;
  target: number | null;
  locked: boolean;
  flash: number;
  arcBuilt: number;
  track: number;
};

function Ring({
  index,
  mode,
  locked,
  value,
  entered,
  startAtValue,
  onLock,
}: {
  index: 0 | 1 | 2;
  mode: SceneMode;
  locked: boolean;
  value: number;
  entered: React.MutableRefObject<boolean>;
  startAtValue: boolean;
  onLock: (i: number) => void;
}) {
  const metal = METALS[index]!;
  const R = RADII[index];
  const arcRef = useRef<THREE.Mesh>(null);
  const beadA = useRef<THREE.Mesh>(null);
  const beadB = useRef<THREE.Mesh>(null);
  const shock = useRef<THREE.Mesh>(null);
  const trackRef = useRef<THREE.Mesh>(null);
  const mat = useMemo(() => makeMetal(metal), [metal]);
  const trackMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: "#2a1c16",
        metalness: 0.9,
        roughness: 0.52,
        envMapIntensity: 0.55,
        transparent: true,
        opacity: 0,
      }),
    [],
  );
  const beadMat = useMemo(
    () => new THREE.MeshBasicMaterial({ color: new THREE.Color(GLOW[metal]).multiplyScalar(2.6), toneMapped: false }),
    [metal],
  );
  const shockMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(GLOW[metal]).multiplyScalar(3),
        toneMapped: false,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    [metal],
  );
  const trackGeo = useMemo(() => new THREE.TorusGeometry(R, TUBE * 1.04, 28, 220), [R]);
  const shockGeo = useMemo(() => new THREE.TorusGeometry(R, 0.012, 8, 200), [R]);

  const st = useRef<RingState>(
    mode === "intro"
      ? { s: TOP + GAP / 2 - TAU, e: TOP - GAP / 2, vs: 0, ve: 0, phi: index * 1.7, vphi: 0, target: null, locked: false, flash: 0, arcBuilt: -1, track: 0 }
      : startAtValue
        ? // Handed over from the intro: already where the intro rings landed.
          { s: TOP - Math.max(0.004, Math.min(value, 0.9995)) * TAU, e: TOP, vs: 0, ve: 0, phi: 0, vphi: 0, target: null, locked: true, flash: 0, arcBuilt: -1, track: 1 }
        : { s: TOP - 0.001, e: TOP, vs: 0, ve: 0, phi: 0, vphi: 0, target: null, locked: true, flash: 0, arcBuilt: -1, track: 0 },
  );

  // Leaving the intro: fold the spin into the ends so the springs start where the eye is.
  const prevMode = useRef(mode);
  useEffect(() => {
    if (prevMode.current === "intro" && mode === "gauge") {
      const r = st.current;
      const base = r.target ?? r.phi;
      const wrapped = r.phi - Math.round(base / TAU) * TAU;
      r.s = TOP + GAP / 2 - TAU + wrapped;
      r.e = TOP - GAP / 2 + wrapped;
      r.phi = 0;
    }
    prevMode.current = mode;
  }, [mode]);

  useEffect(() => () => {
    mat.dispose();
    trackMat.dispose();
    beadMat.dispose();
    shockMat.dispose();
    trackGeo.dispose();
    shockGeo.dispose();
  }, [mat, trackMat, beadMat, shockMat, trackGeo, shockGeo]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 1 / 12);
    const r = st.current;
    const t = state.clock.elapsedTime;

    if (mode === "intro") {
      if (locked && r.target === null) {
        // Stop at the next whole turn in the direction of travel, so the notch arrives at twelve.
        const dir = Math.sign(SPIN[index]);
        const ahead = r.phi + dir * 0.9;
        r.target = dir > 0 ? Math.ceil(ahead / TAU) * TAU : Math.floor(ahead / TAU) * TAU;
        r.vphi = SPIN[index] * 1.6;
      }
      if (r.target === null) {
        // Tumbler motion: the speed pulses, as if each detent catches for an instant.
        const pulse = 0.55 + 0.45 * Math.abs(Math.sin(t * 2.6 + index * 1.3));
        r.phi += SPIN[index] * pulse * dt * (entered.current ? 1 : 0.4);
      } else {
        [r.phi, r.vphi] = spring(r.phi, r.vphi, r.target, 70, 8.5, dt);
        if (!r.locked && Math.abs(r.phi - r.target) < 0.03 && Math.abs(r.vphi) < 0.6) {
          r.locked = true;
          r.flash = 1;
          onLock(index);
        }
      }
      r.s = TOP + GAP / 2 - TAU + r.phi;
      r.e = TOP - GAP / 2 + r.phi;
      r.track = Math.max(0, r.track - dt * 3);
    } else {
      const v = Math.max(0.004, Math.min(value, 0.9995));
      [r.s, r.vs] = spring(r.s, r.vs, TOP - v * TAU, 34, 11, dt);
      [r.e, r.ve] = spring(r.e, r.ve, TOP, 34, 11, dt);
      r.track = Math.min(1, r.track + dt * 1.4);
    }
    r.flash = Math.max(0, r.flash - dt * 1.3);

    const arc = Math.max(0.0005, r.e - r.s);
    const mesh = arcRef.current;
    if (mesh) {
      if (Math.abs(arc - r.arcBuilt) > 0.0025) {
        const segs = Math.max(6, Math.ceil((arc / TAU) * 240));
        mesh.geometry.dispose();
        mesh.geometry = new THREE.TorusGeometry(R, TUBE, 36, segs, arc);
        r.arcBuilt = arc;
      }
      mesh.rotation.z = r.s;
      mat.emissive.set(GLOW[metal]);
      mat.emissiveIntensity = r.flash * 1.4;
    }
    const place = (m: THREE.Mesh | null, a: number) => {
      if (m) m.position.set(Math.cos(a) * R, Math.sin(a) * R, 0);
    };
    place(beadA.current, r.s);
    place(beadB.current, r.e);
    if (beadB.current) beadB.current.visible = mode === "intro" || arc < TAU - 0.05;
    const bead = 0.6 + r.flash * 0.9 + (mode === "intro" ? 0.15 * Math.sin(t * 6 + index) : 0);
    beadA.current?.scale.setScalar(bead);
    beadB.current?.scale.setScalar(mode === "intro" ? bead : 0.001);

    if (shock.current) {
      const p = 1 - r.flash;
      shock.current.scale.setScalar(1 + p * 0.32);
      shockMat.opacity = r.flash * 0.9;
      shock.current.visible = r.flash > 0.01;
    }
    if (trackRef.current) {
      trackMat.opacity = r.track * 0.95;
      trackRef.current.visible = r.track > 0.01;
    }
  });

  return (
    <group>
      <mesh ref={trackRef} geometry={trackGeo} material={trackMat} position={[0, 0, -0.06]} />
      <mesh ref={arcRef} material={mat}>
        <torusGeometry args={[R, TUBE, 36, 8, 0.01]} />
      </mesh>
      <mesh ref={beadA} material={beadMat}>
        <sphereGeometry args={[TUBE * 0.78, 24, 24]} />
      </mesh>
      <mesh ref={beadB} material={beadMat}>
        <sphereGeometry args={[TUBE * 0.78, 24, 24]} />
      </mesh>
      <mesh ref={shock} geometry={shockGeo} material={shockMat} />
    </group>
  );
}

/** The bezel: 120 engraved ticks and a hairline, like the rim of a dial. */
function Bezel({ mode }: { mode: SceneMode }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const group = useRef<THREE.Group>(null);
  const count = 120;
  const mat = useMemo(
    () => new THREE.MeshPhysicalMaterial({ color: "#d9b98a", metalness: 1, roughness: 0.35, envMapIntensity: 1.1 }),
    [],
  );
  useEffect(() => {
    const m = ref.current;
    if (!m) return;
    const o = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU;
      const major = i % 10 === 0;
      const len = major ? 0.2 : 0.09;
      const r = 3.02 + len / 2;
      o.position.set(Math.cos(a) * r, Math.sin(a) * r, 0);
      o.rotation.set(0, 0, a);
      o.scale.set(len, major ? 0.022 : 0.011, 0.02);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  }, []);
  useFrame((_, d) => {
    if (group.current && mode === "intro") group.current.rotation.z -= d * 0.05;
    else if (group.current) group.current.rotation.z += (0 - group.current.rotation.z) * Math.min(1, d * 2);
  });
  return (
    <group ref={group}>
      <instancedMesh ref={ref} args={[undefined, undefined, count]} material={mat}>
        <boxGeometry args={[1, 1, 1]} />
      </instancedMesh>
      <mesh material={mat}>
        <torusGeometry args={[3.33, 0.007, 8, 256]} />
      </mesh>
      <mesh material={mat}>
        <torusGeometry args={[1.18, 0.004, 8, 200]} />
      </mesh>
      <mesh material={mat}>
        <torusGeometry args={[1.08, 0.003, 8, 200]} />
      </mesh>
    </group>
  );
}

/**
 * The 40% line, drawn across all three rings at 40% of a turn. Its label is
 * drawn by the page, in the DOM, at capLabelPosition(): a DOM label stays crisp
 * and selectable, and needs no second React root inside the canvas.
 */
function CapMarker({ cap, show }: { cap: number; show: boolean }) {
  const a = TOP - cap * TAU;
  const mat = useMemo(
    () => new THREE.MeshBasicMaterial({ color: new THREE.Color("#8ef5cf").multiplyScalar(2.2), toneMapped: false, transparent: true, opacity: 0 }),
    [],
  );
  useFrame((_, d) => {
    mat.opacity += ((show ? 1 : 0) - mat.opacity) * Math.min(1, d * 3);
  });
  const r0 = 1.32;
  const r1 = 2.95;
  const mid = (r0 + r1) / 2;
  return (
    <group>
      <mesh material={mat} position={[Math.cos(a) * mid, Math.sin(a) * mid, 0.16]} rotation={[0, 0, a]}>
        <boxGeometry args={[r1 - r0, 0.022, 0.022]} />
      </mesh>
    </group>
  );
}

/** Light through the aligned notches: the moment the lock opens. */
function Beam({ on }: { on: boolean }) {
  const ref = useRef<THREE.Mesh>(null);
  const tex = useMemo(() => {
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas");
    c.width = 4;
    c.height = 256;
    const g = c.getContext("2d");
    if (!g) return null;
    const grd = g.createLinearGradient(0, 256, 0, 0);
    grd.addColorStop(0, "rgba(255,255,255,0)");
    grd.addColorStop(0.18, "rgba(255,255,255,1)");
    grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 4, 256);
    const t = new THREE.CanvasTexture(c);
    return t;
  }, []);
  const mat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: new THREE.Color("#ffe3c4").multiplyScalar(4),
        alphaMap: tex ?? undefined,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [tex],
  );
  const k = useRef(0);
  useFrame((_, d) => {
    k.current = on ? Math.min(1, k.current + d * 1.6) : Math.max(0, k.current - d * 2.5);
    const m = ref.current;
    if (!m) return;
    const e = 1 - Math.pow(1 - k.current, 3);
    m.scale.set(0.12 + e * 0.05, 0.01 + e * 9, 1);
    m.position.y = 1.3 + (0.01 + e * 9) / 2 - 0.3;
    mat.opacity = e * (on ? 1 : k.current);
    m.visible = k.current > 0.001;
  });
  return (
    <mesh ref={ref} material={mat} position={[0, 1.3, 0.2]}>
      <planeGeometry args={[1, 1]} />
    </mesh>
  );
}

function Rig({
  mode,
  locks,
  values,
  beam,
  startAtValue,
  onReady,
  onAllLocked,
}: {
  mode: SceneMode;
  locks: number;
  values: RingValues;
  beam: boolean;
  startAtValue: boolean;
  onReady?: () => void;
  onAllLocked?: () => void;
}) {
  const group = useRef<THREE.Group>(null);
  const lockedSet = useRef(new Set<number>());
  const onLock = useCallback(
    (i: number) => {
      lockedSet.current.add(i);
      if (lockedSet.current.size === 3) onAllLocked?.();
    },
    [onAllLocked],
  );
  const frames = useRef(0);
  const entered = useRef(false);
  const born = useRef<number | null>(null);
  const tilt = useRef({ x: mode === "intro" ? 1.05 : GAUGE_TILT, vx: 0, y: 0, z: mode === "intro" ? -6 : 0, vz: 0 });

  useFrame((state, delta) => {
    const dt = Math.min(delta, 1 / 12);
    const g = group.current;
    if (!g) return;
    // Ready once real frames have been drawn: the shaders have compiled and the rings are on screen.
    frames.current += 1;
    if (frames.current === 3) onReady?.();
    if (born.current === null) born.current = state.clock.elapsedTime;
    const age = state.clock.elapsedTime - born.current;
    entered.current = age > 0.5;
    const T = tilt.current;
    if (mode === "intro") {
      const tx = Math.max(0.12, 0.95 - locks * 0.28);
      [T.x, T.vx] = spring(T.x, T.vx, tx, 18, 7, dt);
      [T.z, T.vz] = spring(T.z, T.vz, 0, 10, 6, dt);
      T.y += (Math.sin(age * 0.6) * 0.18 * (1 - locks / 3) - T.y) * Math.min(1, dt * 2);
    } else {
      const px = state.pointer.x;
      const py = state.pointer.y;
      [T.x, T.vx] = spring(T.x, T.vx, GAUGE_TILT - py * 0.12, 20, 8, dt);
      T.y += (px * 0.2 - T.y) * Math.min(1, dt * 3);
      [T.z, T.vz] = spring(T.z, T.vz, 0, 14, 7, dt);
    }
    g.rotation.set(-T.x, T.y, 0);
    g.position.z = T.z;
  });

  const v = [values.copper, values.gold, values.emerald];
  return (
    <group ref={group}>
      <Bezel mode={mode} />
      {([0, 1, 2] as const).map((i) => (
        <Ring key={i} index={i} mode={mode} locked={locks > i} value={v[i] ?? 0} entered={entered} startAtValue={startAtValue} onLock={onLock} />
      ))}
      <CapMarker cap={values.cap} show={mode === "gauge"} />
      <Beam on={beam && mode === "intro"} />
    </group>
  );
}

export default function RingScene({
  mode,
  locks = 0,
  values,
  beam = false,
  sparkles = true,
  active = true,
  startAtValue = false,
  onReady,
  onAllLocked,
}: {
  mode: SceneMode;
  locks?: number;
  values: RingValues;
  beam?: boolean;
  sparkles?: boolean;
  /** When false the scene draws on demand only (it compiles, then idles): used while the intro holds the GPU. */
  active?: boolean;
  /** Start the gauge at its values instead of filling from empty. */
  startAtValue?: boolean;
  /** Called after the first frames have been drawn. */
  onReady?: () => void;
  /** Intro: called once all three notches have actually come to rest at twelve o'clock. */
  onAllLocked?: () => void;
}) {
  return (
    <Canvas
      frameloop={active ? "always" : "demand"}
      dpr={[1, 2]}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      camera={{ position: [0, 0, CAMERA_Z], fov: FOV }}
      style={{ background: "transparent" }}
    >
      <ambientLight intensity={0.15} />
      <pointLight position={[3, 4, 7]} intensity={40} color="#ffd2ad" />
      <pointLight position={[-5, -3, 4]} intensity={18} color="#6fe0bc" />
      <Rig mode={mode} locks={locks} values={values} beam={beam} startAtValue={startAtValue} {...(onReady ? { onReady } : {})} {...(onAllLocked ? { onAllLocked } : {})} />
      {sparkles ? <Sparkles count={70} scale={[8, 8, 3]} size={2.2} speed={0.25} opacity={0.55} color="#f3b48a" /> : null}
      <Environment resolution={256} frames={1}>
        <group rotation={[-Math.PI / 3, 0, 1]}>
          <Lightformer form="rect" intensity={4} color="#ffdcbc" position={[0, 5, -9]} scale={[10, 10, 1]} />
          <Lightformer form="circle" intensity={2.4} color="#ffb070" position={[-5, 1, -1]} rotation-y={Math.PI / 2} scale={[2, 2, 1]} />
          <Lightformer form="rect" intensity={1.6} color="#a6f3d6" position={[5, -1, -1]} rotation-y={-Math.PI / 2} scale={[10, 2, 1]} />
          <Lightformer form="ring" intensity={2.6} color="#ffffff" position={[0, 0, 8]} scale={4} />
          <Lightformer form="rect" intensity={1.2} color="#fff1dd" position={[0, -6, 2]} rotation-x={Math.PI / 2} scale={[12, 3, 1]} />
        </group>
      </Environment>
      <EffectComposer multisampling={4}>
        <Bloom mipmapBlur intensity={0.85} luminanceThreshold={0.92} luminanceSmoothing={0.2} radius={0.72} />
      </EffectComposer>
    </Canvas>
  );
}
