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

interface Layout {
  size: number
  inset: number
  lowerBottom: number
}

function computeLayout(vw: number, vh: number): Layout {
  const portrait = vh >= vw
  const short = vh < 520
  return {
    inset: portrait ? 12 : 14,
    lowerBottom: portrait ? 78 : 16,
    size: portrait
      ? Math.min(vw * 0.42, vh * 0.26, 210)
      : short
        ? Math.min(vh * 0.40, vw * 0.20, 168)
        : Math.min(vh * 0.30, vw * 0.20, 260),
  }
}

function Medallion({
  art,
  className,
  style,
}: {
  art: { webp: string; fallback: string; poster: string }
  className: string
  style: React.CSSProperties
}) {
  return (
    <div className={className} style={style}>
      <picture>
        <source srcSet={art.poster} type="image/webp" media="(prefers-reduced-motion: reduce)" />
        <source srcSet={art.webp} type="image/webp" />
        <img src={art.fallback} alt="" />
      </picture>
    </div>
  )
}

export default function PepePair() {
  const [layout, setLayout] = useState<Layout>(() =>
    computeLayout(typeof window === 'undefined' ? 1280 : window.innerWidth, typeof window === 'undefined' ? 800 : window.innerHeight),
  )

  useEffect(() => {
    const update = () => setLayout(computeLayout(window.innerWidth, window.innerHeight))
    update()
    window.addEventListener('resize', update)
    window.addEventListener('orientationchange', update)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('orientationchange', update)
    }
  }, [])

  return (
    <>
      <Medallion
        art={ADAM}
        className="pepe-art pepe-art-lower"
        style={{ width: layout.size, height: layout.size, left: layout.inset, bottom: layout.lowerBottom }}
      />
      <Medallion
        art={GOD}
        className="pepe-art pepe-art-upper"
        style={{ width: layout.size, height: layout.size, right: layout.inset, top: layout.inset }}
      />
    </>
  )
}
