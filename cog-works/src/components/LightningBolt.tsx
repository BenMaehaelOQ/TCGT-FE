import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react'

type Point = [number, number]

interface BoltDraw {
  main: Point[]
  forks: Point[][]
  born: number
}

interface ChainNode {
  x: number
  y: number
  satIndex: number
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

function rectCenter(el: Element, canvasRect: DOMRect): Point {
  const r = el.getBoundingClientRect()
  return [
    ((r.left + r.width / 2) - canvasRect.left) / canvasRect.width * 100,
    ((r.top + r.height / 2) - canvasRect.top) / canvasRect.height * 100,
  ]
}

function clockwiseFromTwelve(x: number, y: number, cx: number, cy: number) {
  return (Math.atan2(x - cx, cy - y) + Math.PI * 2) % (Math.PI * 2)
}

/** Centre of the medallion fingertip, or the bare corner when the medallions are off. */
function cornerPoint(selector: string, fallback: Point, canvasRect: DOMRect): Point {
  const el = document.querySelector(selector)
  if (el) return rectCenter(el, canvasRect)
  return [
    (fallback[0] / 100) * canvasRect.width / canvasRect.width * 100,
    (fallback[1] / 100) * canvasRect.height / canvasRect.height * 100,
  ]
}

function nearestIndex(nodes: ChainNode[], origin: Point) {
  let best = 0
  let bestDist = Infinity
  nodes.forEach((node, i) => {
    const dist = Math.hypot(node.x - origin[0], node.y - origin[1])
    if (dist < bestDist) { bestDist = dist; best = i }
  })
  return best
}

function clockwiseHalf(nodes: ChainNode[], start: number, stop: number) {
  const half: ChainNode[] = []
  let i = start
  while (i !== stop) {
    half.push(nodes[i])
    i = (i + 1) % nodes.length
  }
  return half
}

/** Two clockwise halves. Each starts at the ring cog nearest its corner.
 *  Open effects-submenu cogs stay with the half that contains the bottom cog. */
function readChain(canvas: HTMLCanvasElement | null): { center: Point; godOrigin: Point; adamOrigin: Point; godHalf: ChainNode[]; adamHalf: ChainNode[] } | null {
  const centerEl = document.querySelector('[data-cog-center]')
  const satEls = Array.from(document.querySelectorAll('[data-cog-sat]'))
  if (!centerEl || satEls.length === 0) return null
  const canvasRect = canvas?.getBoundingClientRect() ?? new DOMRect(0, 0, window.innerWidth, window.innerHeight)
  if (canvasRect.width < 1 || canvasRect.height < 1) return null
  const center = rectCenter(centerEl, canvasRect)
  const sats = satEls.map((el) => {
    const [x, y] = rectCenter(el, canvasRect)
    return {
      x, y,
      satIndex: Number((el as HTMLElement).dataset.cogSat),
      effects: (el as HTMLElement).dataset.cogEffects === '1',
      angle: clockwiseFromTwelve(x, y, center[0], center[1]),
    }
  }).sort((a, b) => a.angle - b.angle)
  const subs = Array.from(document.querySelectorAll('[data-cog-fx-sub]')).map((el) => {
    const [x, y] = rectCenter(el, canvasRect)
    return { x, y, satIndex: -1, angle: clockwiseFromTwelve(x, y, center[0], center[1]) }
  }).sort((a, b) => a.angle - b.angle)
  const nodes: ChainNode[] = []
  for (const sat of sats) {
    nodes.push({ x: sat.x, y: sat.y, satIndex: sat.satIndex })
    if (sat.effects && subs.length > 0) {
      for (const sub of subs) nodes.push({ x: sub.x, y: sub.y, satIndex: sat.satIndex })
    }
  }
  const godOrigin = cornerPoint('[data-pepe-fingertip="god"]', [92, 8], canvasRect)
  const adamOrigin = cornerPoint('[data-pepe-fingertip="adam"]', [8, 92], canvasRect)
  let godStart = nearestIndex(nodes, godOrigin)
  let adamStart = nearestIndex(nodes, adamOrigin)
  if (godStart === adamStart) adamStart = (adamStart + 1) % nodes.length
  return {
    center,
    godOrigin,
    adamOrigin,
    godHalf: clockwiseHalf(nodes, godStart, adamStart),
    adamHalf: clockwiseHalf(nodes, adamStart, godStart),
  }
}

function halfLength(chain: { godHalf: ChainNode[]; adamHalf: ChainNode[] }) {
  return Math.max(chain.godHalf.length, chain.adamHalf.length)
}

export default function LightningBolt({ visible, draw = true, satCount = 6, touchStep, setTouchStep }: { visible: boolean; draw?: boolean; satCount?: number; touchStep: number; setTouchStep: Dispatch<SetStateAction<number>> }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const boltsRef = useRef<BoltDraw[]>([])
  const chainLenRef = useRef(satCount)
  const pausedRef = useRef(false)
  const rafRef = useRef(0)

  useEffect(() => {
    if (!visible) { setTouchStep(-1); return }
    const t = setTimeout(() => setTouchStep(0), 500)
    return () => clearTimeout(t)
  }, [visible, setTouchStep])

  useEffect(() => {
    if (touchStep < 0) return
    let timer = 0
    const schedule = () => {
      const chain = readChain(canvasRef.current)
      const len = chain ? halfLength(chain) : chainLenRef.current
      chainLenRef.current = len
      const delay = touchStep > len ? 800 : 250
      timer = window.setTimeout(() => {
        // A hidden or offscreen pause must not freeze the clock. Check again shortly.
        if (pausedRef.current) {
          schedule()
          return
        }
        setTouchStep(touchStep > len ? 0 : touchStep + 1)
      }, delay)
    }
    schedule()
    return () => window.clearTimeout(timer)
  }, [touchStep, setTouchStep])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!visible) {
      boltsRef.current = []
      return
    }

    const fit = () => {
      if (!canvas) return
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.max(1, Math.round(canvas.clientWidth * dpr))
      canvas.height = Math.max(1, Math.round(canvas.clientHeight * dpr))
    }
    fit()

    const generate = () => {
      const chain = readChain(canvas)
      if (chain) chainLenRef.current = halfLength(chain)
      if (!draw || !chain || pausedRef.current || touchStep < 0) return
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        boltsRef.current = []
        return
      }
      const born = performance.now()
      const next: BoltDraw[] = []
      const maxLen = halfLength(chain)
      const addStreak = (half: ChainNode[], origin: Point) => {
        if (touchStep < half.length) {
          const target = half[touchStep]
          const from = touchStep === 0 ? origin : [half[touchStep - 1].x, half[touchStep - 1].y] as Point
          const tx = target.x + (Math.random() - 0.5) * 2
          const ty = target.y + (Math.random() - 0.5) * 2
          for (let i = 0; i < 2; i++) {
            const main = generateBoltPoints(from[0], from[1], tx, ty)
            next.push({
              main,
              forks: [
                generateForkPoints(main, 0.3 + Math.random() * 0.2, tx + (Math.random() - 0.5) * 2, ty + (Math.random() - 0.5) * 2),
                generateForkPoints(main, 0.6 + Math.random() * 0.2, tx + (Math.random() - 0.5) * 2, ty + (Math.random() - 0.5) * 2),
              ],
              born,
            })
          }
        } else if (touchStep === maxLen && half.length > 0) {
          const last = half[half.length - 1]
          const tx = chain.center[0] + (Math.random() - 0.5) * 2
          const ty = chain.center[1] + (Math.random() - 0.5) * 2
          for (let i = 0; i < 2; i++) {
            const main = generateBoltPoints(last.x, last.y, tx, ty)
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
      }
      addStreak(chain.godHalf, chain.godOrigin)
      addStreak(chain.adamHalf, chain.adamOrigin)
      boltsRef.current = next
    }

    const paint = (now: number) => {
      rafRef.current = 0
      if (pausedRef.current || !canvas) return
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight)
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
        ctx.globalAlpha = lerpKeys(auraP, [0.4, 0.7, 0.5]) * 0.55
        ctx.lineWidth = 0.25
        strokeProgress(ctx, bolt.main, auraP)

        ctx.strokeStyle = '#ffffff'
        ctx.globalAlpha = lerpKeys(coreP, [0.6, 1, 0.8])
        ctx.lineWidth = 0.85
        strokeProgress(ctx, bolt.main, coreP)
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
      if (draw && !rafRef.current && !pausedRef.current) rafRef.current = requestAnimationFrame(paint)
    }

    const syncPause = () => {
      pausedRef.current = document.hidden
      if (document.hidden) {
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
    if (canvas) observer.observe(canvas)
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
  }, [visible, draw, touchStep])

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
