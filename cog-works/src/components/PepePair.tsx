import { useEffect, useState } from 'react'

const ASPECT = 1408 / 768

export interface PepeAnchors {
  adam: { x: number; y: number }
  god: { x: number; y: number }
}

interface Layout {
  w: number
  h: number
  lowerRot: number
  upperRot: number
  anchors: PepeAnchors
}

function rotatePoint(px: number, py: number, ox: number, oy: number, deg: number) {
  // Matches CSS rotate(): positive degrees turn clockwise in screen space.
  const r = (deg * Math.PI) / 180
  const c = Math.cos(r)
  const s = Math.sin(r)
  const dx = px - ox
  const dy = py - oy
  return { x: ox + dx * c - dy * s, y: oy + dx * s + dy * c }
}

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n))
}

function computeLayout(vw: number, vh: number): Layout {
  const short = vh < 520
  const portrait = vh >= vw
  const maxH = vh * (portrait ? 0.42 : short ? 0.46 : 0.55)
  const maxW = vw * (portrait ? 0.62 : short ? 0.34 : 0.42)
  let h = maxH
  let w = h * ASPECT
  if (w > maxW) {
    w = maxW
    h = w / ASPECT
  }

  // Unrotated facing corners: top-right of the lower image, bottom-left of the upper image.
  const lowerCorner = { x: w, y: vh - h }
  const upperCorner = { x: vw - w, y: h }
  const diag = Math.atan2(upperCorner.y - lowerCorner.y, upperCorner.x - lowerCorner.x)

  // One stable pass. Iterating this angle oscillates and throws the figures off screen.
  const lowerCornerAngle = Math.atan2(-h, w)
  const upperCornerAngle = Math.atan2(h, -w)
  const lowerRot = clamp(((diag - lowerCornerAngle) * 180) / Math.PI, -16, 16)
  const upperRot = clamp((((diag + Math.PI) - upperCornerAngle) * 180) / Math.PI, -16, 16)

  const lowerAimed = rotatePoint(lowerCorner.x, lowerCorner.y, 0, vh, lowerRot)
  const upperAimed = rotatePoint(upperCorner.x, upperCorner.y, vw, 0, upperRot)

  return {
    w,
    h,
    lowerRot,
    upperRot,
    anchors: {
      adam: { x: (lowerAimed.x / vw) * 100, y: (lowerAimed.y / vh) * 100 },
      god: { x: (upperAimed.x / vw) * 100, y: (upperAimed.y / vh) * 100 },
    },
  }
}

export default function PepePair({ onAnchors }: { onAnchors?: (anchors: PepeAnchors) => void }) {
  const [layout, setLayout] = useState<Layout>(() =>
    computeLayout(typeof window === 'undefined' ? 1280 : window.innerWidth, typeof window === 'undefined' ? 800 : window.innerHeight),
  )

  useEffect(() => {
    const update = () => {
      const next = computeLayout(window.innerWidth, window.innerHeight)
      setLayout(next)
      onAnchors?.(next.anchors)
    }
    update()
    window.addEventListener('resize', update)
    window.addEventListener('orientationchange', update)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('orientationchange', update)
    }
  }, [onAnchors])

  return (
    <>
      <img
        src="/images/pscLeft.png"
        alt=""
        className="pepe-art pepe-art-lower"
        style={{
          width: layout.w,
          height: layout.h,
          transform: `rotate(${layout.lowerRot}deg)`,
        }}
      />
      <img
        src="/images/pscRight.png"
        alt=""
        className="pepe-art pepe-art-upper"
        style={{
          width: layout.w,
          height: layout.h,
          transform: `rotate(${layout.upperRot}deg)`,
        }}
      />
    </>
  )
}
