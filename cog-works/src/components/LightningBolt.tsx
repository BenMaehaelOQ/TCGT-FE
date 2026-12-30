import { useEffect, useMemo, useRef, useCallback, type Dispatch, type SetStateAction } from 'react'

type Point = [number, number]

interface BoltDraw {
  main: Point[]
  forks: Point[][]
  born: number
}

/** Same offsets as the original path builder. Coordinates stay numeric so the canvas can reuse them. */
function generateBoltPoints(
  startX: number, startY: number,
  endX: number, endY: number,
  segments: number = 8,
): Point[] {
  const points: Point[] = [[startX, startY]]
  for (let i = 1; i <= segments; i++) {
    const t = i / segments
    const baseX = startX + (endX - startX) * t
    const baseY = startY + (endY - startY) * t
    const spread = Math.sin(t * Math.PI) * 12
    const offsetX = (Math.random() - 0.5) * spread
    const offsetY = (Math.random() - 0.5) * spread
    points.push([baseX + offsetX, baseY + offsetY])
  }
  // Original forks re-read the path after toFixed(1). Keep that rounding so branch origins match.
  return points.map(([x, y]) => [Number(x.toFixed(1)), Number(y.toFixed(1))])
}

function generateForkPoints(main: Point[], forkAt: number, endX: number, endY: number): Point[] {
  const idx = Math.floor(forkAt * (main.length - 1))
  const [fx, fy] = main[idx]
  return generateBoltPoints(fx, fy, endX + (Math.random() - 0.5) * 15, endY + (Math.random() - 0.5) * 15, 5)
}

function lerpKeys(t: number, keys: number[]) {
  if (t <= 0) return keys[0]
  if (t >= 1) return keys[keys.length - 1]
  const scaled = t * (keys.length - 1)
  const i = Math.floor(scaled)
  const f = scaled - i
  return keys[i] + (keys[i + 1] - keys[i]) * f
}

function strokeProgress(ctx: CanvasRenderingContext2D, points: Point[], progress: number) {
  if (points.length < 2 || progress <= 0) return
  if (progress >= 1) {
    ctx.beginPath()
    ctx.moveTo(points[0][0], points[0][1])
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1])
    ctx.stroke()
    return
  }
  let total = 0
  const seg: number[] = []
  for (let i = 1; i < points.length; i++) {
    const len = Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1])
    seg.push(len)
    total += len
  }
  let remain = total * progress
  ctx.beginPath()
  ctx.moveTo(points[0][0], points[0][1])
  for (let i = 1; i < points.length && remain > 0; i++) {
    const len = seg[i - 1]
    if (remain >= len) {
      ctx.lineTo(points[i][0], points[i][1])
      remain -= len
    } else {
      const f = len === 0 ? 0 : remain / len
      ctx.lineTo(
        points[i - 1][0] + (points[i][0] - points[i - 1][0]) * f,
        points[i - 1][1] + (points[i][1] - points[i - 1][1]) * f,
      )
      remain = 0
    }
  }
  ctx.stroke()
}

/** Lightning bolts between Adam and God Pepe fingers.
 *  Pathing, branching, and timing match the implementation at 9ec6987^.
 *  Drawing uses one canvas so bolt updates do not allocate SVG nodes or blur filters. */
export default function LightningBolt({ visible, draw = true, satCount = 6, touchStep, setTouchStep, adamX = 20, adamY = 72, godX = 68, godY = 28 }: { visible: boolean; draw?: boolean; satCount?: number; touchStep: number; setTouchStep: Dispatch<SetStateAction<number>>; adamX?: number; adamY?: number; godX?: number; godY?: number }) {
  const cx = 50, cy = 48
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const boltsRef = useRef<BoltDraw[]>([])
  const pausedRef = useRef(false)
  const rafRef = useRef(0)

  const sats = useMemo(() => {
    const startAngle = -Math.PI * 0.75
    const angleStep = (Math.PI * 2) / satCount
    const r = 19
    return Array.from({ length: satCount }, (_, i) => {
      const a = startAngle + angleStep * i
      return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r * (100 / 100), angle: a }
    }).sort((a, b) => a.angle - b.angle)
  }, [satCount])

  useEffect(() => {
    if (!visible) { setTouchStep(-1); return }
    const t = setTimeout(() => setTouchStep(0), 500)
    return () => clearTimeout(t)
  }, [visible, setTouchStep])

  useEffect(() => {
    if (touchStep < 0 || pausedRef.current) return
    if (touchStep > sats.length) {
      const t = setTimeout(() => setTouchStep(0), 800)
      return () => clearTimeout(t)
    }
    const t = setTimeout(() => setTouchStep(s => s + 1), 250)
    return () => clearTimeout(t)
  }, [touchStep, sats.length, setTouchStep])

  const buildCWPath = useCallback((fingerX: number, fingerY: number) => {
    let nearestIdx = 0, nearestDist = Infinity
    sats.forEach((s, i) => {
      const d = Math.sqrt((s.x - fingerX) ** 2 + (s.y - fingerY) ** 2)
      if (d < nearestDist) { nearestDist = d; nearestIdx = i }
    })
    const ordered = []
    for (let i = 0; i < sats.length; i++) ordered.push(sats[(nearestIdx + i) % sats.length])
    return ordered
  }, [sats])

  const adamPath = useMemo(() => buildCWPath(adamX, adamY), [buildCWPath, adamX, adamY])
  const godPath = useMemo(() => buildCWPath(godX, godY), [buildCWPath, godX, godY])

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

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !visible || !draw) {
      boltsRef.current = []
      return
    }

    const fit = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const w = canvas.clientWidth
      const h = canvas.clientHeight
      canvas.width = Math.max(1, Math.round(w * dpr))
      canvas.height = Math.max(1, Math.round(h * dpr))
    }
    fit()

    const generate = () => {
      if (pausedRef.current || touchStep < 0) return
      const born = performance.now()
      const next: BoltDraw[] = []
      const pushPair = (fx: number, fy: number, tx: number, ty: number) => {
        for (let i = 0; i < 2; i++) {
          const main = generateBoltPoints(fx, fy, tx, ty)
          next.push({
            main,
            forks: [
              generateForkPoints(main, 0.3 + Math.random() * 0.2, tx + (Math.random() - 0.5) * 2, ty + (Math.random() - 0.5) * 2),
              generateForkPoints(main, 0.6 + Math.random() * 0.2, tx + (Math.random() - 0.5) * 2, ty + (Math.random() - 0.5) * 2),
            ],
            born,
          })
        }
      }
      pushPair(adamFrom.x, adamFrom.y, adamTarget.x + (Math.random() - 0.5) * 2, adamTarget.y + (Math.random() - 0.5) * 2)
      pushPair(godFrom.x, godFrom.y, godTarget.x + (Math.random() - 0.5) * 2, godTarget.y + (Math.random() - 0.5) * 2)
      boltsRef.current = next
    }

    const paint = (now: number) => {
      rafRef.current = 0
      if (pausedRef.current) return
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight)
      // Match the original SVG viewBox stretched with preserveAspectRatio="none".
      ctx.setTransform(dpr * canvas.clientWidth / 100, 0, 0, dpr * canvas.clientHeight / 100, 0, 0)
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'

      for (const bolt of boltsRef.current) {
        const age = (now - bolt.born) / 1000
        const coreP = Math.min(1, age / 0.4)
        const auraP = Math.min(1, age / 0.5)
        const forkAge = age - 0.1
        const forkP = forkAge <= 0 ? 0 : Math.min(1, forkAge / 0.3)

        ctx.strokeStyle = '#60a5fa'
        ctx.globalAlpha = lerpKeys(auraP, [0.4, 0.7, 0.5])
        ctx.lineWidth = 0.7
        strokeProgress(ctx, bolt.main, auraP)
        ctx.strokeStyle = '#60a5fa'
        ctx.globalAlpha = lerpKeys(auraP, [0.4, 0.7, 0.5]) * 0.55
        ctx.lineWidth = 0.25
        strokeProgress(ctx, bolt.main, auraP)

        ctx.strokeStyle = '#ffffff'
        ctx.globalAlpha = lerpKeys(coreP, [0.6, 1, 0.8])
        ctx.lineWidth = 0.85
        strokeProgress(ctx, bolt.main, coreP)
        ctx.globalAlpha = lerpKeys(coreP, [0.6, 1, 0.8])
        ctx.lineWidth = 0.35
        strokeProgress(ctx, bolt.main, coreP)

        if (forkP > 0) {
          ctx.strokeStyle = '#93c5fd'
          ctx.globalAlpha = lerpKeys(forkP, [0.2, 0.5, 0.3])
          ctx.lineWidth = 0.42
          for (const fork of bolt.forks) strokeProgress(ctx, fork, forkP)
          ctx.lineWidth = 0.18
          for (const fork of bolt.forks) strokeProgress(ctx, fork, forkP)
        }
      }
      ctx.globalAlpha = 1
      rafRef.current = requestAnimationFrame(paint)
    }

    const startPaint = () => {
      if (!rafRef.current && !pausedRef.current) rafRef.current = requestAnimationFrame(paint)
    }

    const syncPause = () => {
      const hidden = document.hidden
      pausedRef.current = hidden
      if (hidden) {
        if (rafRef.current) cancelAnimationFrame(rafRef.current)
        rafRef.current = 0
      } else {
        startPaint()
      }
    }

    generate()
    const interval = window.setInterval(generate, 250)
    const onResize = () => fit()
    window.addEventListener('resize', onResize)
    document.addEventListener('visibilitychange', syncPause)
    const observer = new IntersectionObserver((entries) => {
      const onscreen = entries.some((entry) => entry.isIntersecting)
      if (!onscreen) {
        pausedRef.current = true
        if (rafRef.current) cancelAnimationFrame(rafRef.current)
        rafRef.current = 0
      } else if (!document.hidden) {
        pausedRef.current = false
        startPaint()
      }
    })
    observer.observe(canvas)
    syncPause()

    return () => {
      window.clearInterval(interval)
      window.removeEventListener('resize', onResize)
      document.removeEventListener('visibilitychange', syncPause)
      observer.disconnect()
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
      rafRef.current = 0
      boltsRef.current = []
    }
  }, [visible, draw, touchStep, adamFrom.x, adamFrom.y, adamTarget.x, adamTarget.y, godFrom.x, godFrom.y, godTarget.x, godTarget.y])

  if (!visible || !draw || touchStep < 0) return null

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full pointer-events-none"
      style={{ zIndex: 5 }}
      aria-hidden="true"
    />
  )
}
