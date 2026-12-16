"use client"

import { useEffect, useRef } from "react"
import { blobPosition, type MeshBlob } from "./hero-mesh-blobs"

// Drawn at a fraction of CSS size; upscaling does the blur for free.
const RESOLUTION = 0.25
const FRAME_MS = 1000 / 30

function hexToRgb(hex: string): string {
  const n = parseInt(hex.slice(1), 16)
  return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`
}

/** Animated gradient mesh. Pauses when off screen or when the tab is hidden. */
export default function HeroMeshCanvas({ blobs, onFirstFrame }: { blobs: MeshBlob[]; onFirstFrame: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const onFirstFrameRef = useRef(onFirstFrame)

  useEffect(() => {
    onFirstFrameRef.current = onFirstFrame
  }, [onFirstFrame])

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext("2d")
    if (!canvas || !ctx) return

    const rgb = blobs.map((b) => hexToRgb(b.color))
    let raf = 0
    let last = 0
    let visible = true
    let drewFirst = false
    const start = performance.now()

    function resize() {
      if (!canvas) return
      canvas.width = Math.max(1, Math.round(canvas.clientWidth * RESOLUTION))
      canvas.height = Math.max(1, Math.round(canvas.clientHeight * RESOLUTION))
    }

    function draw(now: number) {
      if (!canvas || !ctx) return
      const t = (now - start) / 1000
      const { width: w, height: h } = canvas
      // Match the SVG fallback's viewBox (1000x600, slice) so the first frame lines up.
      const scale = Math.max(w / 1000, h / 600)
      const ox = (w - 1000 * scale) / 2
      const oy = (h - 600 * scale) / 2
      ctx.clearRect(0, 0, w, h)
      blobs.forEach((b, i) => {
        const p = blobPosition(b, t)
        const cx = ox + p.x * 1000 * scale
        const cy = oy + p.y * 600 * scale
        const r = b.r * 1000 * scale
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r)
        g.addColorStop(0, `rgba(${rgb[i]},${b.alpha})`)
        g.addColorStop(1, `rgba(${rgb[i]},0)`)
        ctx.fillStyle = g
        ctx.fillRect(0, 0, w, h)
      })
      if (!drewFirst) {
        drewFirst = true
        onFirstFrameRef.current()
      }
    }

    function loop(now: number) {
      raf = 0
      if (!visible || document.hidden) return
      if (now - last >= FRAME_MS) {
        last = now
        draw(now)
      }
      raf = requestAnimationFrame(loop)
    }

    function resume() {
      if (!raf && visible && !document.hidden) raf = requestAnimationFrame(loop)
    }

    resize()
    draw(start)
    resume()

    const resizeObserver = new ResizeObserver(() => {
      resize()
      draw(performance.now())
    })
    resizeObserver.observe(canvas)
    const intersection = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      resume()
    })
    intersection.observe(canvas)
    document.addEventListener("visibilitychange", resume)

    return () => {
      if (raf) cancelAnimationFrame(raf)
      resizeObserver.disconnect()
      intersection.disconnect()
      document.removeEventListener("visibilitychange", resume)
    }
  }, [blobs])

  return <canvas ref={ref} style={{ width: "100%", height: "100%", display: "block" }} />
}
