/** GearHero — Industrial gear navigation hero section
 *
 * Large central gear that reveals satellite gears on click.
 * Satellites can open sub-sub-menus of 3 cogs each.
 * Uses nav_cog.svg + nav_cog_innard.png assets.
 *
 * Behavior:
 * - No rotation by default; gears spin with ease-in-out on click
 * - Satellites hidden until center cog clicked (spin-in entrance)
 * - Clicking a satellite opens 3 sub-sub-cogs + moves satellite toward center
 */

import { useState, useRef, useEffect, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'

export interface GearSubItem {
  id?: string
  label: string
  icon: React.ReactNode
  onClick?: () => void
  href?: string
  /** Toggle actions stay in the menu and do not navigate. */
  keepMenu?: boolean
  content?: React.ReactNode
  innardSrc?: string
  innardSpin?: number
  innardBg?: string
  /** CSS object-position when a centered cover crop would cut off a face. */
  innardPosition?: string
  /** Marks the wallet that is currently connected. */
  highlighted?: boolean
}

export interface GearNavItem {
  label: string
  icon: React.ReactNode
  onClick?: () => void
  href?: string
  subItems?: GearSubItem[]
  /** Override innard image for this satellite (e.g. whirlpool.png) */
  innardSrc?: string
  /** Animated WebP used ahead of innardSrc when motion is allowed. */
  innardWebp?: string
  /** Still frame shown when the user prefers reduced motion. */
  innardPoster?: string
  /** Slowly spin the innard image (degrees per second) */
  innardSpin?: number
  /** CSS object-position when a centered cover crop would cut off a face. */
  innardPosition?: string
  /** Short text drawn on the satellite, used for the connected address. */
  badge?: string
  /** Placeholder: drawn in grey, opens to show its sub-cogs, but they do nothing. */
  comingSoon?: boolean
}

export interface GearHeroProps {
  title: string
  subtitle?: string
  items: GearNavItem[]
  backgroundImage?: string
  cogSrc?: string
  innardSrc?: string
  className?: string
  /** Called when a sub-cog is clicked with the sub-item data */
  onNavigate?: (parentItem: GearNavItem, subItem: GearSubItem, parentIndex: number, subIndex: number) => void
}

/**
 * Inner face opening of nav_cog.svg, measured on a 1000×1000 render.
 * The hole diameter is 688px, so the opening is 0.688 of the cog box.
 * The innard circle is 0.712 so its edge sits just under the rim and no gap shows.
 */
const COG_FACE_RATIO = 0.688
/** Slightly larger than the measured opening so the image edge sits under the rim. */
const COG_INNARD_RATIO = COG_FACE_RATIO + 0.024

const COMING_SOON_STYLE: React.CSSProperties = { filter: 'grayscale(1) brightness(0.82)', opacity: 0.78 }

/** Picture-ready innard. The image covers the measured face circle. */
function CogInnard({
  src,
  webpSrc,
  posterSrc,
  spin,
  objectPosition,
}: {
  src: string
  webpSrc?: string
  posterSrc?: string
  spin?: number
  objectPosition?: string
}) {
  const reduceMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const imgSrc = reduceMotion && posterSrc ? posterSrc : src
  return (
    <picture style={{ display: 'block', width: '100%', height: '100%' }}>
      {!reduceMotion && webpSrc ? <source srcSet={webpSrc} type="image/webp" /> : null}
      <img
        src={imgSrc}
        alt=""
        className="w-full h-full object-cover"
        style={{
          borderRadius: '50%',
          objectFit: 'cover',
          objectPosition: objectPosition || 'center',
          ...(spin ? { animation: `innardSpin ${360 / spin}s linear infinite` } : {}),
        }}
        draggable={false}
        decoding="async"
      />
    </picture>
  )
}

/** Cog visual — outer SVG gear + inner circle image + content overlay */
function Cog({
  size,
  cogSrc,
  rotation = 0,
  innardSrc,
  innardSpin,
  innardBg,
  innardOpacity,
  innardWebp,
  innardPoster,
  innardPosition,
  spinMs = 800,
  children,
}: {
  size: number
  cogSrc: string
  innardSrc?: string
  innardSpin?: number
  innardBg?: string
  innardOpacity?: number
  innardWebp?: string
  innardPoster?: string
  innardPosition?: string
  rotation?: number
  spinMs?: number
  children?: React.ReactNode
}) {
  const innardSize = size * COG_INNARD_RATIO
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <motion.img
        src={cogSrc}
        alt=""
        className="absolute inset-0 w-full h-full z-10 pointer-events-none"
        style={{ filter: 'drop-shadow(0 4px 12px rgba(0,0,0,0.5))' }}
        animate={{ rotate: rotation }}
        transition={{ duration: spinMs / 1000, ease: [0.4, 0, 0.2, 1] }}
        draggable={false}
      />
      {innardSrc && (
        <div
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full overflow-hidden z-0"
          style={{ width: innardSize, height: innardSize, backgroundColor: innardBg || '#0e2433', opacity: innardOpacity ?? 1 }}
        >
          <CogInnard src={innardSrc} webpSrc={innardWebp} posterSrc={innardPoster} spin={innardSpin} objectPosition={innardPosition} />
        </div>
      )}
      {children && (
        <div className="absolute inset-0 flex flex-col items-center justify-center z-20 pointer-events-none">
          {children}
        </div>
      )}
    </div>
  )
}

export default function GearHero({
  items,
  backgroundImage,
  cogSrc = '/images/nav_cog.svg',
  innardSrc = '/images/nav_cog_innard.png',
  className = '',
  transparentBg = false,
  onNavigate,
  onMenuToggle,
  lightningStep = -1,
  twitchEnabled = false,
}: GearHeroProps & { transparentBg?: boolean; onMenuToggle?: (open: boolean) => void; lightningStep?: number; twitchEnabled?: boolean }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [centerRotation, setCenterRotation] = useState(0)
  const [satRotations, setSatRotations] = useState<number[]>(() => items.map(() => 0))
  const [activeSubmenu, setActiveSubmenu] = useState<number | null>(null)
  const [subRotations, setSubRotations] = useState<number[]>([0, 0, 0])
  const containerRef = useRef<HTMLDivElement>(null)

  // Close on outside click
  useEffect(() => {
    if (!menuOpen) return
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setMenuOpen(false)
        setActiveSubmenu(null)
        onMenuToggle?.(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [menuOpen])

  const handleCenterClick = () => {
    const opening = !menuOpen
    // Center: clockwise (+)
    setCenterRotation(r => r + 360)
    if (opening) {
      // Satellites: counter-clockwise (-), staggered
      setSatRotations(items.map((_, i) => -360 - i * 30))
    }
    setMenuOpen(opening)
    setActiveSubmenu(null)
    onMenuToggle?.(opening)
  }

  const handleSatelliteClick = (index: number, item: GearNavItem) => {
    if (item.subItems && item.subItems.length > 0) {
      const opening = activeSubmenu !== index
      // Satellite: counter-clockwise (-), center reacts clockwise (+)
      setSatRotations(prev => {
        const next = [...prev]
        next[index] = prev[index] - 180
        return next
      })
      setCenterRotation(r => r + 90)
      if (opening) {
        // Sub-cogs: clockwise (+)
        setSubRotations([360, 360 + 40, 360 + 80])
      }
      setActiveSubmenu(opening ? index : null)
    } else {
      item.onClick?.()
    }
  }

  const handleSubClick = (subItem: GearSubItem, subIdx: number) => {
    if (activeSubmenu !== null && items[activeSubmenu]?.comingSoon) return
    // Sub-cog: clockwise (+), parent satellite reacts counter-clockwise (-)
    setSubRotations(prev => {
      const next = [...prev]
      next[subIdx] = prev[subIdx] + 180
      return next
    })
    const parentIdx = activeSubmenu
    if (parentIdx !== null) {
      setSatRotations(prev => {
        const next = [...prev]
        next[parentIdx] = prev[parentIdx] - 90
        return next
      })
      setCenterRotation(r => r + 45)
    }
    if (subItem.href) {
      window.open(subItem.href, '_blank', 'noopener')
      // Keep menu open for external links so user can navigate more
      return
    }
    if (subItem.keepMenu) {
      subItem.onClick?.()
      return
    }
    subItem.onClick?.()

    // Close menu + trigger navigation (internal pages only)
    setTimeout(() => {
      setMenuOpen(false)
      setActiveSubmenu(null)
      if (onNavigate && parentIdx !== null) {
        onNavigate(items[parentIdx], subItem, parentIdx, subIdx)
      }
    }, 400) // Brief delay so spin animation is visible
  }

  // Responsive scaling — shrink on mobile
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1024,
    h: typeof window !== 'undefined' ? window.innerHeight : 800,
  }))
  useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight })
    window.addEventListener('resize', onResize)
    window.addEventListener('orientationchange', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
      window.removeEventListener('orientationchange', onResize)
    }
  }, [])
  const scale = useMemo(() => {
    const { w, h } = viewport
    // Open menu visual diameter is about 690 * scale. Fit the shorter side, including phone landscape.
    const fit = Math.min(w, h) / 820
    let widthScale = 1
    if (w < 480) widthScale = 0.45
    else if (w < 640) widthScale = 0.55
    else if (w < 768) widthScale = 0.65
    else if (w < 1024) widthScale = 0.8
    return Math.max(0.34, Math.min(1, widthScale, fit))
  }, [viewport])

  const radius = 280 * scale
  const subRadius = 120 * scale
  const pullInRadius = 220 * scale
  const angleStep = (Math.PI * 2) / items.length
  const startAngle = -Math.PI * 0.75

  // Two clockwise halves, matching the dual lightning streaks.
  const fxMenuOpen = activeSubmenu !== null && items[activeSubmenu]?.label === 'Effects'
  const halves = useMemo(() => {
    const sats = items.map((_, i) => {
      const a = startAngle + angleStep * i
      return { idx: i, x: Math.cos(a), y: Math.sin(a), angle: (a + Math.PI / 2 + Math.PI * 2) % (Math.PI * 2) }
    }).sort((a, b) => a.angle - b.angle)
    const nodes: { idx: number; x: number; y: number }[] = []
    for (const sat of sats) {
      nodes.push(sat)
      if (fxMenuOpen && items[sat.idx]?.label === 'Effects') {
        nodes.push({ idx: sat.idx, x: sat.x, y: sat.y }, { idx: sat.idx, x: sat.x, y: sat.y }, { idx: sat.idx, x: sat.x, y: sat.y })
      }
    }
    const nearest = (x: number, y: number) => {
      let best = 0
      let bestDist = Infinity
      nodes.forEach((node, i) => {
        const dist = Math.hypot(node.x - x, node.y - y)
        if (dist < bestDist) { bestDist = dist; best = i }
      })
      return best
    }
    // Top-right and bottom-left corners, in the same screen space as the ring.
    let godStart = nearest(1, -1)
    let adamStart = nearest(-1, 1)
    if (godStart === adamStart) adamStart = (adamStart + 1) % nodes.length
    const half = (start: number, stop: number) => {
      const out: number[] = []
      let i = start
      while (i !== stop) {
        out.push(nodes[i].idx)
        i = (i + 1) % nodes.length
      }
      return out
    }
    return { god: half(godStart, adamStart), adam: half(adamStart, godStart) }
  }, [items, startAngle, angleStep, fxMenuOpen])

  const halfLen = Math.max(halves.god.length, halves.adam.length)
  const touchedSats = new Set<number>()
  if (twitchEnabled && lightningStep >= 0 && lightningStep < halfLen) {
    if (lightningStep < halves.god.length) touchedSats.add(halves.god[lightningStep])
    if (lightningStep < halves.adam.length) touchedSats.add(halves.adam[lightningStep])
  }
  const allTouched = twitchEnabled && lightningStep >= halfLen

  return (
    <section
      className={`relative w-full h-full flex items-center justify-center overflow-hidden pointer-events-none ${className}`}
      style={transparentBg ? { background: 'transparent' } : {
        background: backgroundImage
          ? `url(${backgroundImage}) center/cover no-repeat`
          : 'linear-gradient(135deg, #0f1923 0%, #1a2a3a 30%, #0d1b2a 70%, #0a1628 100%)',
      }}
    >
      {!transparentBg && (
        <>
          <div className="absolute inset-0 bg-black/30" />
        </>
      )}

      {/* Gear assembly */}
      <div
        ref={containerRef}
        className="relative z-10"
        style={{ width: radius * 2 + 280, height: radius * 2 + 280 }}
      >
        {/* Center gear — highest z-index */}
        <div
          data-cog-center=""
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 cursor-pointer z-30 pointer-events-auto"
          style={{ touchAction: 'pan-y' }}
          onClick={handleCenterClick}
        >
          <Cog size={300 * scale} cogSrc={cogSrc} innardSrc={innardSrc} rotation={centerRotation + (menuOpen && allTouched ? -90 : 0)} />
        </div>

        {/* Satellite gears — only visible when menu is open */}
        {/* Sub-cogs layer — z-0, rendered BEFORE satellites so they're behind */}
        <AnimatePresence>
          {menuOpen && items.map((item, i) => {
            if (activeSubmenu !== i || !item.subItems) return null
            const angle = startAngle + angleStep * i
            const r = pullInRadius
            const satCenterX = Math.cos(angle) * r
            const satCenterY = Math.sin(angle) * r

            return item.subItems.slice(0, 3).map((sub, si) => {
              const subAngleBase = angle
              const subSpread = Math.PI * 0.35
              const subAngle = subAngleBase + (si - ((item.subItems?.length ?? 1) - 1) / 2) * subSpread
              const sx = satCenterX + Math.cos(subAngle) * subRadius
              const sy = satCenterY + Math.sin(subAngle) * subRadius
              const subSize = 85 * scale

              return (
                <motion.div
                  key={`sub-${i}-${si}`}
                  data-cog-fx-sub={item.label === 'Effects' ? String(si) : undefined}
                  className="absolute left-1/2 top-1/2 z-0"
                  initial={{ x: satCenterX - subSize / 2, y: satCenterY - subSize / 2, opacity: 0, scale: 0.1 }}
                  animate={{
                    x: sx - subSize / 2,
                    y: sy - subSize / 2,
                    opacity: 1,
                    scale: 1,
                  }}
                  exit={{ x: satCenterX - subSize / 2, y: satCenterY - subSize / 2, opacity: 0, scale: 0.1 }}
                  transition={{
                    type: 'spring',
                    stiffness: 250,
                    damping: 18,
                    delay: si * 0.06,
                  }}
                >
                  <div
                    className={`${item.comingSoon ? 'cursor-not-allowed' : 'cursor-pointer'} pointer-events-auto`}
                    title={item.comingSoon ? `${sub.label}: not started yet` : undefined}
                    style={{
                      touchAction: 'pan-y',
                      ...(item.comingSoon ? COMING_SOON_STYLE : {}),
                      ...(item.label === 'Effects' ? {
                        filter: sub.label.endsWith(' off') ? 'grayscale(1) brightness(0.82)' : 'none',
                        opacity: sub.label.endsWith(' off') ? 0.78 : 1,
                        transition: 'filter 150ms ease, opacity 150ms ease',
                      } : {}),
                      ...(sub.highlighted ? { filter: 'drop-shadow(0 0 8px #e8c56a)' } : {}),
                    }}
                    role={item.label === 'Effects' ? 'button' : sub.href ? 'link' : undefined}
                    tabIndex={item.label === 'Effects' || sub.href ? 0 : undefined}
                    aria-pressed={item.label === 'Effects' ? !sub.label.endsWith(' off') : undefined}
                    aria-label={sub.href || item.label === 'Effects' || item.label === 'Connect Wallet' ? sub.label : undefined}
                    data-wallet-sub={item.label === 'Connect Wallet' ? sub.id : undefined}
                    onKeyDown={item.label === 'Effects' || sub.href ? (e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        handleSubClick(sub, si)
                      }
                    } : undefined}
                    onClick={() => handleSubClick(sub, si)}
                  >
                    <motion.div whileHover={item.comingSoon ? undefined : { scale: 1.12 }}>
                      <Cog size={subSize} cogSrc={cogSrc} innardSrc={sub.innardSrc || innardSrc} innardSpin={sub.innardSpin} innardBg={sub.innardBg} innardPosition={sub.innardPosition} rotation={subRotations[si]} />
                    </motion.div>
                  </div>
                </motion.div>
              )
            })
          })}
        </AnimatePresence>

        {/* Satellite cogs layer — z-10, rendered AFTER sub-cogs so they're in front */}
        <AnimatePresence>
          {menuOpen && items.map((item, i) => {
            const angle = startAngle + angleStep * i
            const isActive = activeSubmenu === i
            const r = isActive ? pullInRadius : radius
            const x = Math.cos(angle) * r
            const y = Math.sin(angle) * r
            const satSize = 130 * scale

            return (
              <motion.div
                key={`sat-${i}`}
                data-cog-sat={String(i)}
                data-cog-effects={item.label === 'Effects' ? '1' : undefined}
                data-cog-wallet={item.label === 'Connect Wallet' ? '1' : undefined}
                className="absolute left-1/2 top-1/2 z-10"
                initial={{ x: 0, y: 0, opacity: 0, scale: 0.2 }}
                animate={{
                  x: x - satSize / 2,
                  y: y - satSize / 2,
                  opacity: 1,
                  scale: 1,
                }}
                exit={{ x: 0, y: 0, opacity: 0, scale: 0.2 }}
                transition={{
                  type: 'spring',
                  stiffness: 200,
                  damping: 20,
                  ...(activeSubmenu !== null ? {} : { delay: i * 0.07 }),
                }}
              >
                <div
                  className="cursor-pointer pointer-events-auto"
                  style={{ touchAction: 'pan-y', ...(item.comingSoon ? COMING_SOON_STYLE : {}) }}
                  onClick={() => handleSatelliteClick(i, item)}
                  title={item.comingSoon ? 'Next game: not started yet' : undefined}
                  aria-label={item.comingSoon ? `${item.label}, next game, not started yet` : item.badge ? `${item.label} ${item.badge}` : item.label}
                >
                  <motion.div
                    animate={{ scale: isActive ? 0.9 : 1 }}
                    transition={{ type: 'spring', stiffness: 300 }}
                    whileHover={{ scale: 1.1 }}
                  >
                    <Cog size={satSize} cogSrc={cogSrc} innardSrc={item.innardSrc || innardSrc} innardWebp={item.innardWebp} innardPoster={item.innardPoster} innardSpin={item.innardSpin} innardPosition={item.innardPosition} rotation={satRotations[i] + (touchedSats.has(i) ? 25 : 0)} spinMs={touchedSats.has(i) ? 180 : 800}>
                      {item.badge ? (
                        <span style={{
                          marginTop: satSize * 0.42,
                          padding: '1px 5px',
                          borderRadius: 4,
                          background: 'rgba(14,20,32,0.82)',
                          color: '#f0e6d0',
                          fontFamily: "'DM Mono', monospace",
                          fontSize: Math.max(8, 11 * scale),
                          fontWeight: 700,
                          letterSpacing: 0,
                        }}>{item.badge}</span>
                      ) : null}
                    </Cog>
                  </motion.div>
                </div>
              </motion.div>
            )
          })}
        </AnimatePresence>
      </div>

      <style>{`
        @keyframes innardSpin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
      `}</style>
    </section>
  )
}
