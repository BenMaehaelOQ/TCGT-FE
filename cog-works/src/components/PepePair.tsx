import { useEffect, useState } from 'react'

const ADAM = {
  webp: '/images/gope_adam_sway.webp',
  fallback: '/images/gope_adam_sway.gif',
  poster: '/images/gope_adam_poster.webp',
}
const GOD = {
  webp: '/images/gope_god_sway.webp',
  fallback: '/images/gope_god_sway.gif',
  poster: '/images/gope_god_poster.webp',
}

/** Pointing fingertip in each medallion, as a percentage of its box. Averaged over the sway loop. */
const ADAM_FINGERTIP = { x: 90.5, y: 22.8 }
const GOD_FINGERTIP = { x: 5.0, y: 70.2 }

interface Layout {
  size: number
  inset: number
}

function cogScale(w: number, h: number) {
  const fit = Math.min(w, h) / 820
  let widthScale = 1
  if (w < 480) widthScale = 0.45
  else if (w < 640) widthScale = 0.55
  else if (w < 768) widthScale = 0.65
  else if (w < 1024) widthScale = 0.8
  return Math.max(0.34, Math.min(1, widthScale, fit))
}

function computeLayout(vw: number, vh: number): Layout {
  const inset = vw < 480 || vh < 520 ? 8 : 12
  const scale = cogScale(vw, vh)
  // Open menu reaches the satellite rim: orbit 280 plus half of a 130px satellite.
  const menuR = (280 + 65) * scale + 10
  const cx = vw / 2
  const cy = vh / 2
  const walletLeft = vw - 24 - Math.min(220, vw * 0.62)
  let size = Math.min(vw * 0.30, vh * 0.28, vw >= 900 && vh >= 700 ? 188 : 156)

  const fits = (s: number) => {
    const adam = { x: inset + s / 2, y: vh - inset - s / 2 }
    const god = { x: vw - inset - s / 2, y: inset + s / 2 }
    const clearMenu = (p: { x: number; y: number }) => Math.hypot(p.x - cx, p.y - cy) >= menuR + s / 2
    const clearWallet = inset + s <= walletLeft - 8
    return clearMenu(adam) && clearMenu(god) && clearWallet
  }
  while (size > 52 && !fits(size)) size -= 2
  return { size, inset }
}

function Medallion({
  art,
  className,
  style,
  label,
  fingertip,
  fingertipOf,
}: {
  art: { webp: string; fallback: string; poster: string }
  className: string
  style: React.CSSProperties
  label: string
  fingertip: { x: number; y: number }
  fingertipOf: 'adam' | 'god'
}) {
  return (
    <div className={className} style={style} aria-label={label} role="img">
      <picture>
        <source srcSet={art.poster} type="image/webp" media="(prefers-reduced-motion: reduce)" />
        <source srcSet={art.webp} type="image/webp" />
        <img src={art.fallback} alt="" />
      </picture>
      {/* Zero-size marker: LightningBolt starts its streaks here. */}
      <span
        data-pepe-fingertip={fingertipOf}
        aria-hidden="true"
        style={{ position: 'absolute', left: `${fingertip.x}%`, top: `${fingertip.y}%`, width: 0, height: 0 }}
      />
    </div>
  )
}

export interface PepeAnchors {
  adam: { x: number; y: number }
  god: { x: number; y: number }
}

export default function PepePair({
  visible,
  onAnchors,
}: {
  visible: boolean
  onAnchors?: (anchors: PepeAnchors) => void
}) {
  const [layout, setLayout] = useState<Layout>(() =>
    computeLayout(typeof window === 'undefined' ? 1280 : window.innerWidth, typeof window === 'undefined' ? 800 : window.innerHeight),
  )

  useEffect(() => {
    const update = () => {
      const next = computeLayout(window.innerWidth, window.innerHeight)
      setLayout(next)
      const vw = window.innerWidth
      const vh = window.innerHeight
      onAnchors?.({
        adam: { x: ((next.inset + next.size / 2) / vw) * 100, y: ((vh - next.inset - next.size / 2) / vh) * 100 },
        god: { x: ((vw - next.inset - next.size / 2) / vw) * 100, y: ((next.inset + next.size / 2) / vh) * 100 },
      })
    }
    update()
    window.addEventListener('resize', update)
    window.addEventListener('orientationchange', update)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('orientationchange', update)
    }
  }, [onAnchors])

  if (!visible) return null

  return (
    <>
      <Medallion
        art={ADAM}
        label="Adam"
        className="pepe-art pepe-art-lower"
        fingertip={ADAM_FINGERTIP}
        fingertipOf="adam"
        style={{ width: layout.size, height: layout.size, left: layout.inset, bottom: layout.inset }}
      />
      <Medallion
        art={GOD}
        label="God"
        className="pepe-art pepe-art-upper"
        fingertip={GOD_FINGERTIP}
        fingertipOf="god"
        style={{ width: layout.size, height: layout.size, right: layout.inset, top: layout.inset }}
      />
    </>
  )
}
