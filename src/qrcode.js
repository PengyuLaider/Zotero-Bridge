// Minimal offline ISO/IEC 18004 QR Code (Byte mode, ECC-M, Versions 1-6, up to 106 UTF-8 bytes) SVG renderer.
// Zero network calls, zero third-party dependencies.
const QR_GF_EXP = new Uint8Array(512);
const QR_GF_LOG = new Uint8Array(256);
(function initQRGF() {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    QR_GF_EXP[i] = x;
    QR_GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) QR_GF_EXP[i] = QR_GF_EXP[i - 255];
})();

function qrMul(a, b) {
  return (a === 0 || b === 0) ? 0 : QR_GF_EXP[QR_GF_LOG[a] + QR_GF_LOG[b]];
}

function qrRsPoly(ecLen) {
  let poly = [1];
  for (let i = 0; i < ecLen; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = QR_GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= qrMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function qrRsEncode(data, ecLen) {
  const gen = qrRsPoly(ecLen);
  const res = new Uint8Array(ecLen);
  for (const byte of data) {
    const factor = byte ^ res[0];
    for (let i = 0; i < ecLen - 1; i++) res[i] = res[i + 1];
    res[ecLen - 1] = 0;
    if (factor !== 0) {
      for (let i = 0; i < ecLen; i++) res[i] ^= qrMul(gen[i + 1], factor);
    }
  }
  return res;
}

// [version, size, totalDataBytes, ecBytesPerBlock, numBlocks, alignmentCenters]
const QR_SPECS_M = [
  [1, 21, 16, 10, 1, []],
  [2, 25, 28, 16, 1, [6, 18]],
  [3, 29, 44, 26, 1, [6, 22]],
  [4, 33, 64, 18, 2, [6, 26]],
  [5, 37, 86, 24, 2, [6, 30]],
  [6, 41, 108, 16, 4, [6, 34]]
];

function qrFormatBits(mask) {
  // ECC M = 00, mask = 3 bits
  let data = (0b00 << 3) | (mask & 7);
  let rem = data << 10;
  const gen = 0b10100110111;
  for (let i = 14; i >= 10; i--) {
    if (rem & (1 << i)) rem ^= gen << (i - 10);
  }
  return ((data << 10) | rem) ^ 0b101010000010010;
}

function generateQRMatrix(text) {
  const payload = enc.encode(String(text || ""));
  const spec = QR_SPECS_M.find(s => payload.length + 2 <= s[2]);
  if (!spec) return null;
  const [, size, totalData, ecPerBlock, numBlocks, align] = spec;

  // Build bit stream: 0100 (Byte) + 8-bit length + payload + terminator + padding
  const bits = [];
  const pushBits = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1); };
  pushBits(0b0100, 4);
  pushBits(payload.length, 8);
  for (const b of payload) pushBits(b, 8);
  const maxBits = totalData * 8;
  for (let i = 0; i < 4 && bits.length < maxBits; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);
  const codewords = [];
  for (let i = 0; i < bits.length; i += 8) {
    let v = 0;
    for (let j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
    codewords.push(v);
  }
  let padIdx = 0;
  while (codewords.length < totalData) codewords.push(padIdx++ % 2 === 0 ? 0xec : 0x11);

  // Split into blocks & interleave data + ECC
  const blockLen = Math.floor(totalData / numBlocks);
  const dataBlocks = [], ecBlocks = [];
  for (let b = 0; b < numBlocks; b++) {
    const slice = codewords.slice(b * blockLen, (b + 1) * blockLen);
    dataBlocks.push(slice);
    ecBlocks.push(qrRsEncode(slice, ecPerBlock));
  }
  const stream = [];
  for (let i = 0; i < blockLen; i++) for (const blk of dataBlocks) stream.push(blk[i]);
  for (let i = 0; i < ecPerBlock; i++) for (const blk of ecBlocks) stream.push(blk[i]);
  const fullBits = [];
  for (const byte of stream) for (let i = 7; i >= 0; i--) fullBits.push((byte >> i) & 1);

  // Place fixed function patterns
  const mat = Array.from({ length: size }, () => new Int8Array(size));
  const reserved = Array.from({ length: size }, () => new Uint8Array(size));
  const setMod = (r, c, dark) => { mat[r][c] = dark ? 1 : 0; reserved[r][c] = 1; };

  function placeFinder(top, left) {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = top + r, cc = left + c;
        if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
        const inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        const onBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const inCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        setMod(rr, cc, inOuter && (onBorder || inCenter));
      }
    }
  }
  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setMod(6, i, i % 2 === 0);
    setMod(i, 6, i % 2 === 0);
  }
  // Dark module
  setMod(size - 8, 8, true);

  // Alignment patterns
  for (const ar of align) {
    for (const ac of align) {
      if (reserved[ar][ac]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setMod(ar + dr, ac + dc, dark);
        }
      }
    }
  }

  // Reserve format info strips
  for (let i = 0; i < 9; i++) {
    if (i !== 6) { reserved[8][i] = 1; reserved[i][8] = 1; }
  }
  for (let i = 0; i < 8; i++) {
    reserved[8][size - 1 - i] = 1;
    reserved[size - 1 - i][8] = 1;
  }

  // Zigzag placement with Mask 0 ((r + c) % 2 === 0)
  const maskId = 0;
  let bitIdx = 0;
  let up = true;
  for (let col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col--;
    for (let step = 0; step < size; step++) {
      const row = up ? size - 1 - step : step;
      for (let dx = 0; dx < 2; dx++) {
        const c = col - dx;
        if (reserved[row][c]) continue;
        const rawBit = bitIdx < fullBits.length ? fullBits[bitIdx++] : 0;
        const masked = ((row + c) % 2 === 0) ? (rawBit ^ 1) : rawBit;
        mat[row][c] = masked;
      }
    }
    up = !up;
  }

  // Write format info bits
  const fmt = qrFormatBits(maskId);
  for (let i = 0; i < 6; i++) {
    const bit = (fmt >> i) & 1;
    mat[i][8] = bit;
    mat[8][size - 1 - i] = bit;
  }
  mat[7][8] = (fmt >> 6) & 1;
  mat[8][size - 7] = (fmt >> 6) & 1;
  mat[8][8] = (fmt >> 7) & 1;
  mat[8][size - 8] = (fmt >> 7) & 1;
  mat[8][7] = (fmt >> 8) & 1;
  mat[size - 7][8] = (fmt >> 8) & 1;
  for (let i = 9; i < 15; i++) {
    const bit = (fmt >> i) & 1;
    mat[8][14 - i] = bit;
    mat[size - 15 + i][8] = bit;
  }
  return mat;
}

function buildQRCodeSVGString(text, px = 136) {
  const mat = generateQRMatrix(text);
  if (!mat) return "";
  const quiet = 3;
  const n = mat.length;
  const total = n + quiet * 2;
  let d = "";
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (mat[r][c]) d += `M${c + quiet},${r + quiet}h1v1h-1z`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${px}" height="${px}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" rx="2" fill="#fff"/><path d="${d}" fill="#0a2e31"/></svg>`;
}
