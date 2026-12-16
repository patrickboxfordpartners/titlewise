export type MeshBlob = {
  color: string
  /** Resting center as a fraction of the hero width/height. */
  x: number
  y: number
  /** Radius as a fraction of the hero width. */
  r: number
  alpha: number
  /** Drift amplitude (fraction of width) and period in seconds. */
  drift: number
  period: number
  phase: number
}

/** Gradient-mesh stops from DESIGN.md: cream, sky, primary blue, lavender, ruby. */
export const LIGHT_MESH: MeshBlob[] = [
  { color: "#f5e9d4", x: 0.12, y: 0.35, r: 0.32, alpha: 0.9, drift: 0.04, period: 26, phase: 0 },
  { color: "#93c5fd", x: 0.34, y: 0.22, r: 0.3, alpha: 0.75, drift: 0.05, period: 31, phase: 1.3 },
  { color: "#0066cc", x: 0.58, y: 0.3, r: 0.26, alpha: 0.45, drift: 0.05, period: 24, phase: 2.1 },
  { color: "#b9b9f9", x: 0.78, y: 0.2, r: 0.28, alpha: 0.7, drift: 0.04, period: 29, phase: 3.4 },
  { color: "#ea2261", x: 0.92, y: 0.42, r: 0.18, alpha: 0.22, drift: 0.03, period: 35, phase: 4.2 },
]

export const DARK_MESH: MeshBlob[] = [
  { color: "#1c1e54", x: 0.15, y: 0.3, r: 0.32, alpha: 0.8, drift: 0.04, period: 26, phase: 0 },
  { color: "#3b82f6", x: 0.4, y: 0.22, r: 0.26, alpha: 0.35, drift: 0.05, period: 31, phase: 1.3 },
  { color: "#0066cc", x: 0.62, y: 0.3, r: 0.24, alpha: 0.3, drift: 0.05, period: 24, phase: 2.1 },
  { color: "#665efd", x: 0.82, y: 0.22, r: 0.24, alpha: 0.22, drift: 0.04, period: 29, phase: 3.4 },
]

/** Blob center at time t (seconds); t = 0 is the resting layout used by the static fallback. */
export function blobPosition(b: MeshBlob, t: number): { x: number; y: number } {
  const a = (2 * Math.PI * t) / b.period + b.phase
  return {
    x: b.x + b.drift * (Math.sin(a) - Math.sin(b.phase)),
    y: b.y + b.drift * 0.6 * (Math.cos(a * 0.8) - Math.cos(b.phase * 0.8)),
  }
}
