'use strict';

const HEADER = [0x00, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x00];
const BASE_SLOTS = [54, 72, 90, 108];
const REPLACEABLE_TAGS = [0x10, 0xfe, 0xff];
const STD_RATES = [360, 300, 280, 270, 260, 240, 230, 220, 210, 200, 180, 175, 170, 165, 160, 155, 144, 120, 100, 85, 75, 60];
const MAX_BLOCKS = 4;

function checksum(block) {
  let sum = 0;
  for (let i = 0; i < 127; i++) sum += block[i];
  return (256 - (sum % 256)) % 256;
}

function seal(block) {
  block[127] = checksum(block);
  return block;
}

function splitBlocks(buffer) {
  const blocks = [];
  for (let offset = 0; offset + 128 <= buffer.length; offset += 128) {
    blocks.push(Buffer.from(buffer.subarray(offset, offset + 128)));
  }
  return blocks;
}

function hasHeader(block) {
  return HEADER.every((value, index) => block[index] === value);
}

function normalize(blocks) {
  if (!blocks || !blocks.length || !hasHeader(blocks[0])) return null;
  const wanted = Math.min(blocks.length, 1 + blocks[0][126], MAX_BLOCKS);
  const result = blocks.slice(0, wanted).map((block) => Buffer.from(block));
  result[0][126] = result.length - 1;
  return result;
}

function pickBase(context) {
  const overrides = normalize((context.overrides || []).map((hex) => Buffer.from(hex, 'hex')).filter((b) => b.length === 128));
  if (overrides) return overrides;
  return normalize(splitBlocks(Buffer.from(context.edid || '', 'hex')));
}

function isDisplayDescriptor(block, offset) {
  return block[offset] === 0 && block[offset + 1] === 0 && block[offset + 2] === 0;
}

function parseDtd(block, offset) {
  const clock = block.readUInt16LE(offset) * 10;
  if (!clock) return null;
  return {
    clockKhz: clock,
    hActive: block[offset + 2] | ((block[offset + 4] & 0xf0) << 4),
    hBlank: block[offset + 3] | ((block[offset + 4] & 0x0f) << 8),
    vActive: block[offset + 5] | ((block[offset + 7] & 0xf0) << 4),
    vBlank: block[offset + 6] | ((block[offset + 7] & 0x0f) << 8),
    widthMm: block[offset + 12] | ((block[offset + 14] & 0xf0) << 4),
    heightMm: block[offset + 13] | ((block[offset + 14] & 0x0f) << 8),
  };
}

function collectDtds(blocks) {
  const list = [];
  const base = blocks[0];
  for (const offset of BASE_SLOTS) {
    if (isDisplayDescriptor(base, offset)) continue;
    const dtd = parseDtd(base, offset);
    if (dtd) list.push(dtd);
  }
  for (let i = 1; i < blocks.length; i++) {
    const block = blocks[i];
    if (block[0] !== 0x02) continue;
    const start = block[2];
    if (start < 4 || start > 127) continue;
    for (let offset = start; offset + 18 <= 127; offset += 18) {
      const dtd = parseDtd(block, offset);
      if (!dtd) break;
      list.push(dtd);
    }
  }
  return list;
}

function readRangeLimits(base) {
  for (const offset of BASE_SLOTS) {
    if (!isDisplayDescriptor(base, offset) || base[offset + 3] !== 0xfd) continue;
    const flags = base[offset + 4];
    let vMin = base[offset + 5];
    let vMax = base[offset + 6];
    let hMin = base[offset + 7];
    let hMax = base[offset + 8];
    if (base[18] === 1 && base[19] >= 4) {
      const vertical = flags & 0x03;
      const horizontal = (flags >> 2) & 0x03;
      if (vertical >= 2) vMax += 255;
      if (vertical === 3) vMin += 255;
      if (horizontal >= 2) hMax += 255;
      if (horizontal === 3) hMin += 255;
    }
    let pixMax = base[offset + 9] === 0 || base[offset + 9] === 0xff ? Infinity : base[offset + 9] * 10;
    if (Number.isFinite(pixMax) && base[offset + 10] === 0x04) {
      pixMax -= (base[offset + 12] >> 2) * 0.25;
    }
    if (vMax <= 0 || hMax <= 0) return null;
    return { vMin, vMax, hMin, hMax, pixMax };
  }
  return null;
}

function derivedLimits(blocks, current) {
  const dtds = collectDtds(blocks);
  let vMax = current && current[2] ? current[2] : 0;
  let hMax = 0;
  let pixMax = 0;
  for (const dtd of dtds) {
    const hTotal = dtd.hActive + dtd.hBlank;
    const vTotal = dtd.vActive + dtd.vBlank;
    if (!hTotal || !vTotal) continue;
    vMax = Math.max(vMax, (dtd.clockKhz * 1000) / (hTotal * vTotal));
    hMax = Math.max(hMax, dtd.clockKhz / hTotal);
    pixMax = Math.max(pixMax, dtd.clockKhz / 1000);
  }
  if (!vMax || !hMax || !pixMax) return null;
  return { vMin: 0, vMax: vMax + 0.5, hMin: 0, hMax, pixMax };
}

function vSyncLines(w, h) {
  if (w * 3 === h * 4) return 4;
  if (w * 9 === h * 16) return 5;
  if (w * 10 === h * 16) return 6;
  if (w * 4 === h * 5 || w * 9 === h * 15) return 7;
  return 10;
}

function cvtReduced(width, height, hz) {
  const hBlank = 160 + ((8 - (width % 8)) % 8);
  const vSync = vSyncLines(width, height);
  const hPeriod = (1e6 / hz - 460) / height;
  const vbi = Math.floor(460 / hPeriod) + 1;
  const vBlank = Math.max(vbi, 3 + vSync + 6);
  const hTotal = width + hBlank;
  const vTotal = height + vBlank;
  const clockMhz = 0.25 * Math.floor((hz * vTotal * hTotal) / 1e6 / 0.25);
  return {
    hz,
    width,
    height,
    hBlank,
    hFront: 48,
    hSync: 32,
    vBlank,
    vFront: 3,
    vSync,
    hTotal,
    vTotal,
    clockMhz,
    hKhz: (clockMhz * 1000) / hTotal,
    vHz: (clockMhz * 1e6) / (hTotal * vTotal),
  };
}

function withinLimits(timing, limits) {
  return (
    timing.clockMhz > 0 &&
    timing.clockMhz <= limits.pixMax &&
    timing.hKhz >= limits.hMin &&
    timing.hKhz <= limits.hMax &&
    timing.vHz >= limits.vMin &&
    timing.vHz <= limits.vMax
  );
}

function encodeDtd(timing, widthMm, heightMm) {
  const d = Buffer.alloc(18);
  d.writeUInt16LE(Math.round(timing.clockMhz * 100), 0);
  d[2] = timing.width & 0xff;
  d[3] = timing.hBlank & 0xff;
  d[4] = ((timing.width >> 8) << 4) | (timing.hBlank >> 8);
  d[5] = timing.height & 0xff;
  d[6] = timing.vBlank & 0xff;
  d[7] = ((timing.height >> 8) << 4) | (timing.vBlank >> 8);
  d[8] = timing.hFront & 0xff;
  d[9] = timing.hSync & 0xff;
  d[10] = ((timing.vFront & 0x0f) << 4) | (timing.vSync & 0x0f);
  d[11] = ((timing.hFront >> 8) << 6) | ((timing.hSync >> 8) << 4) | ((timing.vFront >> 4) << 2) | (timing.vSync >> 4);
  d[12] = widthMm & 0xff;
  d[13] = heightMm & 0xff;
  d[14] = ((widthMm >> 8) << 4) | (heightMm >> 8);
  d[17] = 0x1a;
  return d;
}

function encodable(timing) {
  return (
    timing.width > 0 &&
    timing.width <= 4095 &&
    timing.height > 0 &&
    timing.height <= 4095 &&
    timing.hBlank <= 4095 &&
    timing.vBlank <= 4095 &&
    Math.round(timing.clockMhz * 100) <= 65535
  );
}

function findBaseSlot(base) {
  let best = null;
  for (const offset of BASE_SLOTS.slice(1)) {
    if (!isDisplayDescriptor(base, offset)) continue;
    const rank = REPLACEABLE_TAGS.indexOf(base[offset + 3]);
    if (rank === -1) continue;
    if (!best || rank < best.rank) best = { rank, offset };
  }
  return best ? best.offset : -1;
}

function findCtaSlot(block) {
  if (block[0] !== 0x02) return null;
  let start = block[2];
  if (start === 0) {
    for (let i = 4; i < 127; i++) if (block[i] !== 0) return null;
    start = 4;
  }
  if (start < 4 || start > 127) return null;
  let offset = start;
  while (offset + 18 <= 127 && (block[offset] | block[offset + 1]) !== 0) offset += 18;
  if (offset + 18 > 127) return null;
  for (let i = offset; i < 127; i++) if (block[i] !== 0) return null;
  return { start, offset };
}

function insertDtd(baseBlocks, dtd) {
  const blocks = baseBlocks.map((block) => Buffer.from(block));

  const slot = findBaseSlot(blocks[0]);
  if (slot !== -1) {
    dtd.copy(blocks[0], slot);
    return blocks.map(seal);
  }

  for (let i = 1; i < blocks.length; i++) {
    const found = findCtaSlot(blocks[i]);
    if (!found) continue;
    blocks[i][2] = found.start;
    dtd.copy(blocks[i], found.offset);
    return blocks.map(seal);
  }

  if (blocks.length >= MAX_BLOCKS) return null;
  const extra = Buffer.alloc(128);
  extra[0] = 0x02;
  extra[1] = 0x03;
  extra[2] = 4;
  dtd.copy(extra, 4);
  blocks.push(extra);
  blocks[0][126] = blocks.length - 1;
  return blocks.map(seal);
}

function candidateRates(currentHz, limits) {
  const top = Math.min(Math.max(currentHz || 60, 24), 360);
  const floor = Math.min(top, Math.max(60, limits.vMin));
  const rates = [top, ...STD_RATES.filter((rate) => rate < top)];
  return rates.filter((rate, index) => rate >= floor && rates.indexOf(rate) === index);
}

function pickSpread(list) {
  const picks = [list[0], list[Math.floor((list.length - 1) / 2)], list[list.length - 1]];
  return picks.filter((item, index) => picks.indexOf(item) === index);
}

function nativeMode(context) {
  const original = normalize(splitBlocks(Buffer.from(context.edid || '', 'hex')));
  if (!original) return null;
  const preferred = collectDtds(original)[0];
  return preferred && preferred.hActive && preferred.vActive ? { width: preferred.hActive, height: preferred.vActive } : null;
}

function planResolution(context, width, height) {
  const base = pickBase(context);
  if (!context.monitor || !base) return { ok: false, reason: 'no_edid' };

  const existing = collectDtds(base);
  if (existing.some((dtd) => dtd.hActive === width && dtd.vActive === height)) {
    return { ok: false, reason: 'not_applied' };
  }

  const native = nativeMode(context);
  if (!native || width > native.width || height > native.height) return { ok: false, reason: 'out_of_range' };

  const limits = readRangeLimits(base[0]) || derivedLimits(base, context.current);
  if (!limits) return { ok: false, reason: 'out_of_range' };

  const fitting = [];
  for (const rate of candidateRates(context.current && context.current[2], limits)) {
    const timing = cvtReduced(width, height, rate);
    if (encodable(timing) && withinLimits(timing, limits)) fitting.push(timing);
  }
  if (!fitting.length) return { ok: false, reason: 'out_of_range' };

  const preferred = existing[0];
  const widthMm = preferred && preferred.widthMm ? preferred.widthMm : base[0][21] * 10;
  const heightMm = preferred && preferred.heightMm ? preferred.heightMm : base[0][22] * 10;

  const variants = [];
  for (const timing of pickSpread(fitting)) {
    const blocks = insertDtd(base, encodeDtd(timing, widthMm, heightMm));
    if (!blocks) return { ok: false, reason: 'no_space' };
    variants.push({ hz: timing.hz, blocks: blocks.map((block) => block.toString('hex')) });
  }

  return { ok: true, instancePath: context.monitor, variants };
}

function isEmptyCta(block) {
  if (block[0] !== 0x02) return false;
  const start = block[2] >= 4 ? block[2] : 4;
  for (let i = start; i < 127; i++) if (block[i] !== 0) return false;
  return true;
}

function matchesDtd(block, offset, width, height) {
  if (isDisplayDescriptor(block, offset)) return false;
  const dtd = parseDtd(block, offset);
  return !!dtd && dtd.hActive === width && dtd.vActive === height;
}

function removeFromBase(block, originalBlock, width, height) {
  let changed = false;
  for (const offset of BASE_SLOTS.slice(1)) {
    if (!matchesDtd(block, offset, width, height)) continue;
    if (originalBlock && !matchesDtd(originalBlock, offset, width, height)) {
      originalBlock.copy(block, offset, offset, offset + 18);
    } else {
      block.fill(0, offset, offset + 18);
      block[offset + 3] = 0x10;
    }
    changed = true;
  }
  return changed;
}

function removeFromCta(block, width, height) {
  if (block[0] !== 0x02) return false;
  const start = block[2];
  if (start < 4 || start > 127) return false;
  const kept = [];
  let removed = false;
  for (let offset = start; offset + 18 <= 127 && (block[offset] | block[offset + 1]) !== 0; offset += 18) {
    const dtd = parseDtd(block, offset);
    if (dtd && dtd.hActive === width && dtd.vActive === height) removed = true;
    else kept.push(Buffer.from(block.subarray(offset, offset + 18)));
  }
  if (!removed) return false;
  block.fill(0, start, 127);
  kept.forEach((entry, index) => entry.copy(block, start + index * 18));
  return true;
}

function planRemoval(context, width, height) {
  const original = normalize(splitBlocks(Buffer.from(context.edid || '', 'hex')));
  if (!context.monitor || !original) return { ok: false, reason: 'no_edid' };

  const overrides = normalize((context.overrides || []).map((hex) => Buffer.from(hex, 'hex')).filter((b) => b.length === 128));
  if (!overrides) return { ok: false, reason: 'not_added' };

  const preferred = collectDtds(overrides)[0];
  if (preferred && preferred.hActive === width && preferred.vActive === height) return { ok: false, reason: 'not_added' };

  const blocks = overrides.map((block) => Buffer.from(block));
  let changed = removeFromBase(blocks[0], original[0], width, height);
  for (let i = 1; i < blocks.length; i++) {
    if (removeFromCta(blocks[i], width, height)) changed = true;
  }
  if (!changed) return { ok: false, reason: 'not_added' };

  while (blocks.length > original.length && isEmptyCta(blocks[blocks.length - 1])) blocks.pop();
  blocks[0][126] = blocks.length - 1;
  blocks.forEach(seal);

  const identical = blocks.length === original.length && blocks.every((block, index) => block.equals(original[index]));
  return { ok: true, instancePath: context.monitor, clear: identical, blocks: blocks.map((block) => block.toString('hex')) };
}

module.exports = { planResolution, planRemoval, nativeMode, cvtReduced, encodeDtd, insertDtd, readRangeLimits, collectDtds, checksum, splitBlocks };
