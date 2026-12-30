import { useState, useEffect, useMemo, useCallback, type Dispatch, type SetStateAction } from 'react'
import { motion } from 'framer-motion'

/** Generate a randomized lightning bolt path from origin toward target center */
function generateBolt(
  startX: number, startY: number,
  endX: number, endY: number,
  segments: number = 8
): string {
  const points: [number, number][] = [[startX, startY]]
  for (let i = 1; i <= segments; i++) {
    const t = i / segments
    const baseX = startX + (endX - startX) * t
    const baseY = startY + (endY - startY) * t
    // Random perpendicular offset — bigger in middle, smaller at ends
    const spread = Math.sin(t * Math.PI) * 12
    const offsetX = (Math.random() - 0.5) * spread
    const offsetY = (Math.random() - 0.5) * spread
    points.push([baseX + offsetX, baseY + offsetY])
  }
  return 'M ' + points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' L ')
}

/** Generate a fork/branch off a main bolt */
function generateFork(
  mainPoints: string,
  forkAt: number, // 0-1 along the bolt
  endX: number, endY: number
): string {
  // Parse the main path to find the fork point
  const coords = mainPoints.replace('M ', '').split(' L ').map(s => {
    const [x, y] = s.trim().split(' ').map(Number)
    return [x, y] as [number, number]
  })
  const idx = Math.floor(forkAt * (coords.length - 1))
  const [fx, fy] = coords[idx]
  // Fork toward endX/endY with fewer segments
  return generateBolt(fx, fy, endX + (Math.random() - 0.5) * 15, endY + (Math.random() - 0.5) * 15, 5)
}

/** Lightning bolts between Adam and God Pepe fingers.
 *  Restored from the implementation present at 9ec6987^ (same bolt math as main).
 *  `draw` hides the bolts while the touch sequence still runs for the cog twitch. */
export default function LightningBolt({ visible, draw = true, satCount = 6, touchStep, setTouchStep, adamX = 20, adamY = 72, godX = 68, godY = 28 }: { visible: boolean; draw?: boolean; satCount?: number; touchStep: number; setTouchStep: Dispatch<SetStateAction<number>>; adamX?: number; adamY?: number; godX?: number; godY?: number }) {
  // Origins default to the unrotated fingertips, then follow the measured pepe corners.
  const cx = 50, cy = 48

  // Satellite positions in viewBox 0-100 coords (mirror GearHero layout)
  const sats = useMemo(() => {
    const startAngle = -Math.PI * 0.75
    const angleStep = (Math.PI * 2) / satCount
    const r = 19 // ~radius in viewBox % units
    return Array.from({ length: satCount }, (_, i) => {
      const a = startAngle + angleStep * i
      return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r * (100 / 100), angle: a }
    }).sort((a, b) => a.angle - b.angle)
  }, [satCount])

  // Step through satellites: -1=off, 0..N-1=targeting sat, N=targeting center
  useEffect(() => {
    if (!visible) { setTouchStep(-1); return }
    const t = setTimeout(() => setTouchStep(0), 500)
    return () => clearTimeout(t)
  }, [visible])
  useEffect(() => {
    if (touchStep < 0) return
    if (touchStep > sats.length) {
      // All touched + reached center → reset for next cycle
      const t = setTimeout(() => setTouchStep(0), 800)
      return () => clearTimeout(t)
    }
    const t = setTimeout(() => setTouchStep(s => s + 1), 250)
    return () => clearTimeout(t)
  }, [touchStep, sats.length])

  // Build CW path from a finger through satellites to center
  const buildCWPath = useCallback((fingerX: number, fingerY: number) => {
    // Find nearest satellite
    let nearestIdx = 0, nearestDist = Infinity
    sats.forEach((s, i) => {
      const d = Math.sqrt((s.x - fingerX) ** 2 + (s.y - fingerY) ** 2)
      if (d < nearestDist) { nearestDist = d; nearestIdx = i }
    })
    // Order CW starting from nearest
    const ordered = []
    for (let i = 0; i < sats.length; i++) {
      ordered.push(sats[(nearestIdx + i) % sats.length])
    }
    return ordered
  }, [sats])

  const adamPath = useMemo(() => buildCWPath(adamX, adamY), [buildCWPath, adamX, adamY])
  const godPath = useMemo(() => buildCWPath(godX, godY), [buildCWPath, godX, godY])

  // Current origin + target for each bolt — chains from sat to sat
  const adamFrom = touchStep <= 0 ? { x: adamX, y: adamY } :
    touchStep > sats.length ? adamPath[adamPath.length - 1] :
    adamPath[touchStep - 1]
  const adamTarget = touchStep >= sats.length ? { x: cx, y: cy } :
    touchStep >= 0 ? adamPath[touchStep] : adamPath[0]

  const godFrom = touchStep <= 0 ? { x: godX, y: godY } :
    touchStep > sats.length ? godPath[godPath.length - 1] :
    godPath[touchStep - 1]
  const godTarget = touchStep >= sats.length ? { x: cx, y: cy } :
    touchStep >= 0 ? godPath[touchStep] : godPath[0]

  const [bolts, setBolts] = useState<{ path: string; forks: string[] }[]>([])
  const [tick, setTick] = useState(0)

  // Regenerate bolts periodically for crackling effect — target changes with touchStep
  useEffect(() => {
    if (!visible || !draw) { setBolts([]); setTick(0); return }
    const generate = () => {
      const newBolts = []
      const afx = adamFrom.x, afy = adamFrom.y
      const atx = adamTarget.x + (Math.random() - 0.5) * 2
      const aty = adamTarget.y + (Math.random() - 0.5) * 2
      const gfx = godFrom.x, gfy = godFrom.y
      const gtx = godTarget.x + (Math.random() - 0.5) * 2
      const gty = godTarget.y + (Math.random() - 0.5) * 2
      // 2 bolts from Adam's current position → next satellite (or center)
      for (let i = 0; i < 2; i++) {
        const main = generateBolt(afx, afy, atx, aty)
        const forks = [
          generateFork(main, 0.3 + Math.random() * 0.2, atx + (Math.random() - 0.5) * 2, aty + (Math.random() - 0.5) * 2),
          generateFork(main, 0.6 + Math.random() * 0.2, atx + (Math.random() - 0.5) * 2, aty + (Math.random() - 0.5) * 2),
        ]
        newBolts.push({ path: main, forks })
      }
      // 2 bolts from God's current position → next satellite (or center)
      for (let i = 0; i < 2; i++) {
        const main = generateBolt(gfx, gfy, gtx, gty)
        const forks = [
          generateFork(main, 0.3 + Math.random() * 0.2, gtx + (Math.random() - 0.5) * 2, gty + (Math.random() - 0.5) * 2),
          generateFork(main, 0.6 + Math.random() * 0.2, gtx + (Math.random() - 0.5) * 2, gty + (Math.random() - 0.5) * 2),
        ]
        newBolts.push({ path: main, forks })
      }
      setBolts(newBolts)
    }
    generate()
    const interval = setInterval(() => {
      generate()
      setTick(t => t + 1)
    }, 250) // Match step timing so bolts regenerate at each new target
    return () => clearInterval(interval)
  }, [visible, draw, adamFrom.x, adamFrom.y, adamTarget.x, adamTarget.y, godFrom.x, godFrom.y, godTarget.x, godTarget.y])

  // Hard guard: absolutely nothing renders when menu is closed
  if (!visible || !draw) return null
  if (bolts.length === 0 || touchStep < 0) return null

  return (
    <svg className="absolute inset-0 w-full h-full pointer-events-none" style={{ zIndex: 5, opacity: visible ? 1 : 0, transition: 'opacity 0.2s' }} viewBox="0 0 100 100" preserveAspectRatio="none">
      <defs>
        <filter id="glow">
          <feGaussianBlur stdDeviation="0.6" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <filter id="glowBright">
          <feGaussianBlur stdDeviation="1.2" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="blur" />
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      {bolts.map((bolt, i) => (
        <g key={`${tick}-${i}`}>
          {/* Main bolt — bright core, stays visible */}
          <motion.path
            d={bolt.path}
            fill="none"
            stroke="#ffffff"
            strokeWidth={0.35}
            strokeLinecap="round"
            filter="url(#glowBright)"
            initial={{ pathLength: 0, opacity: 0.8 }}
            animate={{ pathLength: 1, opacity: [0.6, 1, 0.8] }}
            transition={{ duration: 0.4, ease: 'easeOut' }}
          />
          {/* Main bolt — blue aura */}
          <motion.path
            d={bolt.path}
            fill="none"
            stroke="#60a5fa"
            strokeWidth={0.25}
            strokeLinecap="round"
            filter="url(#glow)"
            initial={{ pathLength: 0, opacity: 0.5 }}
            animate={{ pathLength: 1, opacity: [0.4, 0.7, 0.5] }}
            transition={{ duration: 0.5, ease: 'easeOut' }}
          />
          {/* Forks — branch toward same target */}
          {bolt.forks.map((fork, j) => (
            <motion.path
              key={j}
              d={fork}
              fill="none"
              stroke="#93c5fd"
              strokeWidth={0.18}
              strokeLinecap="round"
              filter="url(#glow)"
              initial={{ pathLength: 0, opacity: 0.3 }}
              animate={{ pathLength: 1, opacity: [0.2, 0.5, 0.3] }}
              transition={{ duration: 0.3, delay: 0.1, ease: 'easeOut' }}
            />
          ))}
        </g>
      ))}
    </svg>
  )
}
