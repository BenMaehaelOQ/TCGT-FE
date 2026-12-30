import { Children, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'

interface SnapCarouselProps {
  labels: string[]
  children: ReactNode
  /** Use the carousel below this width, or when the viewport is short. */
  compactBelow?: number
  shortBelow?: number
  className?: string
  desktopStyle?: CSSProperties
}

function useCompact(compactBelow: number, shortBelow: number) {
  const [compact, setCompact] = useState(() => {
    if (typeof window === 'undefined') return false
    return window.innerWidth < compactBelow || window.innerHeight < shortBelow
  })
  useEffect(() => {
    const update = () => setCompact(window.innerWidth < compactBelow || window.innerHeight < shortBelow)
    update()
    window.addEventListener('resize', update)
    window.addEventListener('orientationchange', update)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('orientationchange', update)
    }
  }, [compactBelow, shortBelow])
  return compact
}

export default function SnapCarousel({
  labels,
  children,
  compactBelow = 980,
  shortBelow = 560,
  className,
  desktopStyle,
}: SnapCarouselProps) {
  const compact = useCompact(compactBelow, shortBelow)
  const scrollerRef = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState(0)
  const slides = useMemo(() => Children.toArray(children), [children])

  useEffect(() => {
    const el = scrollerRef.current
    if (!el || !compact) return
    const onScroll = () => {
      const width = el.clientWidth || 1
      const next = Math.round(el.scrollLeft / width)
      setActive(Math.max(0, Math.min(slides.length - 1, next)))
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    onScroll()
    return () => el.removeEventListener('scroll', onScroll)
  }, [compact, slides.length])

  const goTo = (index: number) => {
    const el = scrollerRef.current
    if (!el) return
    el.scrollTo({ left: index * el.clientWidth, behavior: 'smooth' })
  }

  if (!compact) {
    return <div className={className} style={desktopStyle}>{children}</div>
  }

  return (
    <div className={`snap-carousel ${className || ''}`}>
      <div className="snap-carousel-hints" role="tablist" aria-label="Sections">
        {labels.map((label, i) => (
          <button
            key={label}
            type="button"
            role="tab"
            aria-selected={active === i}
            className={`snap-pill ${active === i ? 'is-active' : ''}`}
            onClick={() => goTo(i)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="snap-swipe-hint" aria-hidden="true">
        <span>Swipe</span>
        <span className="snap-chevron">›</span>
      </div>
      <div ref={scrollerRef} className="snap-track">
        {slides.map((slide, i) => (
          <div key={labels[i] || i} className="snap-slide">
            {slide}
          </div>
        ))}
      </div>
      <div className="snap-dots" aria-hidden="true">
        {labels.map((label, i) => (
          <button
            key={label}
            type="button"
            className={`snap-dot ${active === i ? 'is-active' : ''}`}
            aria-label={label}
            onClick={() => goTo(i)}
          />
        ))}
      </div>
    </div>
  )
}
