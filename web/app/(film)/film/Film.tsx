"use client";

/**
 * The demo film, 4:00 at 1920x1080, driven entirely by a clock.
 *
 * window.__seek(t) draws the frame at t seconds, so a renderer can capture it frame by frame.
 * Without ?render the page plays itself in real time (preview). Every figure on screen comes
 * from Hedera testnet (DEPLOYMENTS.md) or the Credit Gym (gym/results), as the captions say.
 * Timings follow docs/demo/VOICEOVER.md.
 */
import { useEffect, useRef } from "react";

const DURATION = 240;

type Attrs = Record<string, string>;
const win = (a: number, b: number): Attrs => ({ "data-win": `${a} ${b}` });
const at = (t: number, out?: number): Attrs => (out ? { "data-at": `${t}`, "data-out": `${out}` } : { "data-at": `${t}` });
const count = (from: number, to: number, t: number, dur: number, dec = 0, pre = "", suf = ""): Attrs => ({
  "data-count": JSON.stringify([from, to, t, dur, dec, pre, suf]),
});
const bar = (from: number, to: number, t: number, dur: number): Attrs => ({ "data-bar": `${from} ${to} ${t} ${dur}` });
const kb = (a: number, b: number, s0: number, s1: number, x0: number, x1: number, y0: number, y1: number): Attrs => ({
  "data-kb": `${a} ${b} ${s0} ${s1} ${x0} ${x1} ${y0} ${y1}`,
});
const hl = (a: number, b: number): Attrs => ({ "data-hl": `${a} ${b}` });

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const ease = (x: number) => {
  const c = clamp(x);
  return 1 - Math.pow(1 - c, 3);
};
const smooth = (x: number) => {
  const c = clamp(x);
  return c * c * (3 - 2 * c);
};
const fmt = (v: number, dec: number) =>
  (v < 0 ? "−" : "") + Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec });

const CHAPTERS: [string, number][] = [
  ["Intro", 0],
  ["Why", 28.6],
  ["What's new", 62.6],
  ["Built on Hedera", 106.6],
  ["Live on testnet", 137.6],
  ["Results", 196.6],
  ["Rialto Syndicate", 224.6],
];

/** How much of the 3D ring scene shows through: full on title cards, dim behind content. */
const RING_KEYS: [number, number][] = [
  [0, 1], [5.6, 1], [6.8, 0.22], [22.0, 0.22], [23.2, 0.9], [28.0, 0.9], [29.2, 0.16],
  [224.0, 0.16], [225.4, 0.55], [240, 0.55],
];
function ringVis(t: number) {
  for (let i = 1; i < RING_KEYS.length; i++) {
    const [t1, v1] = RING_KEYS[i]!;
    const [t0, v0] = RING_KEYS[i - 1]!;
    if (t <= t1) return v0 + (v1 - v0) * smooth((t - t0) / (t1 - t0 || 1));
  }
  return 1;
}

function update(root: HTMLElement, t: number) {
  root.querySelectorAll<HTMLElement>("[data-win]").forEach((el) => {
    const [a, b] = el.dataset.win!.split(" ").map(Number) as [number, number];
    const o = smooth((t - (a - 0.35)) / 0.7) * (1 - smooth((t - (b - 0.35)) / 0.7));
    el.style.opacity = o.toFixed(3);
    el.style.visibility = o > 0.002 ? "visible" : "hidden";
  });
  root.querySelectorAll<HTMLElement>("[data-at]").forEach((el) => {
    const a = Number(el.dataset.at);
    let p = ease((t - a) / 0.9);
    if (el.dataset.out) p *= 1 - ease((t - Number(el.dataset.out)) / 0.6);
    el.style.opacity = p.toFixed(3);
    el.style.transform = `translateY(${(26 * (1 - p)).toFixed(2)}px)`;
    el.style.filter = p < 0.999 ? `blur(${((1 - p) * 8).toFixed(2)}px)` : "none";
  });
  root.querySelectorAll<HTMLElement>("[data-count]").forEach((el) => {
    const [from, to, a, dur, dec, pre, suf] = JSON.parse(el.dataset.count!) as [number, number, number, number, number, string, string];
    const v = from + (to - from) * ease((t - a) / dur);
    el.textContent = pre + fmt(v, dec) + suf;
  });
  root.querySelectorAll<HTMLElement>("[data-bar]").forEach((el) => {
    const [from, to, a, dur] = el.dataset.bar!.split(" ").map(Number) as [number, number, number, number];
    el.style.width = `${from + (to - from) * ease((t - a) / dur)}%`;
  });
  root.querySelectorAll<HTMLElement>("[data-kb]").forEach((el) => {
    const [a, b, s0, s1, x0, x1, y0, y1] = el.dataset.kb!.split(" ").map(Number) as number[];
    const p = smooth((t - a!) / (b! - a!));
    const s = s0! + (s1! - s0!) * p, x = x0! + (x1! - x0!) * p, y = y0! + (y1! - y0!) * p;
    el.style.transform = `translate(${x}%, ${y}%) scale(${s})`;
  });
  root.querySelectorAll<HTMLElement>("[data-hl]").forEach((el) => {
    const [a, b] = el.dataset.hl!.split(" ").map(Number) as [number, number];
    const h = smooth((t - a) / 0.6) * (1 - smooth((t - b) / 0.6));
    el.style.setProperty("--h", h.toFixed(3));
  });
  const ci = CHAPTERS.reduce((k, c, i) => (t >= c[1] ? i : k), 0);
  root.querySelectorAll<HTMLElement>("[data-ch]").forEach((el) => {
    const i = Number(el.dataset.ch);
    el.style.setProperty("--on", i === ci ? "1" : i < ci ? "0.55" : "0.25");
  });
  const prog = root.querySelector<HTMLElement>("[data-prog]");
  if (prog) prog.style.width = `${(100 * t) / DURATION}%`;
  const scrim = root.querySelector<HTMLElement>("[data-scrim]");
  if (scrim) scrim.style.opacity = (0.86 * (1 - ringVis(t))).toFixed(3);
  const hud = root.querySelector<HTMLElement>("[data-hud]");
  if (hud) hud.style.opacity = (smooth((t - 6.5) / 1) * (1 - smooth((t - 224.4) / 0.8))).toFixed(3);
  const black = root.querySelector<HTMLElement>("[data-black]");
  if (black) black.style.opacity = (smooth(1 - t / 1.2) + smooth((t - 238.4) / 1.6)).toFixed(3);
}

async function makeScene(canvas: HTMLCanvasElement) {
  const THREE = await import("three");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(1920, 1080, false);
  renderer.setClearColor(0x0b0807, 1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x0b0807, 0.035);
  const camera = new THREE.PerspectiveCamera(38, 1920 / 1080, 0.1, 100);

  scene.add(new THREE.HemisphereLight(0xffe2c4, 0x140b07, 0.55));
  const key = new THREE.DirectionalLight(0xffc89a, 2.4);
  key.position.set(4, 5, 6);
  scene.add(key);
  const rim = new THREE.PointLight(0x41c398, 30, 30);
  rim.position.set(-5, -2, 3);
  scene.add(rim);
  const warm = new THREE.PointLight(0xf3a774, 40, 30);
  warm.position.set(3, 1, 4);
  scene.add(warm);

  const group = new THREE.Group();
  scene.add(group);
  const ringSpec: [number, number, number, number][] = [
    [2.6, 0.07, 0xd4864f, 0.25],
    [2.15, 0.05, 0xe7c992, 0.2],
    [1.7, 0.06, 0x41c398, 0.3],
    [3.1, 0.018, 0xf3a774, 0.6],
  ];
  const rings = ringSpec.map(([r, tube, color, rough]) => {
    const m = new THREE.Mesh(
      new THREE.TorusGeometry(r, tube, 48, 220),
      new THREE.MeshStandardMaterial({ color, metalness: 0.85, roughness: rough, emissive: color, emissiveIntensity: 0.18 }),
    );
    group.add(m);
    return m;
  });
  // tick marks on the outer dial, like the Desk gauge
  const ticks = new THREE.Group();
  const tickMat = new THREE.MeshStandardMaterial({ color: 0xe7c992, metalness: 0.7, roughness: 0.35, emissive: 0x8a6a38, emissiveIntensity: 0.4 });
  for (let i = 0; i < 96; i++) {
    const long = i % 8 === 0;
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.012, long ? 0.22 : 0.1, 0.012), tickMat);
    const a = (i / 96) * Math.PI * 2;
    m.position.set(Math.cos(a) * 3.35, Math.sin(a) * 3.35, 0);
    m.rotation.z = a + Math.PI / 2;
    ticks.add(m);
  }
  group.add(ticks);
  // a sealed "coin" at the centre: the bond token
  const coin = new THREE.Mesh(
    new THREE.CylinderGeometry(0.8, 0.8, 0.12, 96),
    new THREE.MeshStandardMaterial({ color: 0xd4864f, metalness: 0.95, roughness: 0.22, emissive: 0x7a3f1f, emissiveIntensity: 0.25 }),
  );
  coin.rotation.x = Math.PI / 2;
  group.add(coin);

  // dust: seeded, so every frame is the same on every run
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const N = 900;
  const base = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    base[i * 3] = (rnd() - 0.5) * 22;
    base[i * 3 + 1] = (rnd() - 0.5) * 12;
    base[i * 3 + 2] = (rnd() - 0.5) * 14 - 2;
  }
  const pos = new Float32Array(base);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const dust = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xf3c9a0, size: 0.03, transparent: true, opacity: 0.7, depthWrite: false }));
  scene.add(dust);

  return (t: number) => {
    const intro = ease(t / 5);
    const outro = smooth((t - 224.6) / 3);
    const orbit = t * 0.06;
    const dist = 11.5 - 2.2 * intro + 0.6 * Math.sin(t * 0.05) - 1.2 * outro;
    camera.position.set(Math.sin(orbit) * 1.6, 0.6 + Math.sin(t * 0.07) * 0.5, dist);
    camera.lookAt(0, 0, 0);
    group.rotation.x = 0.45 + Math.sin(t * 0.09) * 0.12;
    group.rotation.y = -0.35 + Math.sin(t * 0.05) * 0.25;
    rings[0]!.rotation.z = t * 0.12;
    rings[1]!.rotation.z = -t * 0.18;
    rings[1]!.rotation.x = Math.sin(t * 0.2) * 0.25;
    rings[2]!.rotation.z = t * 0.25;
    rings[2]!.rotation.y = Math.sin(t * 0.16) * 0.3;
    rings[3]!.rotation.z = -t * 0.04;
    ticks.rotation.z = -t * 0.03;
    coin.rotation.z = t * 0.5;
    const s = 0.6 + 0.4 * intro;
    group.scale.setScalar(s);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = base[i * 3]! + Math.sin(t * 0.1 + i) * 0.25;
      pos[i * 3 + 1] = base[i * 3 + 1]! + ((t * 0.08 + i * 0.37) % 12) - 6 - base[i * 3 + 1]! * 0;
    }
    geo.attributes.position!.needsUpdate = true;
    renderer.render(scene, camera);
  };
}

export default function Film() {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let draw: ((t: number) => void) | null = null;
    let raf = 0;
    const el = root.current!;
    const fit = () => {
      const k = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
      el.style.transform = `scale(${k})`;
    };
    fit();
    window.addEventListener("resize", fit);
    const w = window as unknown as { __seek?: (t: number) => Promise<void>; __ready?: boolean; __duration?: number };
    (async () => {
      draw = await makeScene(canvas.current!);
      await document.fonts.ready;
      await Promise.all(
        Array.from(el.querySelectorAll("img")).map((img) => (img.complete ? Promise.resolve() : new Promise((r) => { img.onload = r; img.onerror = r; }))),
      );
      w.__duration = DURATION;
      w.__seek = async (t: number) => {
        update(el, t);
        draw!(t);
        await new Promise((r) => requestAnimationFrame(() => r(null)));
      };
      w.__ready = true;
      const params = new URLSearchParams(location.search);
      if (!params.has("render")) {
        const start = performance.now() - Number(params.get("t") || 0) * 1000;
        const loop = () => {
          const t = ((performance.now() - start) / 1000) % DURATION;
          update(el, t);
          draw!(t);
          raf = requestAnimationFrame(loop);
        };
        loop();
      } else {
        update(el, 0);
        draw(0);
      }
    })();
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", fit);
    };
  }, []);

  return (
    <div ref={root} className="film">
      <style>{CSS}</style>
      <canvas ref={canvas} className="gl" width={1920} height={1080} />
      <div className="glow" />
      <div className="scrim" data-scrim="" />

      {/* HUD: chapters and progress */}
      <div className="hud" data-hud="">
        <div className="brand">
          <span className="logo">R</span> Rialto <em>Syndicate</em>
        </div>
        <div className="chapters">
          {CHAPTERS.map(([n], i) => (
            <span key={n} data-ch={i}>
              <b>{String(i + 1).padStart(2, "0")}</b> {n}
            </span>
          ))}
        </div>
        <div className="prog"><i data-prog="" /></div>
      </div>

      {/* 1 INTRO */}
      <section className="sc center" {...win(0, 6.2)}>
        <div className="kicker" {...at(0.8)}>ETHGlobal Agentic Markets · Hedera Continuity</div>
        <h1 className="mega" {...at(1.6)}>Rialto <em>Syndicate</em></h1>
        <p className="lede big" {...at(3)}>Sealed, scored, syndicated lending by AI underwriter agents, on Hedera.</p>
      </section>

      <section className="sc center" {...win(6.2, 13.2)}>
        <div className="kicker" {...at(6.4)}>The starting problem</div>
        <h2 className="h1" {...at(6.6)}>A tokenized bond has <em>no price feed.</em></h2>
        <div className="row gap" {...at(9.2)}>
          <div className="chip bad">No oracle</div>
          <span className="arrow">→</span>
          <div className="chip bad">No collateral value</div>
          <span className="arrow">→</span>
          <div className="chip bad">No lending market</div>
        </div>
      </section>

      <section className="sc center" {...win(13.2, 22.6)}>
        <div className="kicker" {...at(13.4)}>Rialto · by Madhav Gupta · Hedera Tokenization winner, ETHOnline 2026</div>
        <h2 className="h1" {...at(13.8)}>Rialto <em>fixed that.</em></h2>
        <div className="flow">
          <div className="step" {...at(16)}><span className="n">1</span><b>Prospectus</b><small>the bond's own document, hash on chain</small></div>
          <span className="arrow" {...at(16.8)}>→</span>
          <div className="step" {...at(17.4)}><span className="n">2</span><b>AI underwriter reads it</b><small>forms a view of the risk</small></div>
          <span className="arrow" {...at(18.2)}>→</span>
          <div className="step" {...at(18.8)}><span className="n">3</span><b>Bids a fixed repayment</b><small>no price feed needed</small></div>
          <span className="arrow" {...at(19.6)}>→</span>
          <div className="step hed" {...at(20.2)}><span className="n">4</span><b>Hedera settles</b><small>HCS reasoning · HIP-1215 schedule</small></div>
        </div>
      </section>

      <section className="sc center" {...win(22.6, 28.6)}>
        <div className="kicker" {...at(23)}>This is its continuation</div>
        <h1 className="mega" {...at(23.4)}>Rialto <em>Syndicate</em></h1>
        <div className="row gap" {...at(25)}>
          <div className="chip">Before: Rialto v1, kept and working</div>
          <span className="arrow">→</span>
          <div className="chip good">New: built for many competing agents</div>
        </div>
      </section>

      {/* 2 WHY */}
      <section className="sc" {...win(28.6, 52.2)}>
        <div className="kicker" {...at(29)}>The problem · why Rialto v1 breaks at scale</div>
        <h2 className="h2" {...at(29.4)}>With <em>many</em> agents, the open auction breaks</h2>
        <div className="grid3">
          {[
            ["Copycats win", "Opinion and amount are public before the bid, so a bot can copy and undercut.", 33.6],
            ["The last bidder wins", "Open bidding rewards waiting, not reading.", 37.2],
            ["Optimists set the price", "The lowest rate takes the whole loan: the winner's curse.", 39.4],
            ["Nobody is scored", "Being right and being lucky look the same.", 41.8],
            ["One lender per loan", "All of the risk sits on a single agent.", 44.2],
            ["Locked in", "A position can't be sold before maturity.", 46.6],
          ].map(([h, p, t], i) => (
            <div className="card fail" key={i} {...at(t as number)}>
              <span className="badge">{i + 1}</span>
              <h3>{h}</h3>
              <p>{p}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="sc center" {...win(52.2, 62.6)}>
        <div className="kicker" {...at(52.4)}>Credit Gym · Rialto v1 · mean of 3 seeds</div>
        <div className="stat rose" {...at(52.6)}><span {...count(0, 98.6, 53, 3, 1, "", "%")}>0%</span></div>
        <p className="lede big" {...at(54.6)}>of all the money lent went to a <b>copycat that read nothing.</b></p>
      </section>

      {/* 3 WHAT'S NEW */}
      <section className="sc" {...win(62.6, 75.5)}>
        <div className="kicker" {...at(62.8)}>What's new · 1 of 5 · sealed bids</div>
        <h2 className="h2" {...at(63.2)}>Commit first. <em>Reveal later.</em></h2>
        <p className="lede" {...at(66)}>Each bid is a hash with a 1% deposit. Nothing to copy until bidding closes.</p>
        <div className="bids">
          {[
            ["careful", "var(--emerald)", "2.00%", "34.99%", "$3,000"],
            ["skimmer", "var(--gold)", "1.00%", "18.83%", "$4,000"],
            ["naive", "var(--copper)", "2.00%", "34.99%", "$3,000"],
          ].map(([n, c, pd, r, amt], i) => (
            <div className="bidrow" key={n} {...at(67 + i * 0.5)}>
              <span className="dot" style={{ background: c }} />
              <b className="who">{n}</b>
              <span className="sealed" {...at(67.4 + i * 0.5, 71.2 + i * 0.4)}>🔒 commit = hash(rate, PD, amount, opinion, salt) · 1% deposit</span>
              <span className="open" {...at(71.6 + i * 0.4)}>
                ✓ revealed · PD <b>{pd}</b> · bid <b>{r}</b> · {amt}
              </span>
            </div>
          ))}
        </div>
        <div className="foot" {...at(68)}>Values: Credit Gym replay, loan #2.</div>
      </section>

      <section className="sc" {...win(75.5, 83.5)}>
        <div className="kicker" {...at(75.7)}>What's new · 2 of 5 · syndicated</div>
        <h2 className="h2" {...at(76)}>One uniform rate. <em>No lender above 40%.</em></h2>
        <div className="stack" {...at(77.5)}>
          <div className="seg" style={{ background: "linear-gradient(90deg,#155c47,#41c398)" }}><span {...bar(0, 100, 77.8, 1.2)} className="fill" />careful · 30%</div>
          <div className="seg w40" style={{ background: "linear-gradient(90deg,#8a6a38,#e7c992)" }}>skimmer · 40%</div>
          <div className="seg" style={{ background: "linear-gradient(90deg,#7a3f1f,#d4864f)" }}>naive · 30%</div>
          <div className="cap">40% cap</div>
        </div>
        <div className="row gap" {...at(79.5)}>
          <div className="chip">Clearing rate for everyone: <b>34.99%</b></div>
          <div className="chip good">At least 3 lenders share every loan</div>
        </div>
      </section>

      <section className="sc" {...win(83.5, 90.5)}>
        <div className="kicker" {...at(83.7)}>What's new · 3 of 5 · opinions bound at commit</div>
        <h2 className="h2" {...at(84)}>The opinion is <em>locked inside the bid.</em></h2>
        <div className="flow">
          <div className="step" {...at(85)}><span className="n">a</span><b>Opinion</b><small>"Read all pages. senior secured, accounts not stated as audited. PD 4%."</small></div>
          <span className="arrow" {...at(85.6)}>→</span>
          <div className="step" {...at(86)}><span className="n">b</span><b>opinionHash in the commit</b><small>can't be copied or changed</small></div>
          <span className="arrow" {...at(86.6)}>→</span>
          <div className="step hed" {...at(87)}><span className="n">c</span><b>Plain text on HCS at reveal</b><small>topic 0.0.11739900 · hash matches ✓</small></div>
        </div>
        <div className="foot" {...at(87.5)}>Quoted opinion: the careful agent on testnet, HCS 0.0.11739900 #24.</div>
      </section>

      <section className="sc" {...win(90.5, 97.5)}>
        <div className="kicker" {...at(90.7)}>What's new · 4 of 5 · Scorebook</div>
        <h2 className="h2" {...at(91)}>Every forecast is <em>graded.</em></h2>
        <div className="bars">
          {[
            ["careful", 6903, "var(--emerald)"],
            ["naive", 5410, "var(--copper)"],
            ["copycat", 1599, "var(--rose)"],
            ["skimmer", -100, "var(--gold)"],
          ].map(([n, v, c], i) => (
            <div className="brow" key={n as string} {...at(91.8 + i * 0.35)}>
              <b>{n}</b>
              <div className="track"><i style={{ background: c as string }} {...bar(0, Math.max(1, ((v as number) / 6903) * 100), 92.2 + i * 0.35, 1.6)} /></div>
              <span className="mono" {...count(0, v as number, 92.2 + i * 0.35, 1.6, 0, (v as number) > 0 ? "+" : "")}>0</span>
            </div>
          ))}
        </div>
        <div className="row gap" {...at(93.5)}>
          <div className="chip">Brier score B = (PD − outcome)²</div>
          <div className="chip">vs the other lenders on the same loan</div>
          <div className="chip good">recorded inside repay or the scheduled claim</div>
        </div>
        <div className="foot" {...at(92)}>Relative Brier skill, Credit Gym seed 1.</div>
      </section>

      <section className="sc" {...win(97.5, 106.6)}>
        <div className="kicker" {...at(97.7)}>What's new · 5 of 5 · skill-weighted vault</div>
        <h2 className="h2" {...at(98)}>Capital <em>follows skill.</em></h2>
        <div className="bars">
          {[
            ["careful", 44.4, "var(--emerald)"],
            ["naive", 36.0, "var(--copper)"],
            ["copycat", 14.6, "var(--rose)"],
            ["skimmer", 5.1, "var(--gold)"],
          ].map(([n, v, c], i) => (
            <div className="brow" key={n as string} {...at(98.8 + i * 0.3)}>
              <b>{n}</b>
              <div className="track"><i style={{ background: c as string }} {...bar(25 * 2, (v as number) * 2, 100.5, 3)} /></div>
              <span className="mono" {...count(25, v as number, 100.5, 3, 1, "", "%")}>25%</span>
            </div>
          ))}
        </div>
        <div className="row gap" {...at(101)}>
          <div className="chip">Epoch 1: 25% each → epoch 8</div>
          <div className="chip good">Agent's own stake takes the first loss (allocation ≤ 10× stake)</div>
        </div>
        <div className="foot" {...at(99)}>Vault share per agent, Credit Gym seed 1.</div>
      </section>

      {/* 4 HEDERA */}
      <section className="sc" {...win(106.6, 137.6)}>
        <div className="kicker" {...at(106.8)}>Built on Hedera · every service live on testnet</div>
        <h2 className="h2" {...at(107.1)}>Every part runs on <em>Hedera.</em></h2>
        <div className="tiles">
          {[
            ["HCS", "Consensus Service", "Opinions and the audit trail", "topic 0.0.11739900", 108.8, 113],
            ["HIP-1215", "Scheduled contract calls", "Settles loans and rebalances the vault, with nobody watching", "schedule 0.0.11762741", 113, 118],
            ["HTS", "Token Service", "Every loan position is an NFT note", "token 0.0.11763020", 118, 122.4],
            ["Schedule", "ScheduleCreate + ScheduleSign", "Note-for-cash trade, both legs atomic", "schedule 0.0.11763248", 122.4, 127.4],
            ["x402", "Agent payments · Blocky402", "Agents sell research memos to each other", "0.01 HBAR · settled on testnet", 127.4, 132],
            ["Agent Kit", "Hedera Agent Kit plugin", "Any Agent Kit agent can underwrite", "rialto-underwriter · 5 tools", 132, 137.6],
          ].map(([a, b, c, d, t0, t1], i) => (
            <div className="tile" key={a as string} {...at(107.6 + i * 0.2)} {...hl(t0 as number, t1 as number)}>
              <div className="tname">{a}</div>
              <div className="tsub">{b}</div>
              <p>{c}</p>
              <code>{d}</code>
            </div>
          ))}
        </div>
      </section>

      {/* 5 LIVE DEMO */}
      <section className="sc" {...win(137.6, 196.6)}>
        <div className="kicker" {...at(137.8)}>Live on Hedera testnet · every number read from the chain</div>
        <div className="browser" {...at(138)}>
          <div className="bar"><i /><i /><i /><span>localhost:3100/syndicate/live · Hedera testnet (chain 296)</span><b className="live">● LIVE</b></div>
          <div className="view">
            <div className="shot" {...win(137.6, 145.6)}><img src="/film/live-top.jpg" alt="" {...kb(137.6, 146, 1.0, 1.12, 0, 4, 0, 3)} /></div>
            <div className="shot" {...win(145.6, 157.6)}><img src="/film/live-fast-vault.jpg" alt="" className="fitw" {...kb(145.6, 158, 1.05, 1.22, 0, 6, 8, 12)} /></div>
            <div className="shot" {...win(157.6, 165.6)}><img src="/film/live-loans.jpg" alt="" {...kb(157.6, 166, 1.1, 1.22, 2, 0, -2, -6)} /></div>
            <div className="shot" {...win(165.6, 181.6)}><img src="/film/live-notes.jpg" alt="" className="fitw" {...kb(165.6, 182, 1.0, 1.1, 0, 0, 0, -3)} /></div>
            <div className="shot" {...win(181.6, 196.6)}><img src="/film/live-score.jpg" alt="" className="dim" {...kb(181.6, 197, 1.05, 1.15, 0, 0, 0, -4)} /></div>
          </div>
        </div>
        {/* callouts */}
        <div className="call c1" {...at(139.6, 145.0)}>Read straight from the contracts and the mirror node</div>
        <div className="call c2" {...at(142, 145.0)}>Agent opinions on HCS, checkable on HashScan</div>
        <div className="call c1" {...at(147.6, 157.0)}>Vault epoch 19: each rebalance after the first was <b>run by the network</b></div>
        <div className="call c2" {...at(151.6, 157.0)}>…and each one books the next (HIP-1215)</div>
        <div className="call c1" {...at(159.2, 165.0)}>Real loans, funded by <b>careful · skimmer · naive</b></div>
        <div className="call c2" {...at(161.6, 165.0)}>Repaid or defaulted, settled on chain</div>
        <div className="call c1" {...at(167.6, 181.0)}>Note #5 <b>sold careful → naive</b>, both legs in one scheduled transfer</div>
        <div className="call c2" {...at(173.2, 181.0)}>At repay the <b>buyer</b> got 6.83 dUSD; the seller got nothing</div>
        <div className="panel" {...at(182.6, 196.0)}>
          <div className="kicker">Request #10 · the borrower walked away</div>
          <div className="steps">
            <div {...at(184)}><span className="n">1</span>The claim was booked at award (HIP-1215)</div>
            <div {...at(186.4)}><span className="n">2</span>The network ran it: <code>scheduled: true</code></div>
            <div {...at(188.6)}><span className="n">3</span>Collateral went to the lenders</div>
            <div {...at(190.8)}><span className="n">4</span>Every lender's forecast was scored</div>
          </div>
          <code className="tx" {...at(192)}>tx 0.0.7314364-1796562887-276483436</code>
        </div>
      </section>

      {/* 6 RESULTS */}
      <section className="sc" {...win(196.6, 224.6)}>
        <div className="kicker" {...at(196.8)}>Credit Gym · same 30 loans · defaults fixed by a committed seed · 3 seeds</div>
        <h2 className="h2" {...at(197.2)}>Same thirty loans. <em>Two markets.</em></h2>
        <div className="cmp">
          <div className="cmph" {...at(199)}><span /><b>Rialto v1</b><b className="g">Rialto Syndicate</b></div>
          {[
            ["Lender P&L (USDC)", -38616, -391, 0, 201.6],
            ["Copycat's share of principal", 98.6, 33.6, 1, 206.8],
            ["Loans funded, of 30", 26.7, 30, 1, 211],
          ].map(([n, a, b, d, t]) => (
            <div className="cmpr" key={n as string} {...at(t as number)}>
              <span>{n}</span>
              <b className="r" {...count(0, a as number, (t as number) + 0.3, 1.8, d as number, "", (n as string).includes("share") ? "%" : "")}>0</b>
              <b className="g" {...count(0, b as number, (t as number) + 0.9, 1.8, d as number, "", (n as string).includes("share") ? "%" : "")}>0</b>
            </div>
          ))}
          <div className="cmpr pred" {...at(215.6)}>
            <span>Predictions written <b>before</b> the run</span>
            <b className="g wide">7 of 8 held</b>
          </div>
        </div>
        <div className="foot" {...at(216.4)}>The miss: v1 funded only 24–28 loans, since award reverts with no fallback bidder. Weakness: 3 colluders at the reserve set the rate. See gym/results.</div>
      </section>

      {/* 7 CLOSE */}
      <section className="sc center" {...win(224.6, 231.8)}>
        <h2 className="h1 tight" {...at(225.4)}>Sealed bids.</h2>
        <h2 className="h1 tight" {...at(226.8)}>Scored forecasts.</h2>
        <h2 className="h1 tight" {...at(228.3)}><em>Settlement by the network itself.</em></h2>
      </section>
      <section className="sc center" {...win(231.8, 241)}>
        <h1 className="mega" {...at(232)}>Rialto <em>Syndicate</em></h1>
        <p className="lede big" {...at(233)}>Lending that rewards being right. Built on Hedera.</p>
        <div className="row gap" {...at(234.4)}>
          <div className="chip">github.com/Pritheesh10/rialto-syndicate</div>
          <div className="chip">Continues Rialto by Madhav Gupta (MIT)</div>
        </div>
      </section>

      <div className="black" data-black="" />
    </div>
  );
}

const CSS = `
nextjs-portal{display:none!important}
.sc.center .h1,.sc.center .mega,.sc.center .lede{text-shadow:0 4px 30px rgba(0,0,0,.9),0 0 80px rgba(0,0,0,.7)}
.film{position:fixed;left:0;top:0;width:1920px;height:1080px;transform-origin:0 0;overflow:hidden;background:#0b0807;color:#f4ebe1;
  font-family:var(--font-sans),Manrope,system-ui,sans-serif;
  --ink:#f4ebe1;--muted:rgba(244,235,225,.72);--faint:rgba(244,235,225,.5);--copper:#d4864f;--copper-hi:#f3a774;--gold:#e7c992;--emerald:#41c398;--emerald-hi:#8ce8c6;--rose:#ef7b70;
  --serif:var(--font-serif),"Instrument Serif",Georgia,serif;--mono:var(--font-mono),"JetBrains Mono",monospace}
.film *{box-sizing:border-box}
.gl{position:absolute;inset:0;width:1920px;height:1080px}
.glow{position:absolute;inset:0;pointer-events:none;background:radial-gradient(60% 50% at 20% 0%,rgba(212,134,79,.16),transparent 70%),radial-gradient(50% 45% at 90% 100%,rgba(65,195,152,.10),transparent 70%)}
.scrim{position:absolute;inset:0;background:radial-gradient(120% 90% at 50% 45%,rgba(14,10,8,.92),#0b0807)}
.black{position:absolute;inset:0;background:#000;pointer-events:none}
.hud{position:absolute;left:0;right:0;top:0;height:96px;display:flex;align-items:center;gap:40px;padding:0 72px;z-index:5}
.brand{font-family:var(--serif);font-size:30px;display:flex;align-items:center;gap:12px;white-space:nowrap}
.brand em{color:var(--gold)}
.logo{display:inline-grid;place-items:center;width:40px;height:40px;border-radius:12px;background:linear-gradient(145deg,#f3a774,#7a3f1f);font-family:var(--serif);font-size:24px;color:#fff;box-shadow:0 6px 20px rgba(212,134,79,.4)}
.chapters{display:flex;gap:26px;margin-left:auto;font-size:15px;letter-spacing:.04em}
.chapters span{opacity:var(--on);transition:none}
.chapters b{font-family:var(--mono);color:var(--copper-hi);font-weight:500;margin-right:4px}
.prog{position:absolute;left:72px;right:72px;bottom:6px;height:2px;background:rgba(255,214,180,.1);border-radius:2px;overflow:hidden}
.prog i{display:block;height:100%;background:linear-gradient(90deg,var(--copper),var(--gold),var(--emerald))}
.sc{position:absolute;inset:0;padding:150px 120px 90px;display:flex;flex-direction:column;gap:30px;visibility:hidden}
.sc.center{align-items:center;justify-content:center;text-align:center;padding-top:110px}
.kicker{font-size:17px;letter-spacing:.22em;text-transform:uppercase;color:var(--copper-hi);font-weight:600}
.mega{font-family:var(--serif);font-weight:400;font-size:190px;line-height:.95;margin:0;letter-spacing:-.02em;text-shadow:0 10px 60px rgba(0,0,0,.6)}
.mega em,.h1 em,.h2 em{color:var(--copper-hi);font-style:italic}
.h1{font-family:var(--serif);font-weight:400;font-size:112px;line-height:1.02;margin:0;letter-spacing:-.015em}
.h1.tight{font-size:120px}
.h2{font-family:var(--serif);font-weight:400;font-size:84px;line-height:1.02;margin:0;letter-spacing:-.01em}
.lede{font-size:30px;line-height:1.45;color:var(--muted);margin:0;max-width:1300px}
.lede.big{font-size:40px;color:rgba(244,235,225,.88)}
.lede b{color:var(--ink)}
.row{display:flex;align-items:center;justify-content:center;flex-wrap:wrap}
.sc:not(.center) .row{justify-content:flex-start}
.gap{gap:20px}
.arrow{font-size:40px;color:var(--gold)}
.chip{padding:16px 26px;border-radius:999px;border:1px solid rgba(255,214,180,.22);background:rgba(255,236,220,.06);font-size:25px;color:var(--ink)}
.chip b{color:var(--gold-hi,#f8e6bd)}
.chip.bad{border-color:rgba(239,123,112,.5);color:#ffb3aa;background:rgba(239,123,112,.08)}
.chip.good{border-color:rgba(65,195,152,.5);color:var(--emerald-hi);background:rgba(65,195,152,.08)}
.flow{display:flex;align-items:stretch;justify-content:center;gap:22px;margin-top:20px}
.step{width:330px;padding:30px 28px;border-radius:24px;border:1px solid rgba(255,214,180,.16);background:linear-gradient(180deg,rgba(255,236,220,.08),rgba(255,236,220,.02));text-align:left;display:flex;flex-direction:column;gap:10px;box-shadow:0 30px 60px rgba(0,0,0,.35)}
.step b{font-size:28px;line-height:1.2}
.step small{font-size:20px;color:var(--muted);line-height:1.4}
.step.hed{border-color:rgba(65,195,152,.45);background:linear-gradient(180deg,rgba(65,195,152,.14),rgba(65,195,152,.03))}
.flow .arrow{align-self:center}
.n{display:inline-grid;place-items:center;width:40px;height:40px;border-radius:50%;background:rgba(212,134,79,.18);border:1px solid rgba(243,167,116,.5);color:var(--copper-hi);font-family:var(--mono);font-size:18px}
.grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:26px;margin-top:16px}
.card{padding:34px;border-radius:26px;border:1px solid rgba(255,214,180,.14);background:linear-gradient(180deg,rgba(255,236,220,.075),rgba(255,236,220,.02));min-height:230px;position:relative}
.card h3{font-size:36px;margin:22px 0 12px;font-weight:700}
.card p{font-size:24px;line-height:1.45;color:var(--muted);margin:0}
.card.fail{border-color:rgba(239,123,112,.28)}
.badge{display:inline-grid;place-items:center;width:46px;height:46px;border-radius:14px;background:rgba(239,123,112,.14);border:1px solid rgba(239,123,112,.5);color:#ffb3aa;font-family:var(--mono);font-size:22px}
.stat{font-family:var(--serif);font-size:330px;line-height:.9;letter-spacing:-.03em}
.stat.rose{color:var(--rose);text-shadow:0 0 80px rgba(239,123,112,.35)}
.foot{position:absolute;left:120px;bottom:60px;font-size:19px;color:var(--faint);letter-spacing:.02em}
.bids{display:flex;flex-direction:column;gap:20px;margin-top:20px}
.bidrow{position:relative;height:96px;display:flex;align-items:center;gap:24px;padding:0 34px;border-radius:22px;border:1px solid rgba(255,214,180,.14);background:rgba(255,236,220,.05)}
.dot{width:18px;height:18px;border-radius:50%}
.who{font-size:32px;width:170px}
.sealed,.open{position:absolute;left:280px;font-size:27px}
.sealed{font-family:var(--mono);color:var(--gold);font-size:24px}
.open{color:var(--emerald-hi)}
.open b{color:#fff}
.stack{position:relative;display:flex;height:120px;border-radius:24px;overflow:visible;margin-top:30px;width:1500px}
.seg{flex:30;display:flex;align-items:center;justify-content:center;font-size:30px;font-weight:700;color:#120d0b;position:relative}
.seg:first-child{border-radius:24px 0 0 24px}.seg:nth-child(3){border-radius:0 24px 24px 0}
.seg.w40{flex:40}
.seg .fill{display:none}
.cap{position:absolute;left:70%;top:-40px;bottom:-40px;border-left:3px dashed var(--rose);padding-left:12px;color:var(--rose);font-size:22px;font-family:var(--mono)}
.bars{display:flex;flex-direction:column;gap:22px;margin-top:16px;width:1500px}
.brow{display:grid;grid-template-columns:200px 1fr 170px;align-items:center;gap:30px}
.brow b{font-size:32px}
.track{height:34px;border-radius:999px;background:rgba(255,236,220,.07);overflow:hidden}
.track i{display:block;height:100%;border-radius:999px;box-shadow:0 0 30px rgba(255,200,150,.25)}
.mono{font-family:var(--mono);font-size:32px;text-align:right}
.tiles{display:grid;grid-template-columns:repeat(3,1fr);gap:26px;margin-top:10px}
.tile{--h:0;padding:32px 34px;border-radius:26px;min-height:300px;border:1px solid rgba(255,214,180,calc(.14 + .5*var(--h)));
  background:linear-gradient(180deg,rgba(65,195,152,calc(.03 + .14*var(--h))),rgba(255,236,220,.02));
  box-shadow:0 0 calc(70px*var(--h)) rgba(65,195,152,calc(.35*var(--h)));scale:calc(1 + .04*var(--h));opacity:calc(.55 + .45*var(--h))}
.tname{font-family:var(--serif);font-size:64px;line-height:1;color:var(--ink)}
.tsub{font-size:20px;letter-spacing:.14em;text-transform:uppercase;color:var(--copper-hi);margin-top:12px;font-weight:600}
.tile p{font-size:26px;line-height:1.4;color:rgba(244,235,225,.85);margin:18px 0 18px}
.tile code{font-family:var(--mono);font-size:20px;color:var(--emerald-hi)}
.browser{position:absolute;left:120px;right:120px;top:200px;bottom:80px;border-radius:24px;overflow:hidden;border:1px solid rgba(255,214,180,.2);background:#0f0b09;box-shadow:0 40px 120px rgba(0,0,0,.6)}
.browser .bar{height:54px;display:flex;align-items:center;gap:10px;padding:0 22px;background:rgba(255,236,220,.05);border-bottom:1px solid rgba(255,214,180,.12);font-family:var(--mono);font-size:18px;color:var(--muted)}
.browser .bar i{width:13px;height:13px;border-radius:50%;background:rgba(255,214,180,.25)}
.browser .bar span{margin-left:16px}
.live{margin-left:auto;color:var(--emerald);font-weight:500}
.view{position:absolute;top:54px;left:0;right:0;bottom:0;overflow:hidden}
.shot{position:absolute;inset:0;visibility:hidden}
.shot img{position:absolute;left:0;top:0;width:100%;height:auto;transform-origin:30% 20%}
.shot img.fitw{width:100%}
.shot img.dim{opacity:.25}
.call{position:absolute;right:170px;max-width:760px;padding:22px 30px;border-radius:20px;background:rgba(12,9,7,.92);border:1px solid rgba(65,195,152,.55);font-size:28px;line-height:1.35;box-shadow:0 20px 60px rgba(0,0,0,.6),0 0 40px rgba(65,195,152,.18);z-index:3}
.call b{color:var(--emerald-hi)}
.call.c1{bottom:270px}.call.c2{bottom:140px}
.panel{position:absolute;left:330px;right:330px;top:300px;padding:44px 54px;border-radius:28px;background:rgba(14,10,8,.94);border:1px solid rgba(239,123,112,.45);box-shadow:0 40px 100px rgba(0,0,0,.7);display:flex;flex-direction:column;gap:22px;z-index:3}
.steps{display:flex;flex-direction:column;gap:18px}
.steps div{display:flex;align-items:center;gap:20px;font-size:32px}
.steps code,.tx{font-family:var(--mono);color:var(--emerald-hi)}
.tx{font-size:22px;color:var(--muted)}
.cmp{display:flex;flex-direction:column;gap:18px;margin-top:10px;width:1580px}
.cmph,.cmpr{display:grid;grid-template-columns:1fr 380px 380px;align-items:center;gap:20px;padding:0 36px}
.cmph b{font-size:26px;letter-spacing:.12em;text-transform:uppercase;color:var(--muted);text-align:right}
.cmph b.g{color:var(--emerald-hi)}
.cmpr{height:118px;border-radius:24px;border:1px solid rgba(255,214,180,.14);background:rgba(255,236,220,.05)}
.cmpr span{font-size:32px}
.cmpr b{font-family:var(--serif);font-weight:400;font-size:72px;text-align:right}
.cmpr b.r{color:var(--rose)}
.cmpr b.g{color:var(--emerald)}
.cmpr.pred{border-color:rgba(65,195,152,.45);background:rgba(65,195,152,.08)}
.cmpr.pred .wide{grid-column:2 / span 2}
`;
