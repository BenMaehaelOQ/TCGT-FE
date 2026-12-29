import { useEffect, useState } from 'react'

/** Swap these to the circular Gope medallions when the files arrive. */
const ADAM_SRC = '/images/pscLeft.png'
const GOD_SRC = '/images/pscRight.png'

export interface PepeAnchors {
  adam: { x: number; y: number }
  god: { x: number; y: number }
}

interface Layout {
  size: number
  inset: number
  lowerRot: number
  upperRot: number
  lowerBottom: number
  anchors: PepeAnchors
}

function computeLayout(vw: number, vh: number): Layout {
  const portrait = vh >= vw
  const short = vh < 520
  const inset = portrait ? 12 : 14
  const lowerBottom = portrait ? 78 : 16
  const size = portrait
    ? Math.min(vw * 0.42, vh * 0.26, 210)
    : short
      ? Math.min(vh * 0.40, vw * 0.20, 168)
      : Math.min(vh * 0.30, vw * 0.20, 260)

  // Circle centers, inset from the corners so rotation never clips a square edge.
  const lowerCenter = { x: inset + size / 2, y: vh - lowerBottom - size / 2 }
  const upperCenter = { x: vw - inset - size / 2, y: inset + size / 2 }
  const diag = Math.atan2(upperCenter.y - lowerCenter.y, upperCenter.x - lowerCenter.x)

  // Unrotated finger points: adam at the circle's upper-right edge, god at the lower-left edge.
  const adamFingerAngle = -Math.PI / 4
  const godFingerAngle = (3 * Math.PI) / 4
  const lowerRot = ((diag - adamFingerAngle) * 180) / Math.PI
  const upperRot = ((diag + Math.PI - godFingerAngle) * 180) / Math.PI

  const radius = size / 2
  const adamFinger = {
    x: lowerCenter.x + Math.cos(diag) * radius,
    y: lowerCenter.y + Math.sin(diag) * radius,
  }
  const godFinger = {
    x: upperCenter.x + Math.cos(diag + Math.PI) * radius,
    y: upperCenter.y + Math.sin(diag + Math.PI) * radius,
  }

  return {
    size,
    inset,
    lowerBottom,
    lowerRot,
    upperRot,
    anchors: {
      adam: { x: (adamFinger.x / vw) * 100, y: (adamFinger.y / vh) * 100 },
      god: { x: (godFinger.x / vw) * 100, y: (godFinger.y / vh) * 100 },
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
      <div
        className="pepe-art pepe-art-lower"
        style={{
          width: layout.size,
          height: layout.size,
          left: layout.inset,
          bottom: layout.lowerBottom,
          transform: `rotate(${layout.lowerRot}deg)`,
        }}
      >
        <img src={ADAM_SRC} alt="" />
      </div>
      <div
        className="pepe-art pepe-art-upper"
        style={{
          width: layout.size,
          height: layout.size,
          right: layout.inset,
          top: layout.inset,
          transform: `rotate(${layout.upperRot}deg)`,
        }}
      >
        <img src={GOD_SRC} alt="" />
      </div>
    </>
  )
}
