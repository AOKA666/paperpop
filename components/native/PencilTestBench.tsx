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
const EX_W = 512;
const EX_H = 448;
const MAX_FRAMES = 48;
const MAX_EDGE = 1280;
const HOLD_MIN = 20;
const HOLD_MAX = 2000;
const BRUSH_MIN = 1;
const BRUSH_MAX = 30;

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

/** The bouncing ball: six poses, contact squash on frame 4 (draft drawing). */
function bounceFrames(): BenchFrame[] {
  const poses: { x: number; y: number; r?: number; rx?: number; ry?: number }[] = [
    { x: 14, y: 14, r: 10 },
    { x: 22, y: 8, r: 10 },
    { x: 30, y: 4, r: 10 },
    { x: 36, y: 46, rx: 13, ry: 8 },
    { x: 44, y: 8, r: 10 },
    { x: 52, y: 24, r: 10 },
  ];
  return poses.map((p, i) => ({
    id: `bounce-${i}`,
    name: i === 3 ? "contact" : `bounce ${i + 1}`,
    hold: 100,
    contact: i === 3,
    canvas: paperCanvas(EX_W, EX_H, (ctx, w, h) => {
      const sx = w / 64;
      const sy = h / 56;
      // Pencil rough: stroke-only ball, thin ground, motion arcs, impact lines.
      ctx.strokeStyle = INK;
      ctx.lineWidth = Math.max(1.6, 1.1 * sx);
      // thin ground line
      ctx.beginPath();
      ctx.moveTo(6 * sx, 52 * sy);
      ctx.lineTo(58 * sx, 52 * sy);
      ctx.stroke();
      const cx = p.x * sx;
      const cy = p.y * sy;
      ctx.lineWidth = Math.max(2, 1.5 * sx);
      ctx.beginPath();
      if (p.rx && p.ry) ctx.ellipse(cx, cy, p.rx * sx, p.ry * sy, 0, 0, Math.PI * 2);
      else ctx.arc(cx, cy, (p.r ?? 10) * sx, 0, Math.PI * 2);
      ctx.stroke();
      // a couple of short motion arcs above the ball on rising frames (1–2)
      if (i === 1 || i === 2) {
        ctx.lineWidth = Math.max(1.2, 0.9 * sx);
        for (let k = 0; k < 2; k++) {
          const ay = cy - ((p.r ?? 10) * sx + 8 * sx) - k * 6 * sx;
          const ax = cx - 9 * sx;
          ctx.beginPath();
          ctx.moveTo(ax, ay + 3 * sx);
          ctx.quadraticCurveTo(ax + 9 * sx, ay - 3 * sx, ax + 18 * sx, ay + 2 * sx);
          ctx.stroke();
        }
      }
      // contact: 2–3 short impact lines at the sides of the squashed ellipse
      if (i === 3) {
        ctx.lineWidth = Math.max(1.4, 1.1 * sx);
        const rx = (p.rx ?? 13) * sx;
        const ry = (p.ry ?? 8) * sy;
        const lines: [number, number, number, number][] = [
          [cx - rx - 12 * sx, cy + ry * 0.6, cx - rx - 2 * sx, cy + ry * 0.2],
          [cx + rx + 2 * sx, cy + ry * 0.2, cx + rx + 12 * sx, cy + ry * 0.6],
          [cx - rx - 10 * sx, cy + ry + 4 * sx, cx - rx - 1 * sx, cy + ry * 0.9],
        ];
        for (const [x1, y1, x2, y2] of lines) {
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
      }
    }),
  }));
}

/** The blink: four poses of one eye — open, half, closed, half. */
function blinkFrames(): BenchFrame[] {
  const rys = [10, 6, 2, 6];
  return rys.map((ry, i) => ({
    id: `blink-${i}`,
    name: `blink ${i + 1}`,
    hold: 100,
    canvas: paperCanvas(EX_W, EX_H, (ctx, w, h) => {
      const sx = w / 64;
      const cx = w / 2;
      const cy = h * 0.46;
      const rx = 10 * sx;
      const ryPx = Math.max(ry, 1.4) * sx;
      // Pencil rough: stroke-only almond eye, pupil circle, lashes; closed = one line.
      ctx.strokeStyle = INK;
      ctx.lineCap = "round";
      ctx.lineWidth = Math.max(1.6, 1.1 * sx);
      if (ry <= 2) {
        // closed eye: a single curved line
        ctx.beginPath();
        ctx.moveTo(cx - rx, cy);
        ctx.quadraticCurveTo(cx, cy + 4 * sx, cx + rx, cy);
        ctx.stroke();
        return;
      }
      ctx.beginPath();
      ctx.moveTo(cx - rx, cy);
      ctx.quadraticCurveTo(cx, cy - ry * 2, cx + rx, cy);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - rx, cy);
      ctx.quadraticCurveTo(cx, cy + ry * 2, cx + rx, cy);
      ctx.stroke();
      // small stroke circle pupil
      ctx.lineWidth = Math.max(1.4, 1 * sx);
      ctx.beginPath();
      ctx.arc(cx, cy, 3 * sx, 0, Math.PI * 2);
      ctx.stroke();
      // 2-3 short lash strokes at the outer corner
      ctx.lineWidth = Math.max(1.2, 0.9 * sx);
      const lashes: [number, number, number, number][] = [
        [cx + rx * 0.7, cy - ry * 0.9, cx + rx + 5 * sx, cy - ry - 5 * sx],
        [cx + rx * 0.9, cy - ry * 0.3, cx + rx + 6 * sx, cy - ry * 0.3 - 4 * sx],
        [cx + rx * 0.4, cy - ry * 1.4, cx + rx * 0.4 + 4 * sx, cy - ry - 6 * sx],
      ];
      for (const [x1, y1, x2, y2] of lashes) {
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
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

  // Playback paints only the canvas. The strip tracks the edit selection.
  useLayoutEffect(() => {
    const cv = canvasRef.current;
    if (!cv || !frames.length) return;
    const paint = (index: number) => {
      drawLetterbox(cv, frames[index].canvas);
      displayedIndex.current = index;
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
