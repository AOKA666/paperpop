#!/usr/bin/env node
// Paperpop live-use check. Drives the pencil-test bench and the contact form the
// way a visitor does, against SHIPSITE_URL, in the browser SHIPSITE_BROWSER names
// ("chromium" or "webkit"). The real full-size photo runs first in Chromium (the
// file the platform fixture manifest assigns to pencil-test). Prints one
// VERIFY_LIVE line; exits 0 only when every control, download and layout bound
// passed.
import { chromium, webkit } from "playwright";
import fs from "node:fs";
import path from "node:path";

const BASE = (process.env.SHIPSITE_URL || "http://127.0.0.1:4173").replace(/\/+$/, "");
const WHICH = (process.env.SHIPSITE_BROWSER || "chromium").toLowerCase();
const TMP = ".cache/verify-live";
fs.mkdirSync(TMP, { recursive: true });

const fails = [];
const controls = [];
const downloads = [];
let consoleErrors = [];
const failedRequests = [];
let realInput = null;

function ok(name, cond, detail) {
  controls.push({ name, ok: !!cond, detail: String(detail ?? "").slice(0, 110) });
  if (!cond) fails.push(`${name}: ${detail}`);
}

/* ---- GIF parser: reads the downloaded file's bytes without the tool's code ---- */
function skipSubBlocks(buf, i) {
  while (i < buf.length && buf[i] !== 0) i += buf[i] + 1;
  return i + 1;
}
function parseGif(buf) {
  const sig = buf.slice(0, 6).toString("latin1");
  const w = buf.readUInt16LE(6);
  const h = buf.readUInt16LE(8);
  const packed = buf[10];
  let i = 13;
  if (packed & 0x80) i += 3 * (2 << (packed & 7));
  const frames = [];
  let loop = null;
  let delay = 0;
  while (i < buf.length) {
    const b = buf[i++];
    if (b === 0x3b) break;
    if (b !== 0x21 && b !== 0x2c) break;
    if (b === 0x21) {
      const label = buf[i++];
      const sz = buf[i++];
      if (label === 0xf9) delay = buf.readUInt16LE(i + 1) * 10;
      if (label === 0xff && sz >= 11 && buf.slice(i, i + 11).toString("latin1") === "NETSCAPE2.0") {
        let j = i + sz;
        if (buf[j] >= 3 && buf[j + 1] === 1) loop = buf.readUInt16LE(j + 2);
      }
      i += sz;
      i = skipSubBlocks(buf, i);
    } else {
      i += 8;
      const p2 = buf[i++];
      if (p2 & 0x80) i += 3 * (2 << (p2 & 7));
      i++; // LZW min code size
      i = skipSubBlocks(buf, i);
      frames.push(delay);
    }
  }
  return { sig, w, h, frames, loop };
}

/* ---- helpers ---- */
async function poll(page, fn, timeout = 12000, step = 150) {
  const t0 = Date.now();
  let v;
  while (Date.now() - t0 < timeout) {
    v = await fn();
    if (v) return v;
    await page.waitForTimeout(step);
  }
  return null;
}
async function grabDownload(page, trigger) {
  const [dl] = await Promise.all([
    page.waitForEvent("download", { timeout: 60000 }),
    trigger(),
  ]);
  const p = await dl.path();
  return { buf: fs.readFileSync(p), suggested: dl.suggestedFilename() };
}
async function canvasStats(page) {
  return page.evaluate(() => {
    const c = document.querySelector("canvas.pp-canvas");
    if (!c) return null;
    const ctx = c.getContext("2d");
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let sum = 0, sum2 = 0, n = 0;
    for (let k = 0; k < d.length; k += 397 * 4) {
      const v = (d[k] + d[k + 1] + d[k + 2]) / 3;
      sum += v; sum2 += v * v; n++;
    }
    const mean = sum / n;
    return { w: c.width, h: c.height, mean, sd: Math.sqrt(Math.max(0, sum2 / n - mean * mean)) };
  });
}
function resolveFixture() {
  const raw = process.env.SHIPSITE_FIXTURES;
  if (!raw) return null;
  let m = null;
  try { m = JSON.parse(raw); } catch {
    try { m = JSON.parse(fs.readFileSync(raw, "utf8")); } catch { return null; }
  }
  if (!m) return null;
  const a = (m.assignments || []).find((x) => x.tool === "pencil-test");
  const id = a ? a.fixture : null;
  const fx = id && m.fixtures ? m.fixtures[id] : null;
  const file = fx ? fx.file : null;
  if (!file) return null;
  const p = path.isAbsolute(file) ? file : path.join(process.cwd(), m.dir || ".", file);
  return fs.existsSync(p) ? { path: p, id: id || path.basename(file) } : null;
}
async function makeSyntheticPhoto(page) {
  // Local-dev fallback: a real 1600x1200 JPEG encoded in the page (forces the
  // same decode + downscale path the 12 MP fixture takes).
  const p = path.join(TMP, "synthetic-photo.jpg");
  const b64 = await page.evaluate(async () => {
    const c = document.createElement("canvas");
    c.width = 1600; c.height = 1200;
    const x = c.getContext("2d");
    const g = x.createLinearGradient(0, 0, 1600, 1200);
    g.addColorStop(0, "#1d4436"); g.addColorStop(1, "#0c1f1a");
    x.fillStyle = g; x.fillRect(0, 0, 1600, 1200);
    const cols = ["#e46a8a", "#f2f2e9", "#14303c"];
    for (let k = 0; k < 42; k++) {
      x.fillStyle = cols[k % 3];
      x.beginPath();
      x.ellipse(80 + ((k * 173) % 1440), 90 + ((k * 311) % 1020), 40 + (k % 7) * 12, 30 + (k % 5) * 9, k, 0, Math.PI * 2);
      x.fill();
    }
    const blob = await new Promise((res) => c.toBlob(res, "image/jpeg", 0.85));
    const buf = new Uint8Array(await blob.arrayBuffer());
    let s = "";
    for (const b of buf) s += String.fromCharCode(b);
    return btoa(s);
  });
  fs.writeFileSync(p, Buffer.from(b64, "base64"));
  return p;
}
function wirePage(page) {
  page.on("console", (msg) => {
    if (msg.type() === "error" && !/Report Only|report-only mode/.test(msg.text())) {
      consoleErrors.push(msg.text().slice(0, 160));
    }
  });
  page.on("requestfailed", (r) => {
    if (r.url().startsWith(BASE)) failedRequests.push(`${r.url()} ${r.failure()?.errorText || ""}`.slice(0, 160));
  });
  page.on("response", (r) => {
    if (r.url().startsWith(BASE) && r.status() >= 400) failedRequests.push(`${r.status()} ${r.url()}`.slice(0, 160));
  });
}
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
);

/* ---- main ---- */
const browser = await (WHICH === "webkit" ? webkit : chromium).launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  wirePage(page);

  await page.goto(BASE + "/", { waitUntil: "load" });

  /* empty bench is reachable via the example select ("none"): download must refuse with a visible, local message */
  for (let tries = 0; tries < 3; tries++) {
    await page.selectOption('[data-tool-input="example"]', "none");
    const zero = await poll(page, async () => ((await page.locator(".pp-frame").count()) === 0 ? true : null), 2500);
    if (zero) break;
    await page.waitForTimeout(700);
  }
  const emptied = (await page.locator(".pp-frame").count()) === 0;
  ok("empty bench reached from the example select", emptied, `${await page.locator(".pp-frame").count()} frames after "none"`);
  const dl0 = page.locator(".pp-download");
  ok("download not-ready state", emptied && (await dl0.getAttribute("aria-disabled")) === "true", "aria-disabled with 0 frames");
  if (emptied) {
    await dl0.click({ force: true }); /* aria-disabled on purpose: the press must still answer */
    const guard = await poll(page, () => page.locator(".pp-notice").first().isVisible().catch(() => false));
    ok("empty download guard notice", !!guard, "error notice shown next to the action");
  } else {
    ok("empty download guard notice", false, "bench never emptied");
  }
  await page.waitForTimeout(400);

  /* real input first (Chromium): the full-size photo */
  if (WHICH === "chromium") {
    const fx = resolveFixture();
    const photo = fx ? fx.path : await makeSyntheticPhoto(page);
    const t0 = Date.now();
    await page.setInputFiles('[data-tool-input="source"]', photo);
    /* wait for the PHOTO itself (1 frame at the 1280 cap), not the auto-loaded example */
    const painted = await poll(page, async () => {
      const s = await canvasStats(page);
      const n = await page.locator(".pp-frame").count();
      return s && n === 1 && s.w === 1280 && s.h === 960 && s.sd > 8 ? s : null;
    }, 60000);
    ok("real photo imported to stage", !!painted, `fixture=${fx ? fx.id : "synthetic"} ${painted ? `${painted.w}x${painted.h} sd=${painted.sd.toFixed(1)}` : "timeout"}`);
    /* fill floods the touched region back to paper — proven where it can be seen (the photo) */
    await page.selectOption('[data-tool-input="pptool"]', "fill");
    const fbox = await page.locator("canvas.pp-canvas").boundingBox();
    const bf = await canvasStats(page);
    await page.mouse.click(fbox.x + fbox.width * 0.3, fbox.y + fbox.height * 0.4);
    await page.waitForTimeout(250);
    const af = await canvasStats(page);
    ok("fill tool floods to paper", !!(bf && af && (bf.mean !== af.mean || bf.sd !== af.sd)), "canvas changed under fill");
    await page.selectOption('[data-tool-input="pptool"]', "pen");
    await page.waitForTimeout(150);
    const dl = await grabDownload(page, () => page.locator(".pp-download").click());
    const seconds = (Date.now() - t0) / 1000;
    const gif = parseGif(dl.buf);
    const dimsOk = painted && gif.w === painted.w && gif.h === painted.h;
    const okAll = dl.buf.length > 1000 && /^GIF8/.test(dl.buf.slice(0, 6).toString("latin1")) && dimsOk && gif.frames.length === 1 && Math.abs(gif.frames[0] - 100) <= 20;
    downloads.push({ name: "gif", ok: okAll, type: dl.buf.slice(0, 6).toString("latin1"), bytes: dl.buf.length });
    if (!okAll) fails.push(`real-input download wrong: ${gif.w}x${gif.h} frames=${gif.frames.length} delay=${gif.frames[0]} bytes=${dl.buf.length}`);
    realInput = {
      tool: "pencil-test",
      fixtures: [fx ? fx.id : "synthetic-photo"],
      ok: okAll,
      finished: true,
      seconds: Math.round(seconds * 10) / 10,
      detail: `GIF ${gif.w}x${gif.h}, ${gif.frames.length} frame, delay ${gif.frames[0]}ms, ${dl.buf.length} B`,
    };
    await page.waitForTimeout(300);
  }

  /* examples: every option of the example select produces its frames */
  const exampleValues = await page.$$eval('[data-tool-input="example"] option', (os) => os.map((o) => o.value));
  const counts = {};
  for (const v of exampleValues) {
    await page.selectOption('[data-tool-input="example"]', v);
    await page.waitForTimeout(250);
    counts[v] = await page.locator(".pp-frame").count();
    const summary = await page.locator(".pp-note").textContent().catch(() => "");
    if (v !== "none") {
      ok(`example ${v} frames`, counts[v] >= 2, `${counts[v]} frames, summary "${(summary || "").trim().slice(0, 40)}"`);
    }
  }
  const bounceVal = Object.keys(counts).find((k) => counts[k] === 6) || exampleValues.find((v) => v !== "none");
  await page.selectOption('[data-tool-input="example"]', bounceVal);
  await poll(page, async () => ((await page.locator(".pp-frame").count()) === 6 ? true : null));

  /* play -> pause (twice through the cycle), position moves while playing */
  const play = page.locator(".pp-play");
  ok("play enabled", (await play.isEnabled()) === true, "play button enabled with frames");
  /* the bench arrives auto-playing its example: the first press must stop it */
  await play.click();
  ok("press stops the autoplaying loop", /play/i.test((await play.getAttribute("aria-label")) || ""), await play.getAttribute("aria-label"));
  await page.waitForTimeout(350);
  const still1 = await canvasStats(page);
  await page.waitForTimeout(350);
  const still2 = await canvasStats(page);
  ok("paused loop is still", still1 && still2 && still1.mean === still2.mean && still1.sd === still2.sd, "canvas frozen while paused");
  const s2 = await canvasStats(page);
  await play.click();
  ok("play switches to pause", /pause/i.test((await play.getAttribute("aria-label")) || ""), await play.getAttribute("aria-label"));
  await page.waitForTimeout(500);
  const s3 = await canvasStats(page);
  ok("loop animates while playing", s2 && s3 && (s2.mean !== s3.mean || s2.sd !== s3.sd), "canvas content changed");
  await play.click();
  ok("pause switches back to play", /play/i.test((await play.getAttribute("aria-label")) || ""), await play.getAttribute("aria-label"));

  /* frame selection, hold change, keyboard reorder */
  const msTexts = () => page.$$eval(".pp-frame-ms", (els) => els.map((e) => e.textContent.trim()));
  await page.locator(".pp-frame").nth(0).click();
  await page.fill("#pphold", "140");
  await page.keyboard.press("Tab");
  await poll(page, async () => ((await msTexts())[0] === "140 ms" ? true : null));
  const noteSays = async () => (await page.locator(".pp-note").textContent()) || "";
  const ms1 = await msTexts();
  const exp1 = (ms1.reduce((a, s) => a + (parseFloat(s) || 0), 0) / 1000).toFixed(2);
  ok("hold edit reaches thumb + summary", ms1[0] === "140 ms" && new RegExp(exp1 + " s").test(await noteSays()), `${ms1.join(",")} note wants ${exp1} s`);
  await page.locator(".pp-frame").nth(3).click();
  await page.fill("#pphold", "300");
  await page.keyboard.press("Tab");
  await poll(page, async () => ((await msTexts())[3] === "300 ms" ? true : null));
  const ms2 = await msTexts();
  const sumTxt = await noteSays();
  const exp2 = (ms2.reduce((a, s) => a + (parseFloat(s) || 0), 0) / 1000).toFixed(2);
  ok("contact-frame hold 300 ms", ms2[3] === "300 ms" && new RegExp(exp2 + " s").test(sumTxt), `summary "${sumTxt.trim().slice(0, 44)}" wants ${exp2} s`);
  await page.locator(".pp-frame").nth(3).click();
  await page.fill("#pphold", "100");
  await page.keyboard.press("Tab");
  await poll(page, async () => ((await msTexts())[3] === "100 ms" ? true : null));
  // keyboard reorder: move frame 1 right, then back
  await page.locator(".pp-frame").nth(0).click();
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(200);
  const ms3 = await msTexts();
  ok("keyboard reorder moves frame", ms3[1] === "140 ms", ms3.join(","));
  await page.keyboard.press("ArrowLeft");
  await page.waitForTimeout(200);
  const ms4 = await msTexts();
  ok("keyboard reorder restores", ms4[0] === "140 ms", ms4.join(","));
  await page.locator(".pp-frame").nth(0).click();
  await page.fill("#pphold", "100");
  await page.keyboard.press("Tab");

  /* touch-up tools: every option draws and changes the frame */
  const toolValues = await page.$$eval('[data-tool-input="pptool"] option', (os) => os.map((o) => o.value));
  const box = await page.locator("canvas.pp-canvas").boundingBox();
  for (const v of toolValues) {
    if (v === "fill") continue; /* fill is flood-on-click, proven on the photo above */
    await page.selectOption('[data-tool-input="pptool"]', v);
    await page.waitForTimeout(120);
    const before = await canvasStats(page);
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.4);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.62, box.y + box.height * 0.55, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(150);
    const after = await canvasStats(page);
    ok(`touch-up tool ${v} draws`, before && after && (before.mean !== after.mean || before.sd !== after.sd), "canvas changed under stroke");
  }
  /* brush stepper + typed value (brush starts at 6: two steps up, one down) */
  await page.locator('button[aria-label="Make the brush bigger"]').click();
  await page.locator('button[aria-label="Make the brush bigger"]').click();
  await poll(page, async () => (((await page.locator('output[for="ppsize"]').textContent()) || "").includes("8 px") ? true : null));
  ok("brush stepper updates readout", ((await page.locator('output[for="ppsize"]').textContent()) || "").includes("8 px"), await page.locator('output[for="ppsize"]').textContent());
  await page.locator('button[aria-label="Make the brush smaller"]').click();
  await poll(page, async () => (((await page.locator('output[for="ppsize"]').textContent()) || "").includes("7 px") ? true : null));
  ok("brush stepper steps down", ((await page.locator('output[for="ppsize"]').textContent()) || "").includes("7 px"), await page.locator('output[for="ppsize"]').textContent());
  await page.fill("#ppsize", "6");
  await page.keyboard.press("Tab");
  await poll(page, async () => ((await page.locator('output[for="ppsize"]').textContent()).includes("6 px") ? true : null));
  ok("brush typed value applies", ((await page.locator('output[for="ppsize"]').textContent()) || "").includes("6 px"), "readout follows input");

  /* add blank + clear frame */
  await page.locator(".pp-quiet", { hasText: /blank/i }).click();
  await poll(page, async () => ((await page.locator(".pp-frame").count()) === 7 ? true : null));
  ok("add blank frame", (await page.locator(".pp-frame").count()) === 7, "7 thumbs after add");
  await page.locator(".pp-frame").nth(6).click();
  const blankBefore = await canvasStats(page);
  await page.locator(".pp-quiet", { hasText: /clear/i }).click();
  await page.waitForTimeout(200);
  const blankAfter = await canvasStats(page);
  ok("clear frame blanks it", blankBefore && blankAfter && blankAfter.sd < blankBefore.sd + 2 && blankAfter.mean >= blankBefore.mean, `sd ${blankAfter?.sd?.toFixed(1)}`);

  /* download the edited loop and parse it */
  const got = await grabDownload(page, () => page.locator(".pp-download").click());
  const gif = parseGif(got.buf);
  const isGif = /^GIF8/.test(got.buf.slice(0, 6).toString("latin1"));
  downloads.push({ name: "gif", ok: isGif && gif.frames.length === 7, type: got.buf.slice(0, 6).toString("latin1"), bytes: got.buf.length });
  ok("gif download type", isGif, `${got.suggested} ${got.buf.length} B`);
  ok("gif frame count follows edits", gif.frames.length === 7, `descriptors=${gif.frames.length}`);
  ok("gif delays match holds", gif.frames.length === 7 && gif.frames.every((d) => Math.abs(d - 100) <= 20), gif.frames.join(","));
  ok("gif loops forever", gif.loop === 0, `loop=${gif.loop}`);
  ok("gif dims are the stage dims", gif.w === 512 && gif.h === 448, `${gif.w}x${gif.h}`);

  /* restore the 6-frame bounce for the layout pass */
  await page.selectOption('[data-tool-input="example"]', bounceVal);
  await poll(page, async () => ((await page.locator(".pp-frame").count()) === 6 ? true : null));

  /* error paths: bad file, too many files, and their notices near the import */
  fs.writeFileSync(path.join(TMP, "not-an-image.txt"), "definitely not a picture\n");
  await page.setInputFiles('[data-tool-input="source"]', path.join(TMP, "not-an-image.txt"));
  const err1 = await poll(page, async () => {
    const t = (await page.locator(".pp-notice").first().textContent().catch(() => "")) || "";
    return /txt|image/i.test(t) ? t : null;
  });
  ok("non-image rejected with visible reason", !!err1, (err1 || "").trim().slice(0, 60));
  const many = [];
  for (let k = 0; k < 50; k++) {
    const p = path.join(TMP, `px-${k}.png`);
    if (!fs.existsSync(p)) fs.writeFileSync(p, TINY_PNG);
    many.push(p);
  }
  await page.setInputFiles('[data-tool-input="source"]', many);
  const err2 = await poll(page, async () => {
    const t = (await page.locator(".pp-notice").first().textContent().catch(() => "")) || "";
    return /48/.test(t) ? t : null;
  });
  ok("frame cap 48 enforced with message", !!err2, (err2 || "").trim().slice(0, 60));

  /* first screen at 1440x900 after a run: inputs, action, result inside the fold */
  const innerH = await page.evaluate(() => window.innerHeight);
  const rects = await page.evaluate(() => {
    const pick = (sel) => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return Math.round(r.bottom);
    };
    return {
      canvas: pick("canvas.pp-canvas"),
      download: pick(".pp-download"),
      hold: pick("#pphold"),
      lastThumb: pick(".pp-frame:last-child"),
      importBtn: pick('[data-tool-input="source"]'),
    };
  });
  const over = Object.entries(rects).filter(([, b]) => b !== null && b > innerH + 1);
  ok("first screen holds tool + actions at 1440", over.length === 0, `over fold: ${over.map(([k, b]) => `${k}@${b}`).join(" ") || "none"} (innerH=${innerH})`);

  /* no horizontal overflow on the tool page at 1440 */
  const sw1 = await page.evaluate(() => document.documentElement.scrollWidth);
  ok("no overflow at 1440", sw1 <= 1440, `scrollWidth=${sw1}`);

  /* contact form: bad email answered near the field, good one stored */
  await page.goto(BASE + "/contact/", { waitUntil: "load" });
  ok("contact form present", await page.locator('[data-shipsite-contact]').isVisible() && await page.locator('[name="message"]').isVisible() && await page.locator('[name="email"]').isVisible(), "form, message, email fields");
  await page.fill('[name="message"]', "Live check: hello from the pencil test bench.");
  await page.fill('[name="email"]', "not-an-email");
  await page.locator('[data-shipsite-contact] button[type="submit"]').click();
  await page.waitForTimeout(600);
  const badState = await page.evaluate(() => {
    const status = document.querySelector('[data-shipsite-status]');
    const email = document.querySelector('[name="email"]');
    const bad = email && !email.checkValidity();
    return { statusText: status ? status.textContent.trim() : "", bad, native: email ? email.validationMessage : "" };
  });
  ok("bad email answered visibly", badState.bad && (badState.statusText.length > 0 || badState.native.length > 0), badState.statusText || badState.native);
  await page.fill('[name="email"]', "live-check@example.com");
  await page.locator('[data-shipsite-contact] button[type="submit"]').click();
  const stored = await poll(page, async () => {
    const t = (await page.locator('[data-shipsite-status]').textContent().catch(() => "")) || "";
    return /stored|sent|received|thank/i.test(t) ? t.trim() : null;
  }, 15000);
  ok("contact message stored", !!stored, (stored || "").slice(0, 60));
  const sw2 = await page.evaluate(() => document.documentElement.scrollWidth);
  ok("no overflow on contact at 1440", sw2 <= 1440, `scrollWidth=${sw2}`);
  await ctx.close();

  /* phone pass (Chromium): the core job without WebGPU, at 390x844 */
  if (WHICH === "chromium") {
    const pctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    await pctx.addInitScript(() => { delete Navigator.prototype.gpu; });
    const pp = await pctx.newPage();
    wirePage(pp);
    await pp.goto(BASE + "/", { waitUntil: "load" });
    const exVals = await pp.$$eval('[data-tool-input="example"] option', (os) => os.map((o) => o.value));
    await pp.selectOption('[data-tool-input="example"]', exVals.find((v) => v !== "none"));
    await poll(pp, async () => ((await pp.locator(".pp-frame").count()) >= 4 ? true : null));
    ok("phone: example loads", (await pp.locator(".pp-frame").count()) >= 4, "frames on phone");
    const pplay = pp.locator(".pp-play");
    await pplay.click(); /* the example auto-plays: the first press pauses it */
    ok("phone: press stops autoplay", /play/i.test((await pplay.getAttribute("aria-label")) || ""), "label swaps to play");
    await pplay.click();
    ok("phone: play runs", /pause/i.test((await pplay.getAttribute("aria-label")) || ""), "label swaps to pause");
    await pplay.click();
    ok("phone: pause works", /play/i.test((await pplay.getAttribute("aria-label")) || ""), "label swaps back");
    const pgif = await grabDownload(pp, () => pp.locator(".pp-download").click());
    const pg = parseGif(pgif.buf);
    const phoneOk = /^GIF8/.test(pgif.buf.slice(0, 6).toString("latin1")) && pg.frames.length >= 4;
    downloads.push({ name: "gif-phone", ok: phoneOk, type: pgif.buf.slice(0, 6).toString("latin1"), bytes: pgif.buf.length });
    ok("phone: core job returns a gif", phoneOk, `${pg.w}x${pg.h}, ${pg.frames.length} frames`);
    const psw = await pp.evaluate(() => document.documentElement.scrollWidth);
    ok("phone: no overflow", psw <= 390, `scrollWidth=${psw}`);
    const visible = await pp.evaluate(() => {
      const c = document.querySelector("canvas.pp-canvas");
      return c ? c.getBoundingClientRect().bottom <= window.innerHeight : false;
    });
    ok("phone: tool inside first screen", visible, "stage bottom within viewport");
    const pswC = await (await pctx.newPage());
    await pswC.goto(BASE + "/contact/", { waitUntil: "load" });
    const psw2 = await pswC.evaluate(() => document.documentElement.scrollWidth);
    ok("phone: contact no overflow", psw2 <= 390, `scrollWidth=${psw2}`);
    await pctx.close();
  }
} catch (e) {
  fails.push(`script error: ${e?.message || e}`);
} finally {
  await browser.close();
}

consoleErrors = [...new Set(consoleErrors)].slice(0, 10);
const uniqFailed = [...new Set(failedRequests)].slice(0, 10);

console.log(
  "VERIFY_LIVE " +
    JSON.stringify({
      controls,
      downloads,
      ...(realInput ? { realInput: [realInput] } : {}),
      overflow: fails.filter((f) => f.startsWith("no overflow") || f.includes("over fold")),
      consoleErrors,
      failedRequests: uniqFailed,
    })
);
if (fails.length) {
  console.error("FAILURES:\n- " + fails.join("\n- "));
  process.exit(1);
}
process.exit(0);
