#!/usr/bin/env node
// First-screen bounds for the pencil-test bench, measured on the deployed site:
// at 1440x900 the whole bench (inputs, stage, adjust controls, download) ends
// inside the fold; at 390x844 the tool is visible without scrolling and nothing
// overflows horizontally. Prints MEASURE lines; exits 0 only when all hold.
import { chromium } from "playwright";

const BASE = (process.env.SHIPSITE_URL || "http://127.0.0.1:4173").replace(/\/+$/, "");
const bad = [];
function measure(name, cond, value, unit, detail) {
  console.log(`MEASURE ${JSON.stringify({ name, ok: !!cond, value, unit, detail })}`);
  if (!cond) bad.push(name);
}

const browser = await chromium.launch();
try {
  const d = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await d.goto(BASE + "/", { waitUntil: "load" });
  const desk = await d.evaluate(() => {
    const bench = document.querySelector('[data-capability="pencil-test"]');
    const dl = document.querySelector(".pp-download");
    const cv = document.querySelector("canvas.pp-canvas");
    const hold = document.querySelector("#pphold");
    const r = (el) => (el ? Math.round(el.getBoundingClientRect().bottom) : null);
    return {
      bench: r(bench),
      download: r(dl),
      canvas: r(cv),
      hold: r(hold),
      innerH: window.innerHeight,
      scrollW: document.documentElement.scrollWidth,
    };
  });
  measure("desktop bench bottom", desk.bench !== null && desk.bench <= desk.innerH, desk.bench, "px", `viewport ${desk.innerH}`);
  measure("desktop download visible", desk.download !== null && desk.download <= desk.innerH, desk.download, "px", "download must sit in the first screen");
  measure("desktop no horizontal overflow", desk.scrollW <= 1440, desk.scrollW, "px", "scrollWidth at 1440");
  await d.close();

  const p = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await p.goto(BASE + "/", { waitUntil: "load" });
  const phone = await p.evaluate(() => {
    const cv = document.querySelector("canvas.pp-canvas");
    const bench = document.querySelector('[data-capability="pencil-test"]');
    const r = (el) => (el ? el.getBoundingClientRect() : null);
    const cb = r(cv), bb = r(bench);
    return {
      canvasBottom: cb ? Math.round(cb.bottom) : null,
      benchTop: bb ? Math.round(bb.top) : null,
      innerH: window.innerHeight,
      scrollW: document.documentElement.scrollWidth,
    };
  });
  measure("phone tool in first screen", phone.canvasBottom !== null && phone.canvasBottom <= phone.innerH, phone.canvasBottom, "px", `viewport ${phone.innerH}`);
  measure("phone no horizontal overflow", phone.scrollW <= 390, phone.scrollW, "px", "scrollWidth at 390");
  await p.close();
} catch (e) {
  bad.push(`script error: ${e?.message || e}`);
} finally {
  await browser.close();
}
process.exit(bad.length ? 1 : 0);
