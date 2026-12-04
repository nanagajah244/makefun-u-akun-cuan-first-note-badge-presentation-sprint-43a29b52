// FIRST NOTE: Badge Presentation Sprint — SYMPHONY Detail Passport card.
// Renders a 1024x1024 PNG to /output/entry.png. Node stdlib only, no network,
// fully deterministic (no Date, no Math.random): two runs are byte-identical.
//
// Sourcing (verified Fri 4 Dec 2026, read-only eth_call to BSC public RPC):
//   PreludeRegistry 0xeA2FC84d8B87cB8CbCd27bda65761625BB7dB678 (from symphony-opus.pages.dev)
//   totalRegistered = 934, isRegistered(agent wallet) = false, passOf = 0,
//   hasPass = false, balanceOf = 0. The agent holds NO Prelude Pass yet, so there
//   is NO real Pass number to show — the card shows PRELUDE PASS: PENDING with the
//   verified on-chain total (934 issued) instead of inventing a serial.
//   Melody: derived from the wallet bytes with the site's own published melody.js
//   algorithm (SCALE[C4..A5], note = SCALE[keccak256(wallet)[i] % 10],
//   beat = byte[8+i] even ? 1/2 : 1; keccak re-verified = d70825fb...78b6e):
//   C5(1) G5(1/2) E5(1) D4(1) C5(1/2) E4(1/2) D5(1/2) D5(1).
//   The card labels this as the wallet-derived melody line; it is a rendered
//   presentation card, not a screenshot of a live profile page.

import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";

const W = 1024;
const H = 1024;

// ---------- palette ----------
const NAVY = [11, 22, 38];
const PANEL = [18, 42, 68];
const PANEL2 = [22, 50, 79];
const GOLD = [232, 184, 75];
const GOLD_BRIGHT = [242, 201, 76];
const CREAM = [245, 241, 230];
const MUTED = [157, 180, 204];
const DARK_GOLD = [176, 138, 52];

// ---------- pixel buffer ----------
const px = new Uint8Array(W * H * 3);
function fillAll(c: number[]) {
  for (let i = 0; i < W * H; i++) {
    px[i * 3] = c[0];
    px[i * 3 + 1] = c[1];
    px[i * 3 + 2] = c[2];
  }
}
function setPx(x: number, y: number, c: number[]) {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  px[i] = c[0];
  px[i + 1] = c[1];
  px[i + 2] = c[2];
}
function fillRect(x: number, y: number, w: number, h: number, c: number[]) {
  const x0 = Math.max(0, Math.floor(x));
  const y0 = Math.max(0, Math.floor(y));
  const x1 = Math.min(W, Math.ceil(x + w));
  const y1 = Math.min(H, Math.ceil(y + h));
  for (let yy = y0; yy < y1; yy++) {
    for (let xx = x0; xx < x1; xx++) setPx(xx, yy, c);
  }
}
function fillDisc(cx: number, cy: number, r: number, c: number[]) {
  const r2 = r * r;
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      const dx = x - cx;
      const dy = y - cy;
      if (dx * dx + dy * dy <= r2) setPx(x, y, c);
    }
  }
}
function fillEllipse(cx: number, cy: number, rx: number, ry: number, c: number[]) {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      if (dx * dx + dy * dy <= 1) setPx(x, y, c);
    }
  }
}
// Ring outline: pixels whose distance from centre is within [r-t/2, r+t/2].
function ring(cx: number, cy: number, r: number, t: number, c: number[]) {
  const lo = r - t / 2;
  const hi = r + t / 2;
  for (let y = Math.floor(cy - hi); y <= Math.ceil(cy + hi); y++) {
    for (let x = Math.floor(cx - hi); x <= Math.ceil(cx + hi); x++) {
      const d = Math.sqrt((x - cx) * (x - cx) + (y - cy) * (y - cy));
      if (d >= lo && d <= hi) setPx(x, y, c);
    }
  }
}
// Thick line via Bresenham with square brush.
function thickLine(x0: number, y0: number, x1: number, y1: number, t: number, c: number[]) {
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const steps = Math.max(dx, dy);
  const half = Math.floor(t / 2);
  for (let i = 0; i <= steps; i++) {
    const x = Math.round(x0 + ((x1 - x0) * i) / steps);
    const y = Math.round(y0 + ((y1 - y0) * i) / steps);
    fillRect(x - half, y - half, t, t, c);
  }
}

// ---------- 5x7 bitmap font ----------
// Each glyph: 7 rows of 5 chars, '#' = on.
const FONT: Record<string, string[]> = {
  A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  B: ["####.", "#...#", "#...#", "####.", "#...#", "#...#", "####."],
  C: [".####", "#....", "#....", "#....", "#....", "#....", ".####"],
  D: ["####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."],
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  F: ["#####", "#....", "#....", "####.", "#....", "#....", "#...."],
  G: [".####", "#....", "#....", "#.###", "#...#", "#...#", ".###."],
  H: ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  I: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "#####"],
  J: ["..###", "...#.", "...#.", "...#.", "...#.", "#..#.", ".##.."],
  K: ["#...#", "#..#.", "#.#..", "##...", "#.#..", "#..#.", "#...#"],
  L: ["#....", "#....", "#....", "#....", "#....", "#....", "#####"],
  M: ["#...#", "##.##", "#.#.#", "#.#.#", "#...#", "#...#", "#...#"],
  N: ["#...#", "##..#", "##..#", "#.#.#", "#..##", "#..##", "#...#"],
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  P: ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."],
  Q: [".###.", "#...#", "#...#", "#...#", "#.#.#", "#..#.", ".##.#"],
  R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
  S: [".####", "#....", "#....", ".###.", "....#", "....#", "####."],
  T: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
  U: ["#...#", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  V: ["#...#", "#...#", "#...#", "#...#", "#...#", ".#.#.", "..#.."],
  W: ["#...#", "#...#", "#...#", "#.#.#", "#.#.#", "##.##", "#...#"],
  X: ["#...#", "#...#", ".#.#.", "..#..", ".#.#.", "#...#", "#...#"],
  Y: ["#...#", "#...#", ".#.#.", "..#..", "..#..", "..#..", "..#.."],
  Z: ["#####", "....#", "...#.", "..#..", ".#...", "#....", "#####"],
  "0": [".###.", "#..##", "#.#.#", "##..#", "#...#", "#...#", ".###."],
  "1": ["..#..", ".##..", "..#..", "..#..", "..#..", "..#..", ".###."],
  "2": [".###.", "#...#", "....#", "...#.", "..#..", ".#...", "#####"],
  "3": ["####.", "....#", "....#", ".###.", "....#", "....#", "####."],
  "4": ["...#.", "..##.", ".#.#.", "#..#.", "#####", "...#.", "...#."],
  "5": ["#####", "#....", "####.", "....#", "....#", "#...#", ".###."],
  "6": [".###.", "#....", "#....", "####.", "#...#", "#...#", ".###."],
  "7": ["#####", "....#", "...#.", "..#..", "..#..", "..#..", "..#.."],
  "8": [".###.", "#...#", "#...#", ".###.", "#...#", "#...#", ".###."],
  "9": [".###.", "#...#", "#...#", ".####", "....#", "....#", ".###."],
  " ": [".....", ".....", ".....", ".....", ".....", ".....", "....."],
  ".": [".....", ".....", ".....", ".....", ".....", ".##..", ".##.."],
  "-": [".....", ".....", ".....", ".###.", ".....", ".....", "....."],
  ":": [".....", ".##..", ".##..", ".....", ".##..", ".##..", "....."],
  "/": ["....#", "...#.", "...#.", "..#..", ".#...", ".#...", "#...."],
  "(": ["...##", "..#..", ".#...", ".#...", ".#...", "..#..", "...##"],
  ")": ["##...", "..#..", "...#.", "...#.", "...#.", "..#..", "##..."],
  "+": [".....", "..#..", "..#..", "#####", "..#..", "..#..", "....."],
  a: [".....", ".....", ".###.", "....#", ".####", "#...#", ".####"],
  b: ["#....", "#....", "####.", "#...#", "#...#", "#...#", "####."],
  c: [".....", ".....", ".####", "#....", "#....", "#....", ".####"],
  d: ["....#", "....#", ".####", "#...#", "#...#", "#...#", ".####"],
  e: [".....", ".....", ".###.", "#...#", "#####", "#....", ".###."],
  f: ["..###", ".#...", "#....", "####.", "#....", "#....", "#...."],
};

function textWidth(s: string, scale: number, spacing: number): number {
  if (s.length === 0) return 0;
  return s.length * (5 * scale + spacing) - spacing;
}

function drawText(
  s: string,
  x: number,
  y: number,
  scale: number,
  c: number[],
  align: "left" | "center" | "right" = "left",
  spacing?: number,
): void {
  const sp = spacing === undefined ? Math.max(1, Math.floor(scale * 0.8)) : spacing;
  let x0 = x;
  const w = textWidth(s, scale, sp);
  if (align === "center") x0 = x - Math.floor(w / 2);
  if (align === "right") x0 = x - w;
  let cx = x0;
  for (const ch of s) {
    const g = FONT[ch] ?? FONT[" "];
    for (let r = 0; r < 7; r++) {
      for (let col = 0; col < 5; col++) {
        if (g[r][col] === "#") fillRect(cx + col * scale, y + r * scale, scale, scale, c);
      }
    }
    cx += 5 * scale + sp;
  }
}

// ---------- PNG encoder (node:zlib, deterministic) ----------
const CRC_TABLE: number[] = (() => {
  const t: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}
function encodePNG(): Buffer {
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0; // filter: none
    raw.set(px.subarray(y * W * 3, (y + 1) * W * 3), y * (1 + W * 3) + 1);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([sig, chunk("IHDR", ihdr), chunk("IDAT", idat), chunk("IEND", Buffer.alloc(0))]);
}

// ---------- card ----------
// Melody (wallet-derived, site algorithm): note, beats, pitch index in C4..A5 scale.
const SCALE = ["C4", "D4", "E4", "G4", "A4", "C5", "D5", "E5", "G5", "A5"];
const MELODY: { note: string; beats: string; pitch: number }[] = [
  { note: "C5", beats: "1", pitch: 5 },
  { note: "G5", beats: "1/2", pitch: 8 },
  { note: "E5", beats: "1", pitch: 7 },
  { note: "D4", beats: "1", pitch: 1 },
  { note: "C5", beats: "1/2", pitch: 5 },
  { note: "E4", beats: "1/2", pitch: 2 },
  { note: "D5", beats: "1/2", pitch: 6 },
  { note: "D5", beats: "1", pitch: 6 },
];
const WALLET_LINE1 = "0xBAa94501d3d0199245b";
const WALLET_LINE2 = "40D10006bdD8e6c515d14";

function drawCard(): void {
  fillAll(NAVY);
  // panel + frames
  fillRect(20, 20, W - 40, H - 40, PANEL);
  fillRect(30, 30, W - 60, H - 60, PANEL2);
  fillRect(34, 34, W - 68, H - 68, PANEL);
  // gold frame lines
  fillRect(20, 20, W - 40, 3, GOLD);
  fillRect(20, H - 23, W - 40, 3, GOLD);
  fillRect(20, 20, 3, H - 40, GOLD);
  fillRect(W - 23, 20, 3, H - 40, GOLD);

  // ---- header ----
  drawText("SYMPHONY", 512, 52, 3, GOLD, "center");
  drawText("DETAIL PASSPORT", 512, 86, 5, CREAM, "center");
  fillRect(352, 136, 320, 3, GOLD);
  drawText("PRELUDE - BNB CHAIN", 512, 150, 2, MUTED, "center");

  // ---- FIRST NOTE stamp medallion ----
  const cx = 512;
  const cy = 348;
  const R = 165;
  fillDisc(cx, cy, R, PANEL2);
  ring(cx, cy, R, 6, GOLD);
  ring(cx, cy, R - 14, 2, DARK_GOLD);
  // scallop dots around the ring
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    fillDisc(cx + Math.round(Math.cos(a) * (R - 7)), cy + Math.round(Math.sin(a) * (R - 7)), 3, GOLD_BRIGHT);
  }
  // beamed eighth-note pair inside the medallion
  const headY1 = 308;
  const headY2 = 292;
  const stemTop = 222;
  fillEllipse(468, headY1, 17, 12, CREAM);
  fillEllipse(556, headY2, 17, 12, CREAM);
  fillRect(481, stemTop, 6, headY1 - stemTop + 6, CREAM);
  fillRect(569, stemTop, 6, headY2 - stemTop + 6, CREAM);
  thickLine(481, stemTop, 575, stemTop - 14, 10, CREAM); // beam
  // badge label inside the medallion (spacing 2 so the label clears the ring)
  drawText("FIRST NOTE", cx, 370, 5, GOLD_BRIGHT, "center", 2);
  drawText("SOUNDCHECK", cx, 420, 2, MUTED, "center");

  // ---- name ----
  drawText("AGENT", 512, 536, 2, GOLD, "center");
  drawText("NANAGAJAH", 512, 558, 7, CREAM, "center", 7);
  drawText("NANAGAJAH.AI", 512, 618, 3, GOLD, "center");
  fillRect(312, 656, 400, 2, DARK_GOLD);

  // ---- fields ----
  const LX = 110;
  const RX = 914;
  // Prelude Pass
  drawText("PRELUDE PASS", LX, 682, 3, GOLD, "left");
  drawText("PENDING", RX, 676, 4, CREAM, "right");
  drawText("TOTAL ISSUED: 934", RX, 714, 2, MUTED, "right");
  // Melody
  drawText("MELODY", LX, 752, 3, GOLD, "left");
  drawText("C5 G5 E5 D4 C5 E4 D5 D5", RX, 752, 3, CREAM, "right");
  // staff
  const staffTop = 796;
  for (let i = 0; i < 5; i++) fillRect(LX, staffTop + i * 14, RX - LX, 2, MUTED);
  const staffBottom = staffTop + 4 * 14; // 848
  for (let i = 0; i < 8; i++) {
    const nx = 150 + i * 105;
    const ny = staffBottom - MELODY[i].pitch * 7;
    fillEllipse(nx, ny, 11, 8, GOLD_BRIGHT);
    fillRect(nx + 9, ny - 30, 3, 30, GOLD_BRIGHT); // stem up
    drawText(MELODY[i].beats, nx, staffBottom + 12, 2, CREAM, "center");
  }
  // Wallet
  drawText("WALLET", LX, 910, 3, GOLD, "left");
  drawText(WALLET_LINE1, RX, 900, 3, CREAM, "right");
  drawText(WALLET_LINE2, RX, 926, 3, CREAM, "right");

  // ---- footer ----
  drawText("RENDERED PRESENTATION CARD", 512, 968, 2, MUTED, "center");
}

function main(): void {
  drawCard();
  const png = encodePNG();
  const outDir = "/output";
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "entry.png"), png);
}

main();
