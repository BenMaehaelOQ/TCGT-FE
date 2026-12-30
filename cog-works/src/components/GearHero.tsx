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
  /** Dim the face when a toggle is off. */
  innardOpacity?: number
  /** CSS object-position when a centered cover crop would cut off a face. */
  innardPosition?: string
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
        transition={{ duration: 0.8, ease: [0.4, 0, 0.2, 1] }}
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
  onCenterClick,
  onMenuToggle,
  lightningStep = -1,
  twitchEnabled = false,
}: GearHeroProps & { transparentBg?: boolean; onCenterClick?: () => void; onMenuToggle?: (open: boolean) => void; lightningStep?: number; twitchEnabled?: boolean }) {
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
    // If external handler provided (e.g. return to nav), use it
    if (onCenterClick) { onCenterClick(); return }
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

  // Original zap twitch: the satellite the lightning is touching kicks +25°,
  // and the center turns -90° once every satellite has been touched.
  const touchedSatIdx = useMemo(() => {
    if (!twitchEnabled || lightningStep < 0 || lightningStep >= items.length) return -1
    const sats = items.map((_, i) => {
      const a = startAngle + angleStep * i
      return { angle: a, idx: i }
    }).sort((a, b) => a.angle - b.angle)
    const adamAngle = Math.atan2(0.72 - 0.48, 0.20 - 0.50)
    let nearestIdx = 0, nearestDiff = Infinity
    sats.forEach((s, i) => {
      const d = Math.abs(s.angle - adamAngle)
      if (d < nearestDiff) { nearestDiff = d; nearestIdx = i }
    })
    const step = lightningStep % sats.length
    return sats[(nearestIdx + step) % sats.length].idx
  }, [twitchEnabled, lightningStep, items.length, startAngle, angleStep])

  const allTouched = twitchEnabled && lightningStep >= items.length

  return (
    <section
      className={`relative w-full h-screen flex items-center justify-center overflow-hidden pointer-events-none ${className}`}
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
              const subAngle = subAngleBase + (si - 1) * subSpread
              const sx = satCenterX + Math.cos(subAngle) * subRadius
              const sy = satCenterY + Math.sin(subAngle) * subRadius
              const subSize = 85 * scale

              return (
                <motion.div
                  key={`sub-${i}-${si}`}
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
                    className="cursor-pointer pointer-events-auto"
                    style={{ touchAction: 'pan-y' }}
                    onClick={() => handleSubClick(sub, si)}
                  >
                    <motion.div whileHover={{ scale: 1.12 }}>
                      <Cog size={subSize} cogSrc={cogSrc} innardSrc={sub.innardSrc || innardSrc} innardSpin={sub.innardSpin} innardBg={sub.innardBg} innardOpacity={sub.innardOpacity} innardPosition={sub.innardPosition} rotation={subRotations[si]}>
                        {item.label === 'Effects' && (
                          <span style={{
                            marginTop: subSize * 0.34,
                            fontSize: Math.max(9, 11 * scale),
                            fontWeight: 700,
                            letterSpacing: '0.04em',
                            color: sub.label.endsWith(' off') ? '#f3d0d0' : '#d9ffe8',
                            background: sub.label.endsWith(' off') ? 'rgba(90, 28, 36, 0.92)' : 'rgba(18, 78, 52, 0.92)',
                            borderRadius: 999,
                            padding: '1px 5px',
                            fontFamily: "'DM Mono', monospace",
                            lineHeight: 1.2,
                            textShadow: '0 1px 1px #000',
                          }}>
                            {sub.label.endsWith(' off') ? 'OFF' : 'ON'}
                          </span>
                        )}
                      </Cog>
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
                  style={{ touchAction: 'pan-y' }}
                  onClick={() => handleSatelliteClick(i, item)}
                >
                  <motion.div
                    animate={{ scale: isActive ? 0.9 : 1 }}
                    transition={{ type: 'spring', stiffness: 300 }}
                    whileHover={{ scale: 1.1 }}
                  >
                    <Cog size={satSize} cogSrc={cogSrc} innardSrc={item.innardSrc || innardSrc} innardWebp={item.innardWebp} innardPoster={item.innardPoster} innardSpin={item.innardSpin} innardPosition={item.innardPosition} rotation={satRotations[i] + (touchedSatIdx === i ? 25 : 0)} />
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
