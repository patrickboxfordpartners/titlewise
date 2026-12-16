"use client"

import { useId, useState } from "react"
import dynamic from "next/dynamic"
import { useReducedMotion } from "framer-motion"
import { DARK_MESH, LIGHT_MESH, blobPosition } from "./hero-mesh-blobs"

const HeroMeshCanvas = dynamic(() => import("./HeroMeshCanvas"), { ssr: false })

/**
 * DESIGN.md gradient-mesh backdrop for marketing heroes. Always renders a static SVG
 * mesh; the animated canvas loads only after hydration and only when the visitor
 * allows motion. Its first frame matches the static layout, so the two swap with no
 * visible change instead of stacking.
 */
export default function HeroMesh({ isDark }: { isDark: boolean }) {
  const reduceMotion = useReducedMotion()
  const [canvasReady, setCanvasReady] = useState(false)
  const idPrefix = useId().replace(/:/g, "")
  const blobs = isDark ? DARK_MESH : LIGHT_MESH

  return (
    <div aria-hidden="true" style={{ position: "absolute", inset: 0, overflow: "hidden", pointerEvents: "none" }}>
      <svg
        viewBox="0 0 1000 600"
        preserveAspectRatio="xMidYMid slice"
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", visibility: canvasReady ? "hidden" : "visible" }}
      >
        <defs>
          {blobs.map((b, i) => (
            <radialGradient key={b.color} id={`${idPrefix}-mesh-${i}`}>
              <stop offset="0%" stopColor={b.color} stopOpacity={b.alpha} />
              <stop offset="100%" stopColor={b.color} stopOpacity={0} />
            </radialGradient>
          ))}
        </defs>
        {blobs.map((b, i) => {
          const p = blobPosition(b, 0)
          return <circle key={b.color} cx={p.x * 1000} cy={p.y * 600} r={b.r * 1000} fill={`url(#${idPrefix}-mesh-${i})`} />
        })}
      </svg>
      {reduceMotion === false && (
        <div style={{ position: "absolute", inset: 0, opacity: canvasReady ? 1 : 0 }}>
          <HeroMeshCanvas blobs={blobs} onFirstFrame={() => setCanvasReady(true)} />
        </div>
      )}
    </div>
  )
}
