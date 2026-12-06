/**
 * Render the demo film (/film) frame by frame and encode it with NVENC.
 *
 *   node tools/render-film.cjs out.mp4 [fps=30] [from=0] [to=240]
 *   node tools/render-film.cjs --stills dir t1 t2 ...      (PNG frames for review)
 *
 * VCODEC=x264 encodes on the CPU instead (NVENC needs a recent NVIDIA driver).
 * Needs: the web dev server on :3100, Chrome, and FFMPEG (path to an ffmpeg with h264_nvenc).
 * Chrome runs headless with the GPU on, so three.js renders on the NVIDIA card.
 */
const { spawn } = require("child_process");
const http = require("http");
const fs = require("fs");
const path = require("path");
const WebSocket = require(path.join(__dirname, "../agent/node_modules/ws"));

const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const FFMPEG = process.env.FFMPEG || "ffmpeg";
const URL = process.env.FILM_URL || "http://localhost:3100/film?render";
const PORT = 9555;

const args = process.argv.slice(2);
const stills = args[0] === "--stills";

const chrome = spawn(CHROME, [
  "--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${require("os").tmpdir()}/film-${Date.now()}`,
  "--hide-scrollbars", "--window-size=1920,1080", "--ignore-gpu-blocklist", "--enable-gpu", "--use-angle=d3d11",
  "--enable-gpu-rasterization", "--force-device-scale-factor=1", "about:blank",
], { stdio: "ignore" });

const get = (u) => new Promise((res, rej) => http.get(u, (r) => { let d = ""; r.on("data", (c) => (d += c)); r.on("end", () => res(JSON.parse(d))); }).on("error", rej));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  let targets;
  for (let i = 0; i < 40 && !targets; i++) { try { targets = await get(`http://127.0.0.1:${PORT}/json`); } catch { await sleep(500); } }
  const ws = new WebSocket(targets.find((x) => x.type === "page").webSocketDebuggerUrl);
  await new Promise((r) => ws.on("open", r));
  let id = 0; const pending = new Map();
  ws.on("message", (m) => { const j = JSON.parse(m); if (j.id && pending.has(j.id)) { pending.get(j.id)(j); pending.delete(j.id); } });
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const evalJs = async (expr) => (await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;

  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url: URL });
  for (let i = 0; i < 240; i++) { if (await evalJs("!!window.__ready")) break; await sleep(500); }
  console.log("renderer:", await evalJs("(()=>{const c=document.createElement('canvas').getContext('webgl');const e=c&&c.getExtension('WEBGL_debug_renderer_info');return e?c.getParameter(e.UNMASKED_RENDERER_WEBGL):'?'})()"));
  const shot = async (t, fmt) => {
    await evalJs(`window.__seek(${t})`);
    const r = await send("Page.captureScreenshot", fmt === "png" ? { format: "png" } : { format: "jpeg", quality: 94 });
    return Buffer.from(r.result.data, "base64");
  };

  if (stills) {
    const dir = args[1]; fs.mkdirSync(dir, { recursive: true });
    for (const t of args.slice(2)) { fs.writeFileSync(path.join(dir, `t${t}.png`), await shot(Number(t), "png")); console.log("still", t); }
  } else {
    const out = args[0], fps = Number(args[1] || 30), from = Number(args[2] || 0), to = Number(args[3] || 240);
    const ff = spawn(FFMPEG, ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(fps), "-c:v", "mjpeg", "-i", "-",
      ...(process.env.VCODEC === "x264" ? ["-c:v", "libx264", "-preset", "slow", "-crf", "16", "-tune", "animation"] : ["-c:v", "h264_nvenc", "-preset", "p7", "-tune", "hq", "-rc", "vbr", "-cq", "18", "-b:v", "16M", "-maxrate", "24M"]), "-pix_fmt", "yuv420p", "-movflags", "+faststart", out], { stdio: ["pipe", "inherit", "inherit"] });
    const n = Math.round((to - from) * fps); const t0 = Date.now();
    for (let f = 0; f < n; f++) {
      const buf = await shot(from + f / fps, "jpeg");
      if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once("drain", r));
      if (f % 150 === 0) { const el = (Date.now() - t0) / 1000; console.log(`frame ${f}/${n}  ${(from + f / fps).toFixed(1)}s  elapsed ${el.toFixed(0)}s  eta ${((el / (f + 1)) * (n - f)).toFixed(0)}s`); }
    }
    ff.stdin.end();
    await new Promise((r) => ff.on("close", r));
    console.log("done", out, ((Date.now() - t0) / 1000).toFixed(0) + "s");
  }
  ws.close(); chrome.kill(); process.exit(0);
})().catch((e) => { console.error(e); chrome.kill(); process.exit(1); });
