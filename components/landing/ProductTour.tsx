"use client"

import { useEffect, useRef, useState } from "react"
import Image from "next/image"
import { useReducedMotion } from "framer-motion"
import type { ThemeColors } from "@/lib/useThemeColors"

const SHOTS = [
  {
    src: "/product/dashboard.webp",
    title: "Every matter at a glance",
    caption: "Closing dates, checklist progress, and matters closing this week on one screen.",
    alt: "TITLEwise dashboard listing six active matters with closing dates and checklist progress bars",
  },
  {
    src: "/product/matter-email.webp",
    title: "Wire fraud caught in the thread",
    caption: "Matter email lives in the matter, so a spoofed “updated wire instructions” request is in front of the whole team before funds move.",
    alt: "Matter email thread showing an urgent wire change request and a reply telling the buyer not to wire",
  },
  {
    src: "/product/title-analysis.webp",
    title: "Title red flags, surfaced",
    caption: "An unreleased 2014 mortgage and a utility easement pulled out of the commitment and flagged.",
    alt: "Title analysis result flagging an unreleased prior mortgage as a high-severity red flag",
  },
  {
    src: "/product/cd-review.webp",
    title: "CD checked against the contract",
    caption: "A $2,500 seller-credit mismatch caught before closing, with the fix spelled out.",
    alt: "Closing Disclosure review showing a seller credit discrepancy between the CD and the contract",
  },
]

export default function ProductTour({ c }: { c: ThemeColors }) {
  const reduceMotion = useReducedMotion()
  const videoRef = useRef<HTMLVideoElement>(null)
  const [active, setActive] = useState(0)

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    if (reduceMotion) {
      video.pause()
      return
    }
    // Only play while on screen so the loop does not burn battery below the fold.
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) video.play().catch(() => {})
      else video.pause()
    }, { threshold: 0.25 })
    observer.observe(video)
    return () => observer.disconnect()
  }, [reduceMotion])

  const frame = {
    borderRadius: 12,
    border: `1px solid ${c.cardBorder}`,
    backgroundColor: c.cardBg,
    overflow: "hidden" as const,
    boxShadow: c.isDark ? "0 24px 48px -24px rgba(0,0,0,0.6)" : "0 24px 48px -24px rgba(13,37,61,0.25)",
  }
  const shot = SHOTS[active]

  return (
    <section id="product-tour" className="tw-section-pad tw-section-lg" style={{ borderTop: `1px solid ${c.hairline}`, backgroundColor: c.bg, padding: "96px 32px" }}>
      <div style={{ maxWidth: 1200, margin: "0 auto" }}>
        <p style={{ fontSize: "10px", fontWeight: 400, color: c.primary, letterSpacing: "0.1px", textTransform: "uppercase", marginBottom: 16 }}>Product tour</p>
        <h2 style={{ fontSize: "clamp(1.75rem, 3vw, 2rem)", fontWeight: 300, letterSpacing: "-0.64px", color: c.ink, marginBottom: 16 }}>See it on a real closing.</h2>
        <p style={{ fontSize: "15px", fontWeight: 300, color: c.muted, marginBottom: 48, maxWidth: 560, lineHeight: 1.55 }}>
          These are screens from the TITLEwise app, shown with sample matters. Open a matter, spot the wire fraud attempt, and see what the AI tools flagged.
        </p>

        <div style={frame}>
          <video
            ref={videoRef}
            src="/product/walkthrough.mp4"
            poster="/product/walkthrough-poster.webp"
            muted
            loop
            playsInline
            preload="metadata"
            controls
            aria-label="Walkthrough: opening the Alvarez matter from the dashboard and reading a suspicious wire change email"
            width={1280}
            height={800}
            style={{ display: "block", width: "100%", height: "auto", aspectRatio: "16 / 10" }}
          />
        </div>

        <div className="tw-tour-grid" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 2fr)", gap: 40, marginTop: 64, alignItems: "start" }}>
          <div role="tablist" aria-label="Product screens" aria-orientation="vertical" style={{ display: "flex", flexDirection: "column" }}>
            {SHOTS.map((s, i) => {
              const selected = i === active
              return (
                <button
                  key={s.src}
                  role="tab"
                  id={`tour-tab-${i}`}
                  aria-selected={selected}
                  aria-controls="tour-panel"
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setActive(i)}
                  onKeyDown={(event) => {
                    let next = i
                    if (event.key === "ArrowDown") next = (i + 1) % SHOTS.length
                    else if (event.key === "ArrowUp") next = (i + SHOTS.length - 1) % SHOTS.length
                    else if (event.key === "Home") next = 0
                    else if (event.key === "End") next = SHOTS.length - 1
                    else return
                    event.preventDefault()
                    setActive(next)
                    document.getElementById(`tour-tab-${next}`)?.focus()
                  }}
                  style={{
                    textAlign: "left",
                    background: "none",
                    border: "none",
                    borderTop: `1px solid ${c.hairline}`,
                    borderLeft: `2px solid ${selected ? c.primary : "transparent"}`,
                    padding: "18px 16px",
                    cursor: "pointer",
                    transition: "border-color 200ms var(--ease-out)",
                  }}
                >
                  <span style={{ display: "block", fontSize: "15px", fontWeight: 400, color: selected ? c.ink : c.muted, marginBottom: 4 }}>{s.title}</span>
                  <span style={{ display: "block", fontSize: "13px", fontWeight: 300, color: c.muted, lineHeight: 1.5, letterSpacing: "-0.2px" }}>{s.caption}</span>
                </button>
              )
            })}
          </div>
          <div id="tour-panel" role="tabpanel" tabIndex={0} aria-labelledby={`tour-tab-${active}`} style={frame}>
            <Image
              key={shot.src}
              src={shot.src}
              alt={shot.alt}
              width={2560}
              height={1600}
              sizes="(max-width: 768px) 100vw, 800px"
              style={{ display: "block", width: "100%", height: "auto", animation: "tw-fade-in 200ms var(--ease-out)" }}
            />
          </div>
        </div>
      </div>
    </section>
  )
}
