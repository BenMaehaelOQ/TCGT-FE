import { useEffect, useState } from 'react'

/**
 * Hero medallions. Animated loops can replace these paths later:
 * webp = animated WebP, fallback = GIF or PNG, poster = still frame.
 * Until those files arrive, the static circle art is used for all three.
 */
const ADAM = {
  webp: '/images/gope_adam_circle.webp',
  fallback: '/images/gope_adam_circle.png',
  poster: '/images/gope_adam_circle.png',
}
const GOD = {
  webp: '/images/gope_god_circle.webp',
  fallback: '/images/gope_god_circle.png',
  poster: '/images/gope_god_circle.png',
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
  reduceMotion,
}: {
  art: { webp: string; fallback: string; poster: string }
  className: string
  style: React.CSSProperties
  reduceMotion: boolean
}) {
  return (
    <div className={className} style={style}>
      <picture>
        {!reduceMotion && <source srcSet={art.webp} type="image/webp" />}
        <img src={reduceMotion ? art.poster : art.fallback} alt="" />
      </picture>
    </div>
  )
}

export default function PepePair() {
  const [layout, setLayout] = useState<Layout>(() =>
    computeLayout(typeof window === 'undefined' ? 1280 : window.innerWidth, typeof window === 'undefined' ? 800 : window.innerHeight),
  )
  const [reduceMotion, setReduceMotion] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )

  useEffect(() => {
    const update = () => setLayout(computeLayout(window.innerWidth, window.innerHeight))
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onMotion = () => setReduceMotion(motion.matches)
    update()
    window.addEventListener('resize', update)
    window.addEventListener('orientationchange', update)
    motion.addEventListener('change', onMotion)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('orientationchange', update)
      motion.removeEventListener('change', onMotion)
    }
  }, [])

  return (
    <>
      <Medallion
        art={ADAM}
        className="pepe-art pepe-art-lower"
        reduceMotion={reduceMotion}
        style={{ width: layout.size, height: layout.size, left: layout.inset, bottom: layout.lowerBottom }}
      />
      <Medallion
        art={GOD}
        className="pepe-art pepe-art-upper"
        reduceMotion={reduceMotion}
        style={{ width: layout.size, height: layout.size, right: layout.inset, top: layout.inset }}
      />
    </>
  )
}
