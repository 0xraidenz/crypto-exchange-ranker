export function safeNumber(x: any, d: number = 0): number {
  const n = typeof x === 'string' ? parseFloat(x) : (typeof x === 'number' ? x : NaN);
  return Number.isFinite(n) ? n : d;
}

export function logNorm(value: number, max: number): number {
  // 0..100 based on log10 scaling relative to max
  if (value <= 0 || max <= 0) return 0;
  const v = Math.log10(value + 1);
  const m = Math.log10(max + 1);
  return Math.max(0, Math.min(100, (v / m) * 100));
}

export function minMaxNorm(value: number, min: number, max: number): number {
  if (!Number.isFinite(value) || max <= min) return 0;
  return Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
}

export function clamp01(x: number) {
  return Math.max(0, Math.min(1, x));
}
