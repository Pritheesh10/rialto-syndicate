/** Monotone cubic (Fritsch–Carlson): smooth, and never overshoots the data, so a curve cannot invent a dip. */
export function monotonePath(xy: [number, number][]): string {
  const n = xy.length;
  if (n === 0) return "";
  if (n === 1) return `M${xy[0]![0]},${xy[0]![1]}`;
  const dx: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const h = xy[i + 1]![0] - xy[i]![0];
    dx.push(h);
    m.push(h === 0 ? 0 : (xy[i + 1]![1] - xy[i]![1]) / h);
  }
  const t: number[] = [m[0]!];
  for (let i = 1; i < n - 1; i++) {
    const a = m[i - 1]!;
    const b = m[i]!;
    if (a * b <= 0) t.push(0);
    else {
      const w1 = 2 * dx[i]! + dx[i - 1]!;
      const w2 = dx[i]! + 2 * dx[i - 1]!;
      t.push((w1 + w2) / (w1 / a + w2 / b));
    }
  }
  t.push(m[n - 2]!);
  let d = `M${xy[0]![0]},${xy[0]![1]}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i]! / 3;
    const [x0, y0] = xy[i]!;
    const [x1, y1] = xy[i + 1]!;
    d += `C${x0 + h},${y0 + h * t[i]!},${x1 - h},${y1 - h * t[i + 1]!},${x1},${y1}`;
  }
  return d;
}
