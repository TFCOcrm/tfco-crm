/* Pure-JS Offline ISO/IEC 18004 QR Code SVG Generator (Versions 1-10, EC Level L, Byte Mode)
 * Zero external dependencies. Produces scannable SVG QR codes for invoices & payment details.
 */
window.TFCO_QR = (function () {
  'use strict';

  // GF(256) tables (poly 0x11D)
  const EXP = new Uint8Array(512);
  const LOG = new Uint8Array(256);
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];

  function gfMul(a, b) {
    return (a === 0 || b === 0) ? 0 : EXP[LOG[a] + LOG[b]];
  }

  function rsGenPoly(deg) {
    let p = [1];
    for (let i = 0; i < deg; i++) {
      const next = new Array(p.length + 1).fill(0);
      for (let j = 0; j < p.length; j++) {
        next[j] ^= p[j];
        next[j + 1] ^= gfMul(p[j], EXP[i]);
      }
      p = next;
    }
    return p;
  }

  function rsRemainder(data, ecLen) {
    const gen = rsGenPoly(ecLen);
    const res = new Uint8Array(ecLen);
    for (let i = 0; i < data.length; i++) {
      const factor = data[i] ^ res[0];
      for (let j = 0; j < ecLen - 1; j++) res[j] = res[j + 1];
      res[ecLen - 1] = 0;
      if (factor !== 0) {
        for (let j = 0; j < ecLen; j++) res[j] ^= gfMul(gen[j + 1], factor);
      }
    }
    return res;
  }

  // Version table for EC Level L: [ver, totalDataBytes, ecPerBlock, blocksG1, dataG1, blocksG2, dataG2, alignCoords]
  const VERSIONS = [
    null,
    [1,  19,  7, 1, 19, 0,  0, []],
    [2,  34, 10, 1, 34, 0,  0, [6, 18]],
    [3,  55, 15, 1, 55, 0,  0, [6, 22]],
    [4,  80, 20, 1, 80, 0,  0, [6, 26]],
    [5, 108, 26, 1,108, 0,  0, [6, 30]],
    [6, 136, 18, 2, 68, 0,  0, [6, 34]],
    [7, 156, 20, 2, 78, 0,  0, [6, 22, 38]],
    [8, 194, 24, 2, 97, 0,  0, [6, 24, 42]],
    [9, 232, 30, 2,116, 0,  0, [6, 26, 46]],
    [10,274, 18, 2, 68, 2, 69, [6, 28, 50]]
  ];

  // Precomputed 18-bit version info for versions 7..10
  const VER_INFO = { 7: 0x07C94, 8: 0x085BC, 9: 0x09A99, 10: 0x0A4D3 };
  // Format info for EC=L (01), Mask=0 (000) -> 0x77C4
  const FMT_L_M0 = 0x77C4;

  function encodeMatrix(text) {
    const bytes = new TextEncoder().encode(text);
    let ver = 1;
    for (; ver <= 10; ver++) {
      const cap = VERSIONS[ver][1] - (ver <= 9 ? 2 : 3);
      if (bytes.length <= cap) break;
    }
    if (ver > 10) {
      // Truncate cleanly if extremely long
      return encodeMatrix(text.slice(0, 240));
    }

    const [, totalData, ecPerBlk, b1, d1, b2, d2, aligns] = VERSIONS[ver];
    const bits = [];
    const pushBits = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1); };

    // Mode: Byte (0100) + length (8 bits for v1..9, 16 bits for v10)
    pushBits(0b0100, 4);
    pushBits(bytes.length, ver <= 9 ? 8 : 16);
    for (let i = 0; i < bytes.length; i++) pushBits(bytes[i], 8);
    // Terminator + pad to byte
    for (let i = 0; i < 4 && bits.length < totalData * 8; i++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);

    const data = [];
    for (let i = 0; i < bits.length; i += 8) {
      let b = 0;
      for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
      data.push(b);
    }
    let padToggle = true;
    while (data.length < totalData) {
      data.push(padToggle ? 0xEC : 0x11);
      padToggle = !padToggle;
    }

    // Split into RS blocks & interleave
    const dataBlocks = [], ecBlocks = [];
    let offset = 0;
    for (let i = 0; i < b1; i++) {
      const blk = data.slice(offset, offset + d1);
      offset += d1;
      dataBlocks.push(blk);
      ecBlocks.push(rsRemainder(blk, ecPerBlk));
    }
    for (let i = 0; i < b2; i++) {
      const blk = data.slice(offset, offset + d2);
      offset += d2;
      dataBlocks.push(blk);
      ecBlocks.push(rsRemainder(blk, ecPerBlk));
    }

    const codewords = [];
    const maxDataLen = Math.max(d1, d2);
    for (let i = 0; i < maxDataLen; i++) {
      for (const blk of dataBlocks) if (i < blk.length) codewords.push(blk[i]);
    }
    for (let i = 0; i < ecPerBlk; i++) {
      for (const ec of ecBlocks) codewords.push(ec[i]);
    }

    // Build matrix
    const size = ver * 4 + 17;
    const mat = Array.from({ length: size }, () => new Uint8Array(size));
    const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

    const setMod = (r, c, v, fn) => {
      if (r < 0 || c < 0 || r >= size || c >= size) return;
      mat[r][c] = v ? 1 : 0;
      if (fn) isFunc[r][c] = 1;
    };

    const drawFinder = (r0, c0) => {
      for (let dr = -1; dr <= 7; dr++) {
        for (let dc = -1; dc <= 7; dc++) {
          const r = r0 + dr, c = c0 + dc;
          if (r < 0 || c < 0 || r >= size || c >= size) continue;
          const on = (dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6) &&
            (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
          setMod(r, c, on, true);
        }
      }
    };
    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    // Alignment patterns
    for (const r0 of aligns) {
      for (const c0 of aligns) {
        if ((r0 < 9 && c0 < 9) || (r0 < 9 && c0 > size - 9) || (r0 > size - 9 && c0 < 9)) continue;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const d = Math.max(Math.abs(dr), Math.abs(dc));
            setMod(r0 + dr, c0 + dc, d !== 1, true);
          }
        }
      }
    }

    // Timing patterns
    for (let i = 8; i < size - 8; i++) {
      if (!isFunc[6][i]) setMod(6, i, i % 2 === 0, true);
      if (!isFunc[i][6]) setMod(i, 6, i % 2 === 0, true);
    }

    // Dark module + format info placeholders
    setMod(size - 8, 8, 1, true);
    for (let i = 0; i <= 8; i++) {
      if (!isFunc[8][i]) setMod(8, i, 0, true);
      if (!isFunc[i][8]) setMod(i, 8, 0, true);
    }
    for (let i = 0; i < 8; i++) {
      setMod(8, size - 1 - i, 0, true);
      if (i < 7) setMod(size - 1 - i, 8, 0, true);
    }

    // Version info for v >= 7
    if (ver >= 7) {
      const vi = VER_INFO[ver];
      for (let i = 0; i < 18; i++) {
        const bit = (vi >> i) & 1;
        const a = Math.floor(i / 3), b = size - 11 + (i % 3);
        setMod(a, b, bit, true);
        setMod(b, a, bit, true);
      }
    }

    // Place data bits (zigzag right-to-left)
    let bitIdx = 0;
    const totalBits = codewords.length * 8;
    let upward = true;
    for (let col = size - 1; col >= 1; col -= 2) {
      if (col === 6) col--;
      for (let step = 0; step < size; step++) {
        const row = upward ? (size - 1 - step) : step;
        for (let dc = 0; dc < 2; dc++) {
          const c = col - dc;
          if (!isFunc[row][c]) {
            let v = 0;
            if (bitIdx < totalBits) {
              v = (codewords[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1;
              bitIdx++;
            }
            // Apply Mask 0: (row + c) % 2 === 0
            if ((row + c) % 2 === 0) v ^= 1;
            mat[row][c] = v;
          }
        }
      }
      upward = !upward;
    }

    // Write 15-bit format info (EC=L, Mask=0)
    const fmt = FMT_L_M0;
    for (let i = 0; i < 15; i++) {
      const bit = (fmt >> i) & 1;
      // Copy 1 (top-left)
      if (i < 6) setMod(i, 8, bit, true);
      else if (i === 6) setMod(7, 8, bit, true);
      else if (i === 7) setMod(8, 8, bit, true);
      else if (i === 8) setMod(8, 7, bit, true);
      else setMod(8, 14 - i, bit, true);
      // Copy 2 (top-right & bottom-left)
      if (i < 8) setMod(8, size - 1 - i, bit, true);
      else setMod(size - 15 + i, 8, bit, true);
    }

    return mat;
  }

  function toSvg(text, pxSize) {
    const mat = encodeMatrix(String(text || 'TFCO'));
    const n = mat.length;
    const q = 4;
    const dim = n + q * 2;
    let d = '';
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (mat[r][c]) d += `M${c + q},${r + q}h1v1h-1z`;
      }
    }
    const s = pxSize || 120;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" width="${s}" height="${s}" shape-rendering="crispEdges" role="img" aria-label="QR Code"><rect width="${dim}" height="${dim}" fill="#ffffff"/><path d="${d}" fill="#111111"/></svg>`;
  }

  return { toSvg };
})();
