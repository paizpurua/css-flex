import { FlexContainerEnumProp } from '../../model/FlexContainerConfig';

/** Inner drawing area of every icon (the viewBox is 36x36 with a frame around it). */
const X0 = 6;
const Y0 = 6;
const SIZE = 24;

/**
 * Positions of items along an axis of length `total`, following justify-content / align-content rules.
 * Pure and exported so the geometry can be unit tested.
 */
export function distribute(total: number, sizes: readonly number[], mode: string, gap = 2): number[] {
  const n = sizes.length;
  const used = sizes.reduce((a, b) => a + b, 0) + gap * (n - 1);
  const free = Math.max(0, total - used);
  let start = 0;
  let between = gap;
  switch (mode) {
    case 'center':
      start = free / 2;
      break;
    case 'flex-end':
      start = free;
      break;
    case 'space-between':
      if (n > 1) between = gap + free / (n - 1);
      break;
    case 'space-around':
      start = free / n / 2;
      between = gap + free / n;
      break;
    case 'space-evenly':
      start = free / (n + 1);
      between = gap + free / (n + 1);
      break;
  }
  const out: number[] = [];
  let p = start;
  for (const size of sizes) {
    out.push(p);
    p += size + between;
  }
  return out;
}

const r = (n: number): string => String(Math.round(n * 100) / 100);

function bar(x: number, y: number, w: number, h: number, highlight = false): string {
  return `<rect class="${highlight ? 'bar hl' : 'bar'}" x="${r(x)}" y="${r(y)}" width="${r(w)}" height="${r(h)}" rx="1.5"/>`;
}

function svg(content: string): string {
  return (
    '<svg class="icon" viewBox="0 0 36 36" width="36" height="36" aria-hidden="true" focusable="false">' +
    '<rect class="frame" x="1.5" y="1.5" width="33" height="33" rx="4"/>' +
    content +
    '</svg>'
  );
}

function direction(value: string): string {
  const vertical = value.startsWith('column');
  const reverse = value.endsWith('reverse');
  const cross = [8, 12, 16];
  const order = [0, 1, 2];
  const visual = reverse ? [...order].reverse() : order; // item index shown at each visual slot
  const pos = distribute(SIZE, [6, 6, 6], 'flex-start', 3);
  let out = '';
  visual.forEach((item, slot) => {
    const c = cross[item];
    out += vertical
      ? bar(X0 + (SIZE - c) / 2, Y0 + pos[slot], c, 6, item === 0)
      : bar(X0 + pos[slot], Y0 + (SIZE - c) / 2, 6, c, item === 0);
  });
  return svg(out);
}

function justify(value: string): string {
  const pos = distribute(SIZE, [5, 5, 5], value);
  return svg(pos.map((p, i) => bar(X0 + p, Y0 + 6, 5, 12, i === 0)).join(''));
}

function alignItems(value: string): string {
  const heights = [10, 18, 7];
  const baselineOffsets = [4, 9, 3];
  const xs = distribute(SIZE, [5, 5, 5], 'space-around');
  let out = '';
  if (value === 'baseline') out += `<line class="guide" x1="${X0}" y1="${Y0 + 10}" x2="${X0 + SIZE}" y2="${Y0 + 10}" stroke-dasharray="2 2"/>`;
  heights.forEach((h, i) => {
    let y = Y0;
    let height = h;
    if (value === 'center') y = Y0 + (SIZE - h) / 2;
    else if (value === 'flex-end') y = Y0 + SIZE - h;
    else if (value === 'stretch') height = SIZE;
    else if (value === 'baseline') y = Y0 + 10 - baselineOffsets[i];
    out += bar(X0 + xs[i], y, 5, height, i === 0);
  });
  return svg(out);
}

function alignContent(value: string): string {
  const stretch = value === 'stretch';
  const lineHeight = stretch ? (SIZE - 2) / 2 : 6;
  const ys = stretch ? [0, lineHeight + 2] : distribute(SIZE, [6, 6], value);
  let out = '';
  ys.forEach((y, line) => {
    for (let i = 0; i < 3; i++) out += bar(X0 + i * 8, Y0 + y, 6, lineHeight, line === 0 && i === 0);
  });
  return svg(out);
}

function wrap(value: string): string {
  if (value === 'nowrap') {
    return svg([0, 1, 2, 3, 4].map((i) => bar(X0 + i * 5, Y0 + 9, 4, 6, i === 0)).join(''));
  }
  const full = [0, 1, 2].map((i) => i * 9);
  const short = [0, 1].map((i) => i * 9);
  const topY = Y0 + 4.5;
  const bottomY = topY + 9;
  const firstOnTop = value === 'wrap';
  const row = (xs: number[], y: number, hl: boolean): string => xs.map((x, i) => bar(X0 + x, y, 6, 6, hl && i === 0)).join('');
  return svg(
    firstOnTop
      ? row(full, topY, true) + row(short, bottomY, false)
      : row(short, topY, false) + row(full, bottomY, true)
  );
}

/** Mini-diagram for one option of an enumerated container property. */
export function iconSvg(prop: FlexContainerEnumProp, value: string): string {
  switch (prop) {
    case 'flex-direction':
      return direction(value);
    case 'justify-content':
      return justify(value);
    case 'align-items':
      return alignItems(value);
    case 'align-content':
      return alignContent(value);
    case 'flex-wrap':
      return wrap(value);
  }
}
