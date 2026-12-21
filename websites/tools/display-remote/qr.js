/* Byte-mode QR encoder, ECC M, versions 1–10. Zero dependencies.
   Returns an SVG element whose modules are drawn as a single path. */
(function (root) {
  "use strict";

  const EXP = new Uint8Array(512);
  const LOG = new Uint8Array(256);
  (function initGf() {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  })();

  function gfMul(a, b) {
    if (!a || !b) return 0;
    return EXP[LOG[a] + LOG[b]];
  }

  function rsGenerator(ecLen) {
    let poly = [1];
    for (let i = 0; i < ecLen; i++) {
      const next = new Array(poly.length + 1).fill(0);
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], EXP[i]);
      }
      poly = next;
    }
    return poly;
  }

  function rsEncode(data, ecLen) {
    const gen = rsGenerator(ecLen);
    const res = data.concat(new Array(ecLen).fill(0));
    for (let i = 0; i < data.length; i++) {
      const factor = res[i];
      if (!factor) continue;
      for (let j = 0; j < gen.length; j++) res[i + j] ^= gfMul(gen[j], factor);
    }
    return res.slice(data.length);
  }

  /* Total codewords, EC per block, group1 blocks, group1 data, group2 blocks, group2 data. ECC M. */
  const VER = [
    null,
    [26, 10, 1, 16, 0, 0],
    [44, 16, 1, 28, 0, 0],
    [70, 26, 1, 44, 0, 0],
    [100, 18, 2, 32, 0, 0],
    [134, 24, 2, 43, 0, 0],
    [172, 16, 4, 27, 0, 0],
    [196, 18, 4, 31, 0, 0],
    [242, 22, 2, 38, 2, 39],
    [292, 22, 3, 36, 2, 37],
    [346, 26, 4, 43, 1, 44]
  ];

  const ALIGN = [
    [],
    [],
    [6, 18],
    [6, 22],
    [6, 26],
    [6, 30],
    [6, 34],
    [6, 22, 38],
    [6, 24, 42],
    [6, 26, 46],
    [6, 28, 50]
  ];

  function dataCapacity(ver) {
    const row = VER[ver];
    return row[2] * row[3] + row[4] * row[5];
  }

  function chooseVersion(byteLen) {
    for (let v = 1; v <= 10; v++) {
      const countBits = v < 10 ? 8 : 16;
      const bits = 4 + countBits + byteLen * 8;
      if (Math.ceil(bits / 8) + 0 <= dataCapacity(v) && bits <= dataCapacity(v) * 8) return v;
    }
    throw new Error("QR payload is too long.");
  }

  function encodeBytes(text) {
    const bytes = Array.from(new TextEncoder().encode(text));
    const ver = chooseVersion(bytes.length);
    const cap = dataCapacity(ver);
    const bits = [];
    const push = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
    };
    push(0b0100, 4);
    push(bytes.length, ver < 10 ? 8 : 16);
    for (const b of bytes) push(b, 8);
    const maxBits = cap * 8;
    const term = Math.min(4, maxBits - bits.length);
    for (let i = 0; i < term; i++) bits.push(0);
    while (bits.length % 8) bits.push(0);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) {
      let v = 0;
      for (let j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
      data.push(v);
    }
    const pads = [0xec, 0x11];
    let p = 0;
    while (data.length < cap) data.push(pads[p++ % 2]);
    return { ver, data };
  }

  function interleave(ver, data) {
    const row = VER[ver];
    const ecLen = row[1];
    const blocks = [];
    let offset = 0;
    for (let g = 0; g < 2; g++) {
      const n = g === 0 ? row[2] : row[4];
      const dlen = g === 0 ? row[3] : row[5];
      for (let i = 0; i < n; i++) {
        const block = data.slice(offset, offset + dlen);
        offset += dlen;
        blocks.push({ data: block, ec: rsEncode(block, ecLen) });
      }
    }
    const out = [];
    const maxData = Math.max(...blocks.map((b) => b.data.length));
    for (let i = 0; i < maxData; i++) {
      for (const b of blocks) if (i < b.data.length) out.push(b.data[i]);
    }
    for (let i = 0; i < ecLen; i++) {
      for (const b of blocks) out.push(b.ec[i]);
    }
    return out;
  }

  function sizeOf(ver) {
    return 21 + (ver - 1) * 4;
  }

  function blank(n) {
    return Array.from({ length: n }, () => Array(n).fill(null));
  }

  function reservedBlank(n) {
    return Array.from({ length: n }, () => Array(n).fill(false));
  }

  function setFinder(mod, reserved, x, y) {
    for (let dy = -1; dy <= 7; dy++) {
      for (let dx = -1; dx <= 7; dx++) {
        const xx = x + dx;
        const yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= mod.length || yy >= mod.length) continue;
        const on = dx >= 0 && dx <= 6 && dy >= 0 && dy <= 6 &&
          (dx === 0 || dx === 6 || dy === 0 || dy === 6 || (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4));
        const sep = dx === -1 || dx === 7 || dy === -1 || dy === 7;
        mod[yy][xx] = on && !sep ? 1 : 0;
        reserved[yy][xx] = true;
      }
    }
  }

  function setAlign(mod, reserved, cx, cy) {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const xx = cx + dx;
        const yy = cy + dy;
        if (reserved[yy][xx]) continue;
        const on = Math.max(Math.abs(dx), Math.abs(dy)) !== 1;
        mod[yy][xx] = on ? 1 : 0;
        reserved[yy][xx] = true;
      }
    }
  }

  function placeFunction(ver) {
    const n = sizeOf(ver);
    const mod = blank(n);
    const reserved = reservedBlank(n);
    setFinder(mod, reserved, 0, 0);
    setFinder(mod, reserved, n - 7, 0);
    setFinder(mod, reserved, 0, n - 7);
    for (let i = 8; i < n - 8; i++) {
      const bit = i % 2 === 0 ? 1 : 0;
      mod[6][i] = bit;
      reserved[6][i] = true;
      mod[i][6] = bit;
      reserved[i][6] = true;
    }
    const aligns = ALIGN[ver];
    for (const y of aligns) {
      for (const x of aligns) {
        if ((x === 6 && y === 6) || (x === 6 && y === n - 7) || (x === n - 7 && y === 6)) continue;
        setAlign(mod, reserved, x, y);
      }
    }
    reserved[n - 8][8] = true;
    mod[n - 8][8] = 1;
    for (let i = 0; i < 9; i++) {
      reserved[8][i] = true;
      reserved[i][8] = true;
    }
    for (let i = 0; i < 8; i++) {
      reserved[8][n - 1 - i] = true;
      reserved[n - 1 - i][8] = true;
    }
    if (ver >= 7) {
      for (let i = 0; i < 6; i++) {
        for (let j = 0; j < 3; j++) {
          reserved[i][n - 11 + j] = true;
          reserved[n - 11 + j][i] = true;
        }
      }
    }
    return { mod, reserved, n };
  }

  function maskFn(id, x, y) {
    switch (id) {
      case 0: return (x + y) % 2 === 0;
      case 1: return y % 2 === 0;
      case 2: return x % 3 === 0;
      case 3: return (x + y) % 3 === 0;
      case 4: return (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0;
      case 5: return ((x * y) % 2) + ((x * y) % 3) === 0;
      case 6: return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
      default: return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
    }
  }

  function placeData(mod, reserved, codewords) {
    const n = mod.length;
    const bits = [];
    for (const cw of codewords) {
      for (let i = 7; i >= 0; i--) bits.push((cw >>> i) & 1);
    }
    let k = 0;
    let dir = -1;
    let y = n - 1;
    for (let x = n - 1; x > 0; x -= 2) {
      if (x === 6) x--;
      for (;;) {
        for (let dx = 0; dx < 2; dx++) {
          const xx = x - dx;
          if (!reserved[y][xx]) {
            mod[y][xx] = k < bits.length ? bits[k] : 0;
            k++;
          }
        }
        y += dir;
        if (y < 0 || y >= n) {
          y -= dir;
          dir = -dir;
          break;
        }
      }
    }
  }

  function applyMask(mod, reserved, id) {
    const n = mod.length;
    const out = mod.map((row) => row.slice());
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        if (!reserved[y][x] && maskFn(id, x, y)) out[y][x] ^= 1;
      }
    }
    return out;
  }

  function formatBits(mask) {
    /* ECC M = 00, then mask. BCH(15,5) with generator 0x537, XOR 0x5412. */
    let data = (0b00 << 3) | mask;
    let d = data << 10;
    for (let i = 14; i >= 10; i--) {
      if ((d >>> i) & 1) d ^= 0x537 << (i - 10);
    }
    return ((data << 10) | d) ^ 0x5412;
  }

  function versionBits(ver) {
    let d = ver << 12;
    for (let i = 17; i >= 12; i--) {
      if ((d >>> i) & 1) d ^= 0x1f25 << (i - 12);
    }
    return (ver << 12) | d;
  }

  function drawFormat(mod, bits) {
    const n = mod.length;
    const get = (i) => (bits >>> i) & 1;
    /* ISO/IEC 18004: bit 0 is the LSB. Timing row/col 6 is skipped. */
    const skipTiming = [0, 1, 2, 3, 4, 5, 7, 8];
    for (let i = 0; i < 8; i++) {
      mod[skipTiming[i]][8] = get(i);
      mod[8][skipTiming[i]] = get(14 - i);
      mod[8][n - 1 - i] = get(i);
    }
    for (let i = 0; i < 7; i++) mod[n - 1 - i][8] = get(14 - i);
    mod[n - 8][8] = 1;
  }

  function drawVersion(mod, ver) {
    if (ver < 7) return;
    const n = mod.length;
    const bits = versionBits(ver);
    let k = 0;
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 3; j++) {
        const bit = (bits >>> k) & 1;
        mod[i][n - 11 + j] = bit;
        mod[n - 11 + j][i] = bit;
        k++;
      }
    }
  }

  function penalty(mod) {
    const n = mod.length;
    let score = 0;
    const runScore = (line) => {
      let run = 1;
      for (let i = 1; i < n; i++) {
        if (line[i] === line[i - 1]) run++;
        else {
          if (run >= 5) score += run - 2;
          run = 1;
        }
      }
      if (run >= 5) score += run - 2;
    };
    for (let y = 0; y < n; y++) runScore(mod[y]);
    for (let x = 0; x < n; x++) runScore(mod.map((row) => row[x]));
    for (let y = 0; y < n - 1; y++) {
      for (let x = 0; x < n - 1; x++) {
        const v = mod[y][x];
        if (v === mod[y][x + 1] && v === mod[y + 1][x] && v === mod[y + 1][x + 1]) score += 3;
      }
    }
    const finder = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
    const finder2 = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
    const has = (line, pat, i) => pat.every((b, k) => line[i + k] === b);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x <= n - 11; x++) {
        if (has(mod[y], finder, x) || has(mod[y], finder2, x)) score += 40;
      }
    }
    for (let x = 0; x < n; x++) {
      const col = mod.map((row) => row[x]);
      for (let y = 0; y <= n - 11; y++) {
        if (has(col, finder, y) || has(col, finder2, y)) score += 40;
      }
    }
    let dark = 0;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) dark += mod[y][x];
    const pct = (dark * 100) / (n * n);
    score += Math.floor(Math.abs(pct - 50) / 5) * 10;
    return score;
  }

  function matrixFor(text) {
    const { ver, data } = encodeBytes(text);
    const codewords = interleave(ver, data);
    const placed = placeFunction(ver);
    placeData(placed.mod, placed.reserved, codewords);
    let best = null;
    let bestScore = Infinity;
    let bestMask = 0;
    for (let mask = 0; mask < 8; mask++) {
      const masked = applyMask(placed.mod, placed.reserved, mask);
      drawFormat(masked, formatBits(mask));
      drawVersion(masked, ver);
      const score = penalty(masked);
      if (score < bestScore) {
        bestScore = score;
        best = masked;
        bestMask = mask;
      }
    }
    return { modules: best, version: ver, mask: bestMask };
  }

  function toSvg(text, options) {
    const opts = options || {};
    const quiet = opts.quiet == null ? 4 : opts.quiet;
    const dark = opts.dark || "#082226";
    const light = opts.light || "#ffffff";
    const { modules } = matrixFor(text);
    const n = modules.length;
    const dim = n + quiet * 2;
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 " + dim + " " + dim);
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", opts.label || "QR code");
    svg.setAttribute("shape-rendering", "crispEdges");
    const bg = document.createElementNS(ns, "rect");
    bg.setAttribute("width", String(dim));
    bg.setAttribute("height", String(dim));
    bg.setAttribute("fill", light);
    svg.appendChild(bg);
    let d = "";
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        if (modules[y][x]) d += "M" + (x + quiet) + " " + (y + quiet) + "h1v1h-1z";
      }
    }
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", d);
    path.setAttribute("fill", dark);
    svg.appendChild(path);
    return svg;
  }

  root.DisplayQr = { matrixFor, toSvg };
})(typeof window !== "undefined" ? window : globalThis);
