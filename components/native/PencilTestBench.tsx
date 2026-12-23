"use client";

// The pencil test bench: the site's tool. Everything runs in the visitor's
// browser — drawings are decoded to canvases locally, the loop plays on a
// <canvas>, and the GIF is encoded with gifenc locally. Nothing uploads.
//
// DOM contract: the root section carries data-capability="pencil-test",
// data-operation="render" and data-state (idle/working/success/error); every
// declared input carries data-tool-input="<spec input id>"; the strip, stage
// and readout sit inside data-tool-output. lib/shipsite-steps.ts and QA's
// presses find the tool through these.

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { GIFEncoder, applyPalette, quantize } from "gifenc";
import { formatMessage, type UiStrings } from "@/lib/ui-strings";

type ToolName = "pen" | "eraser" | "fill";
type ExampleId = "none" | "bounce" | "blink";
type RunState = "idle" | "working" | "success" | "error";

type BenchFrame = {
  id: string;
  name: string;
  hold: number; // ms, 20–2000 in steps of 10
  contact?: boolean; // the pose that touches the ground (bounce example)
  canvas: HTMLCanvasElement; // the drawing at its own resolution
};

const PAPER = "#ffffff";
const INK = "#26312c";
const GRAPHITE_MID = "rgba(38, 49, 44, 0.55)";
const GRAPHITE_LIGHT = "rgba(38, 49, 44, 0.24)";
const BLUE_PENCIL = "rgba(74, 118, 164, 0.45)";
const BLUE_PENCIL_FAINT = "rgba(74, 118, 164, 0.24)";
const RED_PENCIL = "#c9342a";
const RED_PENCIL_SOFT = "rgba(201, 52, 42, 0.28)";
const PEG_LINE = "rgba(53, 81, 74, 0.36)";
const PEG_FILL = "#f1efe7";
const EX_W = 512;
const EX_H = 448;
const MAX_FRAMES = 48;
const MAX_EDGE = 1280;
const HOLD_MIN = 20;
const HOLD_MAX = 2000;
const BRUSH_MIN = 1;
const BRUSH_MAX = 30;

/** Deterministic pseudo-random helper so pencil jitter never flickers. */
function hash01(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/** Draw the animation paper border, ACME 3-hole peg bar, and frame number. */
function drawAnimationSheet(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  frameNumber: number,
  totalFrames: number,
  isKey = false
): void {
  ctx.save();
  // Subtle paper sheet margin border
  ctx.strokeStyle = "rgba(120, 118, 108, 0.22)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(12, 12, w - 24, h - 24);

  // Classic ACME 3-hole peg bar along top edge
  const py = 28;
  const cx = w / 2;
  ctx.fillStyle = PEG_FILL;
  ctx.strokeStyle = PEG_LINE;
  ctx.lineWidth = 1.4;
  // Center round peg hole
  ctx.beginPath();
  ctx.arc(cx, py, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Left & right slotted peg holes
  for (const dir of [-1, 1]) {
    const sx = cx + dir * 74;
    const sw = 32;
    const sh = 11;
    const r = sh / 2;
    ctx.beginPath();
    ctx.roundRect(sx - sw / 2, py - r, sw, sh, r);
    ctx.fill();
    ctx.stroke();
  }

  // Subtle corner frame number (exposure sheet mark)
  const bx = w - 34;
  const by = 30;
  if (isKey) {
    ctx.fillStyle = "rgba(201, 52, 42, 0.11)";
    ctx.strokeStyle = "rgba(201, 52, 42, 0.7)";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(bx, by, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.strokeStyle = "rgba(53, 81, 74, 0.3)";
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(bx, by, 13, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = isKey ? RED_PENCIL : "rgba(38, 49, 44, 0.68)";
  ctx.font = '700 15px "Familjen Grotesk", system-ui, sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(frameNumber), bx, by + 0.5);
  ctx.restore();
}

/** Blank paper canvas with art drawn on it. Client-only (needs document). */
function paperCanvas(w: number, h: number, art?: (ctx: CanvasRenderingContext2D, w: number, h: number) => void): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (ctx) {
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, w, h);
    if (art) art(ctx, w, h);
  }
  return c;
}

/** Draw a source image letterboxed into a target canvas, on paper. */
function drawLetterbox(target: HTMLCanvasElement, source: HTMLCanvasElement): void {
  const ctx = target.getContext("2d");
  if (!ctx) return;
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, target.width, target.height);
  const s = Math.min(target.width / source.width, target.height / source.height);
  const w = source.width * s;
  const h = source.height * s;
  ctx.drawImage(source, (target.width - w) / 2, (target.height - h) / 2, w, h);
}

/** The bouncing ball: six hand-drawn pencil test poses following a real
 *  parabolic gravity arc with ACME peg bar, blue-pencil spacing guide,
 *  rotating stripe volume, squash & stretch, hatched shading, dynamic
 *  ground shadows, and a red-accented contact squash frame. */
function bounceFrames(): BenchFrame[] {
  const GROUND_Y = 378;
  // Real parabolic physics curves: drop apex -> impact -> slightly lower rebound apex
  // Keep apexes cleanly clear of the corner frame badges in both stage & thumbnails
  const dropAt = (t: number) => ({
    x: 92 + 168 * t,
    y: 138 + 209 * t * t,
    vx: 168,
    vy: 418 * t,
  });
  const riseAt = (u: number) => ({
    x: 260 + 160 * u,
    y: 168 + 179 * (1 - u) * (1 - u),
    vx: 160,
    vy: -358 * (1 - u),
  });

  const d0 = dropAt(0.0);
  const d1 = dropAt(0.45);
  const d2 = dropAt(0.78);
  const r1 = riseAt(0.44);
  const r2 = riseAt(1.0);

  const poses: {
    cx: number;
    cy: number;
    rx: number;
    ry: number;
    rot: number;
    spin: number;
    shadowW: number;
    shadowA: number;
    hold: number;
    mode: "drop" | "fall" | "impact" | "rebound" | "apex";
  }[] = [
    { cx: d0.x, cy: d0.y, rx: 46, ry: 46, rot: 0, spin: -0.4, shadowW: 23, shadowA: 0.14, hold: 100, mode: "drop" },
    { cx: d1.x, cy: d1.y, rx: 39, ry: 53, rot: Math.atan2(d1.vy, d1.vx) - Math.PI / 2, spin: 0.18, shadowW: 32, shadowA: 0.22, hold: 100, mode: "fall" },
    { cx: d2.x, cy: d2.y, rx: 35, ry: 58, rot: Math.atan2(d2.vy, d2.vx) - Math.PI / 2, spin: 0.78, shadowW: 48, shadowA: 0.35, hold: 100, mode: "fall" },
    { cx: 260, cy: 347, rx: 66, ry: 31, rot: 0, spin: 1.32, shadowW: 78, shadowA: 0.56, hold: 100, mode: "impact" },
    { cx: r1.x, cy: r1.y, rx: 37, ry: 54, rot: Math.atan2(r1.vy, r1.vx) + Math.PI / 2, spin: 2.04, shadowW: 34, shadowA: 0.22, hold: 100, mode: "rebound" },
    { cx: r2.x, cy: r2.y, rx: 44, ry: 44, rot: 0, spin: 2.75, shadowW: 22, shadowA: 0.14, hold: 100, mode: "apex" },
  ];

  return poses.map((p, i) => ({
    id: `bounce-${i}`,
    name: i === 3 ? "contact" : `bounce ${i + 1}`,
    hold: p.hold,
    contact: i === 3,
    canvas: paperCanvas(EX_W, EX_H, (ctx, w, h) => {
      const isContact = i === 3;
      drawAnimationSheet(ctx, w, h, i + 1, poses.length, isContact);

      // 1. Exact parabolic non-photo blue trajectory arc & spacing ticks
      ctx.save();
      ctx.strokeStyle = BLUE_PENCIL_FAINT;
      ctx.lineWidth = 2.2;
      ctx.setLineDash([7, 7]);
      ctx.beginPath();
      for (let s = 0; s <= 24; s++) {
        const pt = dropAt(s / 24);
        if (s === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      }
      for (let s = 1; s <= 24; s++) {
        const pt = riseAt(s / 24);
        ctx.lineTo(pt.x, pt.y);
      }
      ctx.stroke();
      ctx.setLineDash([]);

      // Tiny spacing ticks for every frame center on the sheet
      poses.forEach((pt, idx) => {
        ctx.strokeStyle = idx === i ? (isContact ? RED_PENCIL : BLUE_PENCIL) : BLUE_PENCIL_FAINT;
        ctx.lineWidth = idx === i ? 2 : 1.3;
        ctx.beginPath();
        ctx.arc(pt.cx, pt.cy, idx === i ? 4.5 : 3, 0, Math.PI * 2);
        ctx.stroke();
      });
      ctx.restore();

      // 2. Ground plane + sketchy pencil floor hatching
      ctx.save();
      ctx.strokeStyle = INK;
      ctx.lineCap = "round";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(32, GROUND_Y);
      ctx.lineTo(w - 32, GROUND_Y);
      ctx.stroke();
      // Subtle second hand-drawn pass
      ctx.strokeStyle = GRAPHITE_MID;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(34, GROUND_Y + 2.5);
      ctx.lineTo(w - 36, GROUND_Y + 1.5);
      ctx.stroke();
      // Ground shadow strip diagonal hatching
      ctx.strokeStyle = "rgba(38, 49, 44, 0.14)";
      ctx.lineWidth = 1.2;
      for (let hx = 40; hx < w - 36; hx += 12) {
        const len = 10 + hash01(hx * 0.37) * 6;
        ctx.beginPath();
        ctx.moveTo(hx, GROUND_Y + 2);
        ctx.lineTo(hx - len * 0.85, GROUND_Y + len);
        ctx.stroke();
      }
      ctx.restore();

      // 3. Cast ground shadow directly beneath the ball
      ctx.save();
      ctx.fillStyle = `rgba(38, 49, 44, ${p.shadowA})`;
      ctx.beginPath();
      ctx.ellipse(p.cx, GROUND_Y + 3, p.shadowW, isContact ? 6.5 : 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      // Crisp hatched strokes inside shadow on contact
      if (p.shadowW > 24) {
        ctx.strokeStyle = `rgba(38, 49, 44, ${Math.min(0.42, p.shadowA)})`;
        ctx.lineWidth = 1.3;
        for (let sx = -p.shadowW + 8; sx <= p.shadowW - 8; sx += 9) {
          ctx.beginPath();
          ctx.moveTo(p.cx + sx, GROUND_Y + 1);
          ctx.lineTo(p.cx + sx - 4, GROUND_Y + (isContact ? 8 : 5.5));
          ctx.stroke();
        }
      }
      ctx.restore();

      // 4. Motion streaks / impact bursts / dust puffs
      ctx.save();
      ctx.lineCap = "round";
      if (p.mode === "fall") {
        // Tapered speed lines trailing upward behind the falling ball
        ctx.strokeStyle = GRAPHITE_MID;
        for (let k = -1; k <= 1; k++) {
          const offset = k * (p.rx * 0.72);
          const len = i === 2 ? 42 - Math.abs(k) * 10 : 28 - Math.abs(k) * 7;
          const baseAngle = p.rot - Math.PI / 2;
          const ox = p.cx + Math.cos(baseAngle) * (p.ry + 6) + Math.cos(p.rot) * offset;
          const oy = p.cy + Math.sin(baseAngle) * (p.ry + 6) + Math.sin(p.rot) * offset;
          ctx.lineWidth = k === 0 ? 2.4 : 1.7;
          ctx.beginPath();
          ctx.moveTo(ox, oy);
          ctx.lineTo(ox + Math.cos(baseAngle) * len, oy + Math.sin(baseAngle) * len);
          ctx.stroke();
        }
      } else if (p.mode === "rebound") {
        // Speed lines trailing downward back toward the impact point
        ctx.strokeStyle = GRAPHITE_MID;
        for (let k = -1; k <= 1; k++) {
          const offset = k * (p.rx * 0.7);
          const len = 36 - Math.abs(k) * 8;
          const baseAngle = p.rot + Math.PI / 2;
          const ox = p.cx + Math.cos(baseAngle) * (p.ry + 6) + Math.cos(p.rot) * offset;
          const oy = p.cy + Math.sin(baseAngle) * (p.ry + 6) + Math.sin(p.rot) * offset;
          ctx.lineWidth = k === 0 ? 2.4 : 1.7;
          ctx.beginPath();
          ctx.moveTo(ox, oy);
          ctx.lineTo(ox + Math.cos(baseAngle) * len, oy + Math.sin(baseAngle) * len);
          ctx.stroke();
        }
      } else if (p.mode === "drop" || p.mode === "apex") {
        // Soft curved hang-time motion arc
        ctx.strokeStyle = GRAPHITE_LIGHT;
        ctx.lineWidth = 2;
        ctx.beginPath();
        if (p.mode === "drop") {
          ctx.arc(p.cx + 12, p.cy + 14, p.rx + 18, Math.PI * 1.05, Math.PI * 1.52);
        } else {
          ctx.arc(p.cx - 8, p.cy + 16, p.rx + 18, Math.PI * 1.48, Math.PI * 1.92);
        }
        ctx.stroke();
      } else if (p.mode === "impact") {
        // Red-accented impact burst lines & playful pencil dust puffs
        ctx.strokeStyle = RED_PENCIL;
        ctx.lineWidth = 2.6;
        const rays: [number, number, number, number][] = [
          [p.cx - p.rx - 28, p.cy + 8, p.cx - p.rx - 10, p.cy + 13],
          [p.cx - p.rx - 22, p.cy - 12, p.cx - p.rx - 8, p.cy - 4],
          [p.cx + p.rx + 10, p.cy + 13, p.cx + p.rx + 28, p.cy + 8],
          [p.cx + p.rx + 8, p.cy - 4, p.cx + p.rx + 22, p.cy - 12],
        ];
        for (const [x1, y1, x2, y2] of rays) {
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
        // Subtle red squash emphasis chevron above the ball
        ctx.strokeStyle = RED_PENCIL;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(p.cx, p.cy - p.ry - 26);
        ctx.lineTo(p.cx, p.cy - p.ry - 8);
        ctx.moveTo(p.cx - 8, p.cy - p.ry - 16);
        ctx.lineTo(p.cx, p.cy - p.ry - 8);
        ctx.lineTo(p.cx + 8, p.cy - p.ry - 16);
        ctx.stroke();
        // Little dust puffs curling left & right along the floor
        ctx.strokeStyle = GRAPHITE_MID;
        ctx.lineWidth = 1.9;
        for (const dir of [-1, 1]) {
          const dx = p.cx + dir * (p.rx + 22);
          ctx.beginPath();
          ctx.arc(dx, GROUND_Y - 7, 7, dir < 0 ? Math.PI * 0.45 : Math.PI * 0.05, dir < 0 ? Math.PI * 1.45 : Math.PI * 1.05);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(dx + dir * 13, GROUND_Y - 4, 4.5, Math.PI * 0.9, Math.PI * 2.05);
          ctx.stroke();
        }
      }
      ctx.restore();

      // 5. The ball itself: paper fill, rotating stripe band, hatching shadow, sketchy double contour
      ctx.save();
      ctx.translate(p.cx, p.cy);
      ctx.rotate(p.rot);

      // Clean silhouette clip & bright fill
      ctx.beginPath();
      ctx.ellipse(0, 0, p.rx, p.ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = isContact ? "#fff8f6" : "#fcfbf7";
      ctx.fill();

      ctx.save();
      ctx.clip();

      // Bold curved equator stripe band that visibly spins across frames
      const bandColor = isContact ? RED_PENCIL : "#35514a";
      const bandTilt = Math.sin(p.spin) * (p.rx * 0.42);
      const bandShift = Math.cos(p.spin) * (p.ry * 0.25);
      ctx.fillStyle = isContact ? "rgba(201, 52, 42, 0.22)" : "rgba(53, 81, 74, 0.14)";
      ctx.beginPath();
      ctx.moveTo(-p.rx - 10, bandShift - 11 + bandTilt * 0.35);
      ctx.quadraticCurveTo(0, bandShift + 8 - bandTilt * 0.4, p.rx + 10, bandShift - 11 - bandTilt * 0.35);
      ctx.lineTo(p.rx + 10, bandShift + 11 - bandTilt * 0.35);
      ctx.quadraticCurveTo(0, bandShift + 30 - bandTilt * 0.4, -p.rx - 10, bandShift + 11 + bandTilt * 0.35);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = bandColor;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-p.rx - 6, bandShift - 11 + bandTilt * 0.35);
      ctx.quadraticCurveTo(0, bandShift + 8 - bandTilt * 0.4, p.rx + 6, bandShift - 11 - bandTilt * 0.35);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-p.rx - 6, bandShift + 11 + bandTilt * 0.35);
      ctx.quadraticCurveTo(0, bandShift + 30 - bandTilt * 0.4, p.rx + 6, bandShift + 11 - bandTilt * 0.35);
      ctx.stroke();

      // Small circular panel mark that rotates across the ball to sell the spin
      const dotX = Math.sin(p.spin + 0.5) * (p.rx * 0.55);
      const dotY = -Math.cos(p.spin + 0.5) * (p.ry * 0.38);
      ctx.fillStyle = isContact ? RED_PENCIL : INK;
      ctx.beginPath();
      ctx.ellipse(dotX, dotY, 6, 4.8, 0.25, 0, Math.PI * 2);
      ctx.fill();

      // Diagonal graphite cross-hatch shading crescent on lower-right
      ctx.strokeStyle = isContact ? RED_PENCIL_SOFT : "rgba(38, 49, 44, 0.22)";
      ctx.lineWidth = 1.6;
      for (let d = -p.rx; d <= p.rx + p.ry; d += 7) {
        const x1 = d * 0.65 + p.rx * 0.15;
        const y1 = p.ry * 0.1;
        ctx.beginPath();
        ctx.moveTo(x1, y1 + p.ry);
        ctx.lineTo(x1 + 26, y1 - 12);
        ctx.stroke();
      }
      // Subtle lower-right core shadow tint
      ctx.fillStyle = isContact ? "rgba(201, 52, 42, 0.08)" : "rgba(38, 49, 44, 0.07)";
      ctx.beginPath();
      ctx.ellipse(p.rx * 0.28, p.ry * 0.34, p.rx * 0.95, p.ry * 0.85, -0.2, 0, Math.PI * 2);
      ctx.fill();

      // Upper-left specular highlight oval
      ctx.fillStyle = PAPER;
      ctx.beginPath();
      ctx.ellipse(-p.rx * 0.34, -p.ry * 0.36, p.rx * 0.24, p.ry * 0.13, -0.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Rough double-stroke pencil contour
      ctx.strokeStyle = isContact ? RED_PENCIL : INK;
      ctx.lineWidth = isContact ? 3.8 : 3.4;
      ctx.beginPath();
      ctx.ellipse(0, 0, p.rx, p.ry, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = isContact ? "rgba(201, 52, 42, 0.35)" : "rgba(38, 49, 44, 0.35)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(1.5, -1.2, p.rx + 1.2, p.ry + 0.8, 0.03, 0, Math.PI * 2);
      ctx.stroke();

      ctx.restore();
    }),
  }));
}

/** The blink: four expressive hand-drawn character eye pencil-test poses —
 *  open, half-closed, closed (with brow dip), half-open — on peg-bar paper
 *  with non-photo blue construction lines. */
function blinkFrames(): BenchFrame[] {
  const states: {
    openness: number; // 1 = open, 0 = closed
    browDrop: number;
    cheekLift: number;
    hold: number;
    isKey: boolean;
  }[] = [
    { openness: 1.0, browDrop: 0, cheekLift: 0, hold: 650, isKey: true },
    { openness: 0.44, browDrop: 8, cheekLift: 3, hold: 60, isKey: false },
    { openness: 0.0, browDrop: 18, cheekLift: 7, hold: 110, isKey: true },
    { openness: 0.6, browDrop: 6, cheekLift: 2, hold: 70, isKey: false },
  ];

  return states.map((st, i) => ({
    id: `blink-${i}`,
    name: `blink ${i + 1}`,
    hold: st.hold,
    canvas: paperCanvas(EX_W, EX_H, (ctx, w, h) => {
      drawAnimationSheet(ctx, w, h, i + 1, states.length, st.isKey && i === 2);

      const cx = 258;
      const cy = 236;
      const rx = 104;
      const maxRy = 58;
      const isClosed = st.openness <= 0.02;

      // 1. Subtle non-photo blue animator construction lines (face context)
      ctx.save();
      ctx.strokeStyle = BLUE_PENCIL_FAINT;
      ctx.lineWidth = 1.6;
      // Eye-line guide
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(54, cy + 6);
      ctx.lineTo(w - 54, cy + 6);
      ctx.stroke();
      // Face vertical centerline hint on the nose side
      ctx.beginPath();
      ctx.moveTo(92, 68);
      ctx.quadraticCurveTo(84, 224, 96, 392);
      ctx.stroke();
      ctx.setLineDash([]);
      // Soft blue cheek/socket curve
      ctx.beginPath();
      ctx.arc(cx - 8, cy + 12, 134, Math.PI * 0.2, Math.PI * 0.85);
      ctx.stroke();
      ctx.restore();

      // 2. Light character context: nose bridge, soft hair wisps, delicate cheek hatch
      ctx.save();
      ctx.lineCap = "round";
      ctx.strokeStyle = GRAPHITE_LIGHT;
      ctx.lineWidth = 2.2;
      // Nose bridge hint on left
      ctx.beginPath();
      ctx.moveTo(112, cy - 30);
      ctx.quadraticCurveTo(96, cy + 48, 114, cy + 114);
      ctx.stroke();
      // Subtle hair strand framing the upper-right temple
      ctx.strokeStyle = "rgba(38, 49, 44, 0.22)";
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(418, 86);
      ctx.quadraticCurveTo(446, 178, 434, 286);
      ctx.stroke();
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(398, 92);
      ctx.quadraticCurveTo(432, 166, 422, 232);
      ctx.stroke();
      // Soft cheek blush hatching lines beneath outer eye
      ctx.strokeStyle = RED_PENCIL_SOFT;
      ctx.lineWidth = 1.7;
      for (let k = 0; k < 4; k++) {
        const bx = cx + 68 + k * 14;
        const by = cy + 78 - st.cheekLift;
        ctx.beginPath();
        ctx.moveTo(bx, by + 12);
        ctx.lineTo(bx + 7, by - 4);
        ctx.stroke();
      }
      ctx.restore();

      // 3. Expressive hand-drawn eyebrow (follows blink weight!)
      ctx.save();
      ctx.strokeStyle = INK;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      const by0 = cy - 96 + st.browDrop;
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.moveTo(cx - rx - 8, by0 + 16);
      ctx.quadraticCurveTo(cx - 12, by0 - 26 + st.browDrop * 0.35, cx + rx + 26, by0 + 12);
      ctx.quadraticCurveTo(cx - 8, by0 - 10 + st.browDrop * 0.35, cx - rx - 8, by0 + 28);
      ctx.closePath();
      ctx.fill();
      // Delicate pencil grain stroke above brow
      ctx.strokeStyle = GRAPHITE_MID;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx - rx + 6, by0 + 8);
      ctx.quadraticCurveTo(cx - 10, by0 - 29 + st.browDrop * 0.35, cx + rx + 12, by0 + 2);
      ctx.stroke();
      ctx.restore();

      // 4. The eye itself
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      const upperPeakY = cy - maxRy * (st.openness * 1.15 - 0.14);
      const lowerDipY = cy + 44 - st.cheekLift * 1.4;
      const innerX = cx - rx;
      const outerX = cx + rx;
      const innerY = cy + 12;
      const outerY = cy + 2 + (isClosed ? 6 : 0);

      if (isClosed) {
        // Eyelid fold crease gently hovering above the closed lid
        ctx.strokeStyle = GRAPHITE_MID;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(innerX + 14, innerY - 22);
        ctx.quadraticCurveTo(cx + 4, cy + 4, outerX - 18, outerY - 20);
        ctx.stroke();

        // Main closed lash sweep (emphasized with subtle vermilion key-frame accent)
        ctx.strokeStyle = INK;
        ctx.lineWidth = 6.2;
        ctx.beginPath();
        ctx.moveTo(innerX - 2, innerY - 2);
        ctx.quadraticCurveTo(cx + 6, cy + 44, outerX + 6, outerY + 2);
        ctx.stroke();

        // Downward-swept tapered eyelashes
        const lashes: [number, number, number, number][] = [
          [cx + 38, cy + 20, cx + 58, cy + 40],
          [cx + 66, cy + 18, cx + 92, cy + 36],
          [cx + 88, cy + 13, cx + 120, cy + 26],
          [cx + 100, cy + 8, cx + 126, cy + 10],
        ];
        ctx.lineWidth = 3.2;
        for (const [x1, y1, x2, y2] of lashes) {
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
        // Gentle soft squint arc under outer corner
        ctx.strokeStyle = GRAPHITE_LIGHT;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(cx + 46, cy + 48);
        ctx.quadraticCurveTo(cx + 86, cy + 52, cx + 114, cy + 40);
        ctx.stroke();
        // Tiny red animator key mark beside the closed lid
        ctx.strokeStyle = RED_PENCIL;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx, cy - 30);
        ctx.lineTo(cx, cy - 8);
        ctx.moveTo(cx - 7, cy - 16);
        ctx.lineTo(cx, cy - 8);
        ctx.lineTo(cx + 7, cy - 16);
        ctx.stroke();
        ctx.restore();
        return;
      }

      // Open / half-open eye clip region
      ctx.beginPath();
      ctx.moveTo(innerX, innerY);
      ctx.quadraticCurveTo(cx, upperPeakY - 12, outerX, outerY);
      ctx.quadraticCurveTo(cx + 6, lowerDipY, innerX, innerY);
      ctx.closePath();

      // Sclera fill (paper white)
      ctx.fillStyle = PAPER;
      ctx.fill();

      // Clip interior for iris, pupil, lid shadow & catchlights
      ctx.save();
      ctx.clip();

      // Detailed iris
      const irisCx = cx + 2;
      const irisCy = cy + 4 + (1 - st.openness) * 6;
      const irisR = 45;

      // Subtle shaded iris fill
      const irisGrad = ctx.createRadialGradient(irisCx, irisCy - 6, 8, irisCx, irisCy, irisR);
      irisGrad.addColorStop(0, "#5c756d");
      irisGrad.addColorStop(0.65, "#35514a");
      irisGrad.addColorStop(1, "#26312c");
      ctx.fillStyle = irisGrad;
      ctx.beginPath();
      ctx.arc(irisCx, irisCy, irisR, 0, Math.PI * 2);
      ctx.fill();

      // Radiating iris pencil texture spokes
      ctx.strokeStyle = "rgba(255, 253, 248, 0.24)";
      ctx.lineWidth = 1.6;
      for (let a = 0; a < 18; a++) {
        const ang = (a / 18) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(irisCx + Math.cos(ang) * 20, irisCy + Math.sin(ang) * 20);
        ctx.lineTo(irisCx + Math.cos(ang) * (irisR - 4), irisCy + Math.sin(ang) * (irisR - 4));
        ctx.stroke();
      }

      // Deep pupil
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(irisCx, irisCy, 19, 0, Math.PI * 2);
      ctx.fill();

      // Crisp upper-left & small lower-right catchlights (bring eye to life!)
      ctx.fillStyle = PAPER;
      ctx.beginPath();
      ctx.arc(irisCx - 16, irisCy - 14, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(irisCx + 15, irisCy + 14, 4.5, 0, Math.PI * 2);
      ctx.fill();

      // Soft cast shadow right beneath upper eyelid
      ctx.strokeStyle = "rgba(38, 49, 44, 0.22)";
      ctx.lineWidth = 16;
      ctx.beginPath();
      ctx.moveTo(innerX - 8, innerY);
      ctx.quadraticCurveTo(cx, upperPeakY - 12, outerX + 8, outerY);
      ctx.stroke();

      ctx.restore(); // end clip

      // Lower eyelid contour
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(innerX + 2, innerY + 1);
      ctx.quadraticCurveTo(cx + 6, lowerDipY, outerX - 2, outerY + 1);
      ctx.stroke();

      // Bold tapered upper eyelid lash line
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.moveTo(innerX - 3, innerY + 2);
      ctx.quadraticCurveTo(cx, upperPeakY - 19, outerX + 8, outerY - 2);
      ctx.quadraticCurveTo(cx, upperPeakY - 5, innerX + 2, innerY + 5);
      ctx.closePath();
      ctx.fill();

      // Delicate upper eyelid crease line
      ctx.strokeStyle = GRAPHITE_MID;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(innerX + 12, innerY - 16 - st.openness * 8);
      ctx.quadraticCurveTo(cx, upperPeakY - 34, outerX - 10, outerY - 18 - st.openness * 6);
      ctx.stroke();

      // Expressive fanned outer eyelashes (stay lively across open & half-open frames)
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3.2;
      const lashAnchors = [0.64, 0.78, 0.9, 1.0];
      lashAnchors.forEach((t, idx) => {
        const lx = innerX + (outerX - innerX) * t;
        const ly = (1 - t) * (1 - t) * innerY + 2 * (1 - t) * t * (upperPeakY - 14) + t * t * outerY;
        const len = 18 + idx * 5;
        const angle = -0.82 + idx * 0.24 + (1 - st.openness) * 0.38;
        ctx.beginPath();
        ctx.moveTo(lx, ly);
        ctx.lineTo(lx + Math.cos(angle) * len, ly + Math.sin(angle) * len);
        ctx.stroke();
      });

      ctx.restore();
    }),
  }));
}

/** Scanline flood fill with a per-channel tolerance. */
function floodFill(canvas: HTMLCanvasElement, x0: number, y0: number, rgb: [number, number, number], tol = 48): void {
  const w = canvas.width;
  const h = canvas.height;
  const x = Math.floor(x0);
  const y = Math.floor(y0);
  if (x < 0 || y < 0 || x >= w || y >= h) return;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return;
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const start = (y * w + x) * 4;
  const r0 = d[start];
  const g0 = d[start + 1];
  const b0 = d[start + 2];
  const [fr, fg, fb] = rgb;
  if (Math.abs(r0 - fr) + Math.abs(g0 - fg) + Math.abs(b0 - fb) < 12) return;
  const match = (i: number) => Math.abs(d[i] - r0) <= tol && Math.abs(d[i + 1] - g0) <= tol && Math.abs(d[i + 2] - b0) <= tol;
  const paint = (i: number) => {
    d[i] = fr;
    d[i + 1] = fg;
    d[i + 2] = fb;
    d[i + 3] = 255;
  };
  const seen = new Uint8Array(w * h);
  const stack: number[] = [x, y];
  while (stack.length > 0) {
    const sy = stack.pop() as number;
    const sx = stack.pop() as number;
    let left = sx;
    let right = sx;
    const row = sy * w;
    while (left > 0 && !seen[row + left - 1] && match((row + left - 1) * 4)) left -= 1;
    while (right < w - 1 && !seen[row + right + 1] && match((row + right + 1) * 4)) right += 1;
    for (let px = left; px <= right; px += 1) {
      const idx = row + px;
      if (seen[idx]) continue;
      seen[idx] = 1;
      paint(idx * 4);
      if (sy > 0 && !seen[idx - w] && match((idx - w) * 4)) stack.push(px, sy - 1);
      if (sy < h - 1 && !seen[idx + w] && match((idx + w) * 4)) stack.push(px, sy + 1);
    }
  }
  ctx.putImageData(img, 0, 0);
}

export default function PencilTestBench({ t }: { t: UiStrings }) {
  const [frames, setFrames] = useState<BenchFrame[]>([]);
  const [selected, setSelected] = useState(0);
  const displayedIndex = useRef(0);
  const [playing, setPlaying] = useState(false);
  const [example, setExample] = useState<ExampleId>("none");
  const [source, setSource] = useState<"none" | "example" | "files">("none");
  const [tool, setTool] = useState<ToolName>("pen");
  const [brush, setBrush] = useState(6);
  const [runState, setRunState] = useState<RunState>("idle");
  const [notice, setNotice] = useState<{ tone: "error" | "info"; text: string } | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [stage, setStage] = useState({ w: EX_W, h: EX_H });
  const [dropOver, setDropOver] = useState(false);

  const framesRef = useRef(frames);
  framesRef.current = frames;
  const sourceRef = useRef(source);
  sourceRef.current = source;
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const playingRef = useRef(playing);
  playingRef.current = playing;
  const stageRef = useRef(stage);
  stageRef.current = stage;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const holdRef = useRef<HTMLInputElement | null>(null);
  const brushRef = useRef<HTMLInputElement | null>(null);
  const thumbRefs = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const thumbBtnRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const seqRef = useRef(0);
  const dragIndexRef = useRef<number | null>(null);
  const drawingRef = useRef(false);
  const lastPtRef = useRef<{ x: number; y: number } | null>(null);

  const hasFrames = frames.length > 0;
  const totalMs = frames.reduce((a, f) => a + f.hold, 0);
  const seconds = (totalMs / 1000).toFixed(2);
  const selectedFrame = frames[Math.min(selected, Math.max(frames.length - 1, 0))];
  const isBounce = source === "example" && example === "bounce" && frames.some((f) => f.contact);

  /** Stage size follows the first frame: its own size, longest edge capped. */
  useEffect(() => {
    const first = frames[0];
    if (!first) {
      setStage({ w: EX_W, h: EX_H });
      return;
    }
    const long = Math.max(first.canvas.width, first.canvas.height);
    const k = long > MAX_EDGE ? MAX_EDGE / long : 1;
    setStage({ w: Math.max(2, Math.round(first.canvas.width * k)), h: Math.max(2, Math.round(first.canvas.height * k)) });
  }, [frames]);

  /** Thumbnails redraw whenever the frames change. */
  useEffect(() => {
    for (const f of frames) {
      const el = thumbRefs.current.get(f.id);
      if (el) drawLetterbox(el, f.canvas);
    }
  }, [frames]);

  // Playback paints the canvas and moves the strip highlight in lockstep
  // directly via refs so frames animate smoothly with zero extra re-renders.
  useLayoutEffect(() => {
    const cv = canvasRef.current;
    if (!cv || !frames.length) return;
    const syncHighlight = (activeIndex: number) => {
      frames.forEach((f, idx) => {
        const btn = thumbBtnRefs.current.get(f.id);
        if (!btn) return;
        const active = idx === activeIndex;
        btn.classList.toggle("sel", active);
        btn.setAttribute("aria-pressed", String(active));
      });
    };
    const paint = (index: number) => {
      drawLetterbox(cv, frames[index].canvas);
      displayedIndex.current = index;
      syncHighlight(index);
    };
    const start = Math.min(selected, frames.length - 1);
    paint(start);
    if (!playing) return;

    const total = frames.reduce((sum, f) => sum + f.hold, 0);
    const started = performance.now();
    let raf: number;
    const step = (now: number) => {
      let elapsed = Math.max(0, now - started) % total;
      let index = start;
      while (elapsed >= frames[index].hold) {
        elapsed -= frames[index].hold;
        index = (index + 1) % frames.length;
      }
      if (index !== displayedIndex.current) paint(index);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, selected, frames, stage]);

  const pause = () => {
    setSelected(displayedIndex.current);
    setPlaying(false);
    return displayedIndex.current;
  };

  /** Keep the number fields in step with the selection and its values. */
  useEffect(() => {
    if (holdRef.current && selectedFrame) holdRef.current.value = String(selectedFrame.hold);
  }, [selectedFrame]);
  useEffect(() => {
    if (brushRef.current) brushRef.current.value = String(brush);
  }, [brush]);

  const loadExample = useCallback((kind: "bounce" | "blink") => {
    const next = kind === "bounce" ? bounceFrames() : blinkFrames();
    setFrames(next);
    setSelected(0);
    displayedIndex.current = 0;
    setSource("example");
    setExample(kind);
    setStage({ w: EX_W, h: EX_H });
    setRunState("success");
    setNotice(null);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setPlaying(!reduce);
  }, []);

  /** The bench arrives with the bounce example loaded and playing. */
  useEffect(() => {
    loadExample("bounce");
  }, [loadExample]);

  const clearBench = useCallback(() => {
    setFrames([]);
    setSelected(0);
    displayedIndex.current = 0;
    setPlaying(false);
    setSource("none");
    setExample("none");
    setRunState("idle");
    setNotice(null);
  }, []);

  const chooseExample = (value: ExampleId) => {
    if (value === "none") {
      if (sourceRef.current === "example") clearBench();
      else setExample("none");
      return;
    }
    loadExample(value);
  };

  const importFiles = async (list: FileList | File[]) => {
    const all = Array.from(list);
    const images = all.filter((f) => /^image\/(png|jpeg|webp)$/.test(f.type) || /\.(png|jpe?g|webp)$/i.test(f.name));
    if (all.length > 0 && images.length === 0) {
      setNotice({ tone: "error", text: t.errorNoImages });
      return;
    }
    const replace = sourceRef.current === "example";
    const room = MAX_FRAMES - (replace ? 0 : framesRef.current.length);
    if (images.length > room) {
      setNotice({ tone: "error", text: formatMessage(t.errorTooMany, { n: images.length }) });
      return;
    }
    if (images.length === 0) return;
    setRunState("working");
    setNotice(null);
    const added: BenchFrame[] = [];
    const failed: string[] = [];
    for (const file of images) {
      try {
        const bmp = await createImageBitmap(file);
        const long = Math.max(bmp.width, bmp.height);
        const k = long > MAX_EDGE ? MAX_EDGE / long : 1;
        const w = Math.max(2, Math.round(bmp.width * k));
        const h = Math.max(2, Math.round(bmp.height * k));
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        const ctx = c.getContext("2d");
        if (ctx) {
          ctx.fillStyle = PAPER;
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(bmp, 0, 0, w, h);
        }
        bmp.close();
        seqRef.current += 1;
        added.push({ id: `file-${seqRef.current}`, name: file.name, hold: 100, canvas: c });
      } catch {
        failed.push(file.name);
      }
    }
    if (added.length === 0) {
      setRunState(framesRef.current.length > 0 ? "success" : "error");
      setNotice({
        tone: "error",
        text: failed.length === 1 ? formatMessage(t.errorDecodeOne, { name: failed[0] }) : formatMessage(t.errorDecodeSome, { n: failed.length, names: failed.slice(0, 3).join(", ") }),
      });
      return;
    }
    const previous = framesRef.current;
    const next = replace ? added : [...previous, ...added];
    setFrames(next);
    setSelected(replace ? 0 : Math.min(selectedRef.current, next.length - 1));
    setSource("files");
    setExample("none");
    setRunState("success");
    if (replace) setPlaying(true);
    setNotice({
      tone: "info",
      text: failed.length > 0
        ? formatMessage(t.errorDecodeSome, { n: failed.length, names: failed.slice(0, 3).join(", ") })
        : replace
          ? formatMessage(t.replacedExample, {})
          : formatMessage(t.imported, { n: added.length }),
    });
  };

  /** Move frame i to position j (drag, or Arrow keys on a focused thumb). */
  const moveFrame = (i: number, j: number) => {
    setFrames((fs) => {
      if (j < 0 || j >= fs.length) return fs;
      const next = fs.slice();
      const [item] = next.splice(i, 1);
      next.splice(j, 0, item);
      return next;
    });
    setSelected(j);
  };

  const setHold = (raw: string) => {
    const v = Number(raw);
    if (!Number.isFinite(v)) return;
    const clamped = Math.min(HOLD_MAX, Math.max(HOLD_MIN, Math.round(v / 10) * 10));
    const i = selectedRef.current;
    setFrames((fs) => fs.map((f, fi) => (fi === i ? { ...f, hold: clamped } : f)));
  };

  const setBrushSize = (raw: string) => {
    const v = Number(raw);
    if (!Number.isFinite(v)) return;
    setBrush(Math.min(BRUSH_MAX, Math.max(BRUSH_MIN, Math.round(v))));
  };

  /** Map a pointer event on the display canvas to stage coordinates. */
  const stagePoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cv = canvasRef.current;
    if (!cv) return { x: 0, y: 0 };
    const r = cv.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) * (cv.width / Math.max(r.width, 1)),
      y: (e.clientY - r.top) * (cv.height / Math.max(r.height, 1)),
    };
  };

  const frameRect = (f: BenchFrame, W: number, H: number) => {
    const s = Math.min(W / f.canvas.width, H / f.canvas.height);
    const w = f.canvas.width * s;
    const h = f.canvas.height * s;
    return { x: (W - w) / 2, y: (H - h) / 2, w, h, s };
  };

  const redrawAfterEdit = (i: number) => {
    const f = framesRef.current[i];
    if (!f) return;
    const cv = canvasRef.current;
    if (cv) drawLetterbox(cv, f.canvas);
    const th = thumbRefs.current.get(f.id);
    if (th) drawLetterbox(th, f.canvas);
  };

  const strokeSegment = (f: BenchFrame, a: { x: number; y: number }, b: { x: number; y: number }) => {
    const { w: W, h: H } = stageRef.current;
    const r = frameRect(f, W, H);
    const fx = (px: number) => (px - r.x) / r.s;
    const fy = (py: number) => (py - r.y) / r.s;
    const ctx = f.canvas.getContext("2d");
    if (!ctx) return;
    ctx.save();
    ctx.strokeStyle = tool === "eraser" ? PAPER : INK;
    ctx.lineWidth = Math.max(1, brush / r.s);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(fx(a.x), fy(a.y));
    ctx.lineTo(fx(b.x), fy(b.y));
    ctx.stroke();
    ctx.restore();
  };

  const onCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (framesRef.current.length === 0) return;
    const i = playingRef.current ? pause() : selectedRef.current;
    const f = framesRef.current[i];
    if (!f) return;
    const { w: W, h: H } = stageRef.current;
    const p = stagePoint(e);
    const r = frameRect(f, W, H);
    if (p.x < r.x || p.y < r.y || p.x > r.x + r.w || p.y > r.y + r.h) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    lastPtRef.current = p;
    if (tool === "fill") {
      const fx = Math.floor((p.x - r.x) / r.s);
      const fy = Math.floor((p.y - r.y) / r.s);
      floodFill(f.canvas, fx, fy, [255, 255, 255]);
      redrawAfterEdit(i);
      drawingRef.current = false;
      lastPtRef.current = null;
    } else {
      strokeSegment(f, p, p);
      redrawAfterEdit(i);
    }
  };

  const onCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || tool === "fill") return;
    const i = selectedRef.current;
    const f = framesRef.current[i];
    if (!f || !lastPtRef.current) return;
    const p = stagePoint(e);
    strokeSegment(f, lastPtRef.current, p);
    lastPtRef.current = p;
    const cv = canvasRef.current;
    if (cv) drawLetterbox(cv, f.canvas);
  };

  const onCanvasPointerUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    lastPtRef.current = null;
    redrawAfterEdit(selectedRef.current);
  };

  /** Encode the loop locally with gifenc and hand over the file. */
  const downloadGif = async () => {
    const fs = framesRef.current;
    if (fs.length === 0) {
      setNotice({ tone: "error", text: t.downloadHint });
      return;
    }
    const { w, h } = stageRef.current;
    setRunState("working");
    setProgress({ done: 0, total: fs.length });
    await new Promise((r) => setTimeout(r, 30));
    try {
      const gif = GIFEncoder();
      const cv = document.createElement("canvas");
      cv.width = w;
      cv.height = h;
      const ctx = cv.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("canvas");
      for (let i = 0; i < fs.length; i += 1) {
        drawLetterbox(cv, fs[i].canvas);
        const { data } = ctx.getImageData(0, 0, w, h);
        const palette = quantize(data, 256);
        const index = applyPalette(data, palette);
        gif.writeFrame(index, w, h, { palette, delay: fs[i].hold });
        setProgress({ done: i + 1, total: fs.length });
        await new Promise((r) => setTimeout(r, 0));
      }
      gif.finish();
      const bytes = gif.bytes();
      const blob = new Blob([bytes as BlobPart], { type: "image/gif" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "paperpop-pencil-test.gif";
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch {
      setRunState("error");
      setNotice({ tone: "error", text: t.downloadHint });
      setProgress(null);
      return;
    }
    setProgress(null);
    setRunState("success");
  };


  return (
    <section
      id="tool"
      className="ss-tool pp-bench"
      aria-label={t.benchLabel}
      data-capability="pencil-test"
      data-operation="render"
      data-state={runState}
      aria-busy={runState === "working" || undefined}
    >
      {/* Import row: example select + the file picker */}
      <div className="ss-tool-part pp-importrow">
        <label className="pp-field-inline pp-example">
          <span className="pp-lab">{t.exampleLabel}</span>
          <select
            className="pp-select"
            data-tool-input="example"
            value={example}
            onChange={(e) => chooseExample(e.currentTarget.value as ExampleId)}
          >
            <option value="none">{t.exampleNone}</option>
            <option value="bounce">{t.exampleBounce}</option>
            <option value="blink">{t.exampleBlink}</option>
          </select>
        </label>
        <label
          className={`pp-import${dropOver ? " over" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDropOver(true);
          }}
          onDragLeave={() => setDropOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDropOver(false);
            void importFiles(e.dataTransfer.files);
          }}
        >
          <span className="pp-import-main">
            <span className="pp-lab">{t.importLabel}</span>
            <span className="pp-import-hint">{t.importHint}</span>
          </span>
          <span className="pp-choose">{t.chooseFiles}</span>
          <input
            type="file"
            multiple
            accept="image/png,image/jpeg,image/webp"
            data-tool-input="source"
            onChange={(e) => {
              if (e.currentTarget.files && e.currentTarget.files.length > 0) void importFiles(e.currentTarget.files);
              e.currentTarget.value = "";
            }}
          />
        </label>
      </div>

      {notice ? (
        <p className={`pp-notice ${notice.tone === "error" ? "err" : "info"}`} role={notice.tone === "error" ? "alert" : "status"}>
          {notice.text}
        </p>
      ) : null}

      <div data-tool-output className="pp-output">
        {/* Frame strip */}
        <div className="ss-tool-part">
          <div className="pp-strip" role="group" aria-label={t.framesLabel}>
            {frames.map((f, i) => (
              <button
                key={f.id}
                ref={(el) => {
                  if (el) thumbBtnRefs.current.set(f.id, el);
                  else thumbBtnRefs.current.delete(f.id);
                }}
                type="button"
                draggable
                onDragStart={() => {
                  dragIndexRef.current = i;
                }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (dragIndexRef.current !== null && dragIndexRef.current !== i) moveFrame(dragIndexRef.current, i);
                  dragIndexRef.current = null;
                }}
                className={`pp-frame${i === selected ? " sel" : ""}${f.contact ? " contact" : ""}`}
                aria-pressed={i === selected}
                aria-label={formatMessage(t.frameThumb, { n: i + 1, ms: f.hold })}
                title={f.name}
                onClick={() => {
                  setSelected(i);
                  setPlaying(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowLeft" && i > 0) {
                    moveFrame(i, i - 1);
                    e.preventDefault();
                  } else if (e.key === "ArrowRight" && i < frames.length - 1) {
                    moveFrame(i, i + 1);
                    e.preventDefault();
                  }
                }}
              >
                <span className="pp-frame-n" aria-hidden="true">
                  {i + 1}
                </span>
                <canvas
                  width={96}
                  height={84}
                  aria-hidden="true"
                  ref={(el) => {
                    if (el) thumbRefs.current.set(f.id, el);
                    else thumbRefs.current.delete(f.id);
                  }}
                />
                <span className="pp-frame-ms">
                  {f.hold} ms
                </span>
              </button>
            ))}
          </div>
          {isBounce ? <p className="pp-strip-label">{t.contactNote}</p> : null}
        </div>

        {/* Stage: canvas + touch-up column */}
        <div className="ss-tool-part">
          <div className="pp-stage">
            <canvas
              ref={canvasRef}
              className="pp-canvas"
              width={stage.w}
              height={stage.h}
              role="img"
              aria-label={t.stageLabel}
              onPointerDown={onCanvasPointerDown}
              onPointerMove={onCanvasPointerMove}
              onPointerUp={onCanvasPointerUp}
              onPointerCancel={onCanvasPointerUp}
            />
            <div className="pp-editcol">
              <div className="pp-numberfield">
                <label className="pp-lab" htmlFor="pphold">
                  {t.holdLabel}
                </label>
                <div className="pp-stepper">
                  <input
                    ref={holdRef}
                    id="pphold"
                    className="pp-number"
                    type="number"
                    min={HOLD_MIN}
                    max={HOLD_MAX}
                    step={10}
                    data-tool-input="hold-ms"
                    defaultValue={100}
                    onChange={(e) => setHold(e.currentTarget.value)}
                  />
                </div>
                <output className="pp-out" htmlFor="pphold">
                  {formatMessage(t.msValue, { v: selectedFrame?.hold ?? 0 })}
                </output>
              </div>
              <details className="pp-more">
                <summary>{t.moreOptions}</summary>
                <div className="pp-more-body">
                  <label className="pp-field-inline">
                    <span className="pp-lab">{t.touchUpLabel}</span>
                    <select
                      className="pp-select"
                      data-tool-input="pptool"
                      value={tool}
                      onChange={(e) => setTool(e.currentTarget.value as ToolName)}
                    >
                      <option value="pen">{t.pen}</option>
                      <option value="eraser">{t.eraser}</option>
                      <option value="fill">{t.fill}</option>
                    </select>
                    <span className="pp-field-hint">{t.touchUpHint}</span>
                  </label>
                  <div className="pp-numberfield">
                    <label className="pp-lab" htmlFor="ppsize">
                      {t.brushLabel}
                    </label>
                    <input
                      ref={brushRef}
                      id="ppsize"
                      className="pp-number"
                      type="range"
                      min={BRUSH_MIN}
                      max={BRUSH_MAX}
                      step={1}
                      data-tool-input="ppsize"
                      defaultValue={6}
                      onChange={(e) => setBrushSize(e.currentTarget.value)}
                    />
                    <output className="pp-out" htmlFor="ppsize">
                      {formatMessage(t.pxValue, { v: brush })}
                    </output>
                  </div>
                </div>
              </details>
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="ss-tool-part pp-actionband">
          <div className="pp-actions">
            <button
              type="button"
              className="ss-secondary pp-play"
              aria-pressed={playing}
              aria-label={playing ? t.pauseAria : t.playAria}
              onClick={() => playing ? pause() : setPlaying(true)}
              disabled={!hasFrames}
            >
              <span aria-hidden={playing}>{t.play}</span>
              <span aria-hidden={!playing}>{t.pause}</span>
            </button>
            <button
              type="button"
              className="ss-primary pp-download"
              data-shipsite-export="gif"
              aria-disabled={!hasFrames || undefined}
              aria-busy={progress ? true : undefined}
              onClick={() => {
                if (!hasFrames) {
                  setNotice({ tone: "error", text: t.downloadHint });
                  return;
                }
                void downloadGif();
              }}
            >
              {progress ? t.encodingFrame.replace("{i}", String(progress.done)).replace("{n}", String(progress.total)) : t.download}
            </button>
          </div>
          {!hasFrames ? <p className="ss-hint pp-download-hint">{t.downloadHint}</p> : null}
          {progress ? (
            <p className="pp-progressline">
              <progress role="progressbar" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.done} value={progress.done} max={progress.total} />
              <span>{formatMessage(t.encodingFrame, { i: progress.done, n: progress.total })}</span>
            </p>
          ) : null}
          {hasFrames ? (
            <p className="pp-note">{formatMessage(t.framesSummary, { n: frames.length, s: seconds })}</p>
          ) : null}
        </div>
      </div>
    </section>
  );
}
