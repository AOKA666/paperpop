#!/usr/bin/env node
// Independent measurement of the pencil-test export: load the deployed site,
// set the bounce example's contact frame to 300 ms through the UI, download the
// GIF, and read its bytes back (signature, canvas size, per-frame delays, loop
// count). Prints MEASURE lines; exits 0 only when every bound holds.
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const BASE = (process.env.SHIPSITE_URL || "http://127.0.0.1:4173").replace(/\/+$/, "");
const bad = [];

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
      i++;
      i = skipSubBlocks(buf, i);
      frames.push(delay);
    }
  }
  return { sig, w, h, frames, loop };
}
function measure(name, cond, value, unit, detail) {
  console.log(`MEASURE ${JSON.stringify({ name, ok: !!cond, value, unit, detail })}`);
  if (!cond) bad.push(name);
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(BASE + "/", { waitUntil: "load" });
  const exVals = await page.$$eval('[data-tool-input="example"] option', (os) => os.map((o) => o.value));
  await page.selectOption('[data-tool-input="example"]', exVals.find((v) => v !== "none"));
  await page.waitForFunction(() => document.querySelectorAll(".pp-frame").length === 6, null, { timeout: 15000 });
  await page.locator(".pp-frame").nth(3).click();
  await page.fill("#pphold", "300");
  await page.keyboard.press("Tab");
  await page.waitForFunction(
    () => document.querySelectorAll(".pp-frame-ms")[3]?.textContent.trim() === "300 ms",
    null,
    { timeout: 10000 }
  );
  const [dl] = await Promise.all([
    page.waitForEvent("download", { timeout: 60000 }),
    page.locator(".pp-download").click(),
  ]);
  const buf = fs.readFileSync(await dl.path());
  fs.mkdirSync(".cache/verify-live", { recursive: true });
  fs.writeFileSync(".cache/verify-live/measure.gif", buf);
  const gif = parseGif(buf);
  measure("gif signature", gif.sig === "GIF89a", gif.sig, "sig", "must be GIF89a");
  measure("gif frame count", gif.frames.length === 6, gif.frames.length, "frames", "bounce example is 6 drawings");
  const want = [100, 100, 100, 300, 100, 100];
  const delaysOk = gif.frames.length === 6 && gif.frames.every((d, k) => Math.abs(d - want[k]) <= 10);
  measure("gif per-frame delays", delaysOk, gif.frames.join(","), "ms", `want ${want.join(",")} (contact frame 300)`);
  measure("gif canvas size", gif.w === 512 && gif.h === 448, `${gif.w}x${gif.h}`, "px", "example stage is 512x448");
  measure("gif loop forever", gif.loop === 0, gif.loop, "loop", "NETSCAPE2.0 loop=0");
  measure("gif non-empty", buf.length > 5000, buf.length, "B", "6-frame 512x448 gif should not be tiny");
  await page.close();
} catch (e) {
  bad.push(`script error: ${e?.message || e}`);
} finally {
  await browser.close();
}
process.exit(bad.length ? 1 : 0);
