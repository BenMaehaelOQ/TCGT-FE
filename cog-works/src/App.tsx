/** Cog Works — Component Playground
 *
 * Scroll-driven parallax: background at 1x, cog at ~0.35x.
 * Always scrollable. Snap zones handle hero↔content transitions.
 */
import { lazy, Suspense, useState, useRef, useCallback, useEffect, useMemo } from 'react'
import { useAccount, useDisconnect } from 'wagmi'
import { ensureAnvilChain } from './contracts/connect-anvil'
import { motion, AnimatePresence } from 'framer-motion'

import GearHero from './components/GearHero'
import type { GearNavItem, GearSubItem } from './components/GearHero'
import PepePair, { type PepeAnchors } from './components/PepePair'
import LightningBolt from './components/LightningBolt'

const StakingDashboard = lazy(() => import('./pages/StakingDashboard'))
const MumuGallery = lazy(() => import('./pages/MumuGallery'))
const SwapPage = lazy(() => import('./pages/SwapPage'))
const MintPage = lazy(() => import('./pages/MintPage'))
const MumuV1Mint = lazy(() => import('./pages/MumuV1Mint'))
// MumuMint merged into MumuGallery sidebar

// ─── Content Page ───────────────────────────────────────────────
function ContentPage({ parent, sub }: { parent: string; sub: string }) {
  return (
    <div className="max-w-4xl mx-auto px-8 py-16 bg-[#1a1d2e] rounded border-2 border-[#2a2d40] shadow-[0_4px_20px_rgba(0,0,0,0.3)] my-8" style={{ minHeight: '100vh', marginTop: 60 }}>
      <p className="text-xs text-amber-500 uppercase tracking-[0.3em] mb-3 font-mono">{parent}</p>
      <h2 className="text-4xl font-black text-white mb-6" style={{ fontFamily: "'Inter Tight', sans-serif" }}>{sub}</h2>
      <div className="h-px bg-gray-800 mb-8" />
      <p className="text-gray-400 leading-relaxed text-lg mb-8">
        Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur.
      </p>
      <p className="text-gray-400 leading-relaxed mb-8">
        Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum. Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo.
      </p>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-12">
        {[1, 2, 3, 4].map(i => (
          <div key={i} className="border border-gray-800 p-6 hover:border-amber-700/50 transition-colors">
            <div className="w-10 h-10 bg-gray-800 rounded-sm mb-4 flex items-center justify-center text-gray-500 font-mono text-sm">{String(i).padStart(2, '0')}</div>
            <h3 className="text-white font-semibold text-sm mb-2" style={{ fontFamily: "'Inter Tight', sans-serif" }}>Section {i}</h3>
            <p className="text-gray-500 text-sm">Content block for {sub} — section {i}. Replace with your actual component content.</p>
          </div>
        ))}
      </div>
      <p className="text-gray-400 leading-relaxed mb-8">Neque porro quisquam est, qui dolorem ipsum quia dolor sit amet, consectetur, adipisci velit, sed quia non numquam eius modi tempora incidunt ut labore et dolore magnam aliquam quaerat voluptatem.</p>
      <p className="text-gray-400 leading-relaxed mb-8">At vero eos et accusamus et iusto odio dignissimos ducimus qui blanditiis praesentium voluptatum deleniti atque corrupti quos dolores et quas molestias excepturi sint occaecati cupiditate non provident.</p>
      <h3 className="text-xl font-bold text-white mb-4" style={{ fontFamily: "'Inter Tight', sans-serif" }}>Deep Dive</h3>
      <p className="text-gray-400 leading-relaxed mb-8">Temporibus autem quibusdam et aut officiis debitis aut rerum necessitatibus saepe eveniet ut et voluptates repudiandae sint et molestiae non recusandae.</p>
      <p className="text-gray-400 leading-relaxed mb-8">Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur.</p>
      <p className="text-gray-400 leading-relaxed mb-8">Donec ullamcorper nulla non metus auctor fringilla. Vestibulum id ligula porta felis euismod semper. Aenean lacinia bibendum nulla sed consectetur.</p>
      <p className="text-gray-400 leading-relaxed mb-8">Sed posuere consectetur est at lobortis. Aenean eu leo quam. Pellentesque ornare sem lacinia quam venenatis vestibulum.</p>
      <p className="text-gray-400 leading-relaxed">Praesent commodo cursus magna, vel scelerisque nisl consectetur et. Nullam id dolor id nibh ultricies vehicula ut id elit.</p>
    </div>
  )
}

const EFFECT_KEY = 'cogworks.effects'

function motionAllowedByDefault() {
  if (typeof window === 'undefined') return false
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function readStoredEffects(): Record<string, boolean> | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(EFFECT_KEY)
    if (!raw) return null
    return JSON.parse(raw) as Record<string, boolean>
  } catch {
    return null
  }
}

function readEffect(key: string, fallback: boolean) {
  const parsed = readStoredEffects()
  if (!parsed) return fallback
  // The previous Effects menu stored lightning off by default. Ignore that
  // value until the restored twitch toggle has been saved once.
  if ((key === 'lightning' || key === 'twitch') && typeof parsed.twitch !== 'boolean') return fallback
  return typeof parsed[key] === 'boolean' ? parsed[key] : fallback
}

function writeEffects(next: Record<string, boolean>) {
  window.localStorage.setItem(EFFECT_KEY, JSON.stringify(next))
}

// ─── Nav Items ──────────────────────────────────────────────────
const heroItems: GearNavItem[] = [
  { label: 'mumuFrens', icon: '🐄', innardSrc: '/images/bznz-typewriter.gif', innardWebp: '/images/bznz-typewriter.webp', innardPoster: '/images/bznz-typewriter-poster.webp', subItems: [
    { id: 'mumu-v1', label: 'v1', icon: '🎨', innardSrc: '/images/scatter.svg', innardBg: '#36454F' },
    { id: 'mumu-v2', label: 'v2', icon: '🖼️', innardSrc: '/images/mumuFrensv2Logo.png' },
    { id: 'mumu-discord', label: 'discord', icon: '💬', innardSrc: '/images/discord.jpg', href: 'https://discord.gg/K8n96s8PK7' },
  ]},
  { label: 'Whirlpool', icon: '🌀', innardSrc: '/images/whirlpool.png', innardSpin: 15, subItems: [
    { id: 'whirlpool-mint', label: 'mint', icon: '🔗', innardSrc: '/images/nftMint.png' },
    { id: 'whirlpool-stake', label: 'stake', icon: '🔄', innardSrc: '/images/stakeLogo.png' },
    { id: 'whirlpool-swap', label: 'swap', icon: '🔀', innardSrc: '/images/surfSwap.png' },
  ]},
  { label: 'Generic-1', icon: '⚙️', subItems: [
    { id: 'g1-sub1', label: 'Sub 1', icon: '○' },
    { id: 'g1-sub2', label: 'Sub 2', icon: '○' },
    { id: 'g1-sub3', label: 'Sub 3', icon: '○' },
  ]},
  { label: 'Generic-2', icon: '⚙️', subItems: [
    { id: 'g2-sub1', label: 'Sub 1', icon: '○' },
    { id: 'g2-sub2', label: 'Sub 2', icon: '○' },
    { id: 'g2-sub3', label: 'Sub 3', icon: '○' },
  ]},
  { label: 'Generic-3', icon: '⚙️', subItems: [
    { id: 'g3-sub1', label: 'Sub 1', icon: '○' },
    { id: 'g3-sub2', label: 'Sub 2', icon: '○' },
    { id: 'g3-sub3', label: 'Sub 3', icon: '○' },
  ]},
  { label: 'Generic-4', icon: '⚙️', subItems: [
    { id: 'g4-sub1', label: 'Sub 1', icon: '○' },
    { id: 'g4-sub2', label: 'Sub 2', icon: '○' },
    { id: 'g4-sub3', label: 'Sub 3', icon: '○' },
  ]},
  { label: 'xLinks', icon: '✖', innardSrc: '/images/xLogo.png', subItems: [
    { id: 'x-benmaehael', label: 'BenMaehaelOQ', icon: '👤', innardSrc: '/images/pfp_BenMaehaelOQ.webp', href: 'https://x.com/BenMaehaelOQ' },
    { id: 'x-ben', label: 'howlonghasitBen', icon: '👤', innardSrc: '/images/pfp_howlonghasitBen.webp', href: 'https://x.com/howlonghasitBen' },
    { id: 'x-evmtcg', label: 'EVMTCG', icon: '🃏', innardSrc: '/images/pfp_EVMTCG.webp', href: 'https://x.com/EVMTCG' },
  ]},
]

// ─── App ────────────────────────────────────────────────────────
export default function App() {
  const { address, isConnected } = useAccount()
  const { disconnect } = useDisconnect()
  const [activePage, setActivePage] = useState<{ parent: GearNavItem; sub: GearSubItem } | null>(null)
  const [atHero, setAtHero] = useState(true)
  const [medallionsOn, setMedallionsOn] = useState(() => readEffect('medallions', true))
  const [adamVisible, setAdamVisible] = useState(() => readEffect('adam', true))
  const [godVisible, setGodVisible] = useState(() => readEffect('god', true))
  const [lightningOn, setLightningOn] = useState(() => readEffect('lightning', motionAllowedByDefault()))
  const [twitchOn, setTwitchOn] = useState(() => readEffect('twitch', motionAllowedByDefault()))
  const [menuOpen, setMenuOpen] = useState(false)
  const [lightningStep, setLightningStep] = useState(-1)
  const [pepeAnchors, setPepeAnchors] = useState<PepeAnchors>({ adam: { x: 20, y: 72 }, god: { x: 68, y: 28 } })
  const onPepeAnchors = useCallback((anchors: PepeAnchors) => setPepeAnchors(anchors), [])
  const activePageRef = useRef(activePage)
  const atHeroRef = useRef(true)
  const contentScrollRef = useRef(0)
  const stableZoneRef = useRef<'hero' | 'content'>('hero')
  const pageQueryRef = useRef('')
  activePageRef.current = activePage

  // Page title
  useEffect(() => {
    if (!activePage || atHero) { document.title = 'Cog Works'; return }
    const id = activePage.sub.id
    const titles: Record<string, string> = {
      'mumu-v1': 'Cog Works — Mumu Frens',
      'mumu-v2': 'Cog Works — Mumu Frens v2',
      'whirlpool-stake': 'Cog Works — Staking',
      'whirlpool-swap': 'Cog Works — Swap',
      'whirlpool-mint': 'Cog Works — Mint',
    }
    document.title = titles[id || ''] || `Cog Works — ${activePage.sub.label}`
  }, [activePage, atHero])

  // DOM refs for direct manipulation (no React re-renders during scroll)
  const scrollRef = useRef<HTMLDivElement>(null)
  const bgRef = useRef<HTMLDivElement>(null)
  const cogRef = useRef<HTMLDivElement>(null)

  // Programmatic scroll flag — prevents snap logic from fighting smooth scrolls
  const isAnimating = useRef(false)

  // Navigate from staking → swap
  const navigateToSwap = useCallback(() => {
    const whirlpool = heroItems.find(h => h.label === 'Whirlpool')
    const swapSub = whirlpool?.subItems?.find(s => s.id === 'whirlpool-swap')
    if (whirlpool && swapSub) {
      contentScrollRef.current = 0
      setActivePage({ parent: whirlpool, sub: swapSub })
    }
  }, [])

  // ─── Navigation ─────────────────────────────────────────────
  // ─── URL ↔ State Sync ──────────────────────────────────────
  // Resolve a sub-cog ID from heroItems
  const findPageById = useCallback((subId: string) => {
    for (const parent of heroItems) {
      const sub = parent.subItems?.find(s => s.id === subId)
      if (sub && !sub.href && !sub.keepMenu) return { parent, sub }
    }
    return null
  }, [])

  const scrollToContent = useCallback(() => {
    let tries = 0
    const tick = () => {
      const el = scrollRef.current
      if (!el) return
      const target = window.innerHeight
      if (el.scrollHeight >= target * 1.8) {
        el.scrollTo({ top: target, behavior: 'auto' })
        if (el.scrollTop >= target - 8 || tries > 30) return
      }
      tries += 1
      if (tries <= 30) window.setTimeout(tick, 60)
    }
    window.setTimeout(tick, 40)
  }, [])

  // On mount: restore page from URL hash (e.g. #mumu-v2)
  useEffect(() => {
    const rawHash = window.location.hash.slice(1) // strip #
    const hash = rawHash.split('?')[0] // strip query params (e.g. ?card=name)
    if (hash && hash !== 'hero') {
      const page = findPageById(hash)
      if (page) {
        const q = window.location.hash.indexOf('?')
        pageQueryRef.current = q >= 0 ? window.location.hash.slice(q) : ''
        isAnimating.current = true
        setActivePage(page)
        scrollToContent()
        window.setTimeout(() => { isAnimating.current = false }, 2200)
      }
    }
    // #hero or no hash → stay at hero (top), which is default
    const onHash = () => {
      const hash = window.location.hash.slice(1).split('?')[0]
      if (!hash || hash === 'hero') {
        isAnimating.current = true
        scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })
        window.setTimeout(() => { isAnimating.current = false }, 700)
        return
      }
      const page = findPageById(hash)
      if (!page) return
      isAnimating.current = true
      setActivePage(page)
      scrollToContent()
      window.setTimeout(() => { isAnimating.current = false }, 2200)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [findPageById, scrollToContent])

  // Listen for browser back/forward
  useEffect(() => {
    const onPopState = (e: PopStateEvent) => {
      const subId = e.state?.subId as string | undefined
      const hashId = window.location.hash.slice(1).split('?')[0]
      const pageId = subId || hashId
      if (pageId && pageId !== 'hero') {
        const page = findPageById(pageId)
        if (page) {
          isAnimating.current = true
          setActivePage(page)
          setTimeout(() => {
            scrollRef.current?.scrollTo({ top: window.innerHeight, behavior: 'smooth' })
          }, 100)
          setTimeout(() => { isAnimating.current = false }, 1200)
          return
        }
      }
      // #hero keeps the remembered subpage mounted below the fold.
      isAnimating.current = true
      scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })
      window.setTimeout(() => { isAnimating.current = false }, 700)
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [findPageById])

  const navItems = useMemo<GearNavItem[]>(() => {
    const persist = (next: { medallions?: boolean; adam?: boolean; god?: boolean; lightning?: boolean; twitch?: boolean }) => {
      writeEffects({
        medallions: next.medallions ?? medallionsOn,
        adam: next.adam ?? adamVisible,
        god: next.god ?? godVisible,
        lightning: next.lightning ?? lightningOn,
        twitch: next.twitch ?? twitchOn,
      })
    }
    // Eight satellites: index 5 sits at the bottom of the wheel.
    const effects: GearNavItem = {
      label: 'Effects',
      icon: '✨',
      subItems: [
        {
          id: 'effects-medallions',
          label: medallionsOn ? 'Medallions on' : 'Medallions off',
          icon: '◎',
          keepMenu: true,
          innardSrc: '/icons/effects/medallion-1.svg',
          innardBg: medallionsOn ? '#1d4d3a' : '#3a2430',
          innardOpacity: medallionsOn ? 1 : 0.38,
          onClick: () => {
            const next = !medallionsOn
            setMedallionsOn(next)
            if (next) {
              setAdamVisible(true)
              setGodVisible(true)
            }
            persist({ medallions: next, adam: next ? true : adamVisible, god: next ? true : godVisible })
          },
        },
        {
          id: 'effects-lightning',
          label: lightningOn ? 'Lightning on' : 'Lightning off',
          icon: '⚡',
          keepMenu: true,
          innardSrc: '/icons/effects/lightning-1.svg',
          innardBg: lightningOn ? '#1d3a4d' : '#2a2d40',
          innardOpacity: lightningOn ? 1 : 0.38,
          onClick: () => {
            const next = !lightningOn
            setLightningOn(next)
            persist({ lightning: next })
          },
        },
        {
          id: 'effects-twitch',
          label: twitchOn ? 'Twitch on' : 'Twitch off',
          icon: '↻',
          keepMenu: true,
          innardSrc: '/icons/effects/twitch-1.svg',
          innardBg: twitchOn ? '#3d3420' : '#2a2d40',
          innardOpacity: twitchOn ? 1 : 0.38,
          onClick: () => {
            const next = !twitchOn
            setTwitchOn(next)
            persist({ twitch: next })
          },
        },
      ],
    }
    return [...heroItems.slice(0, 5), effects, ...heroItems.slice(5)]
  }, [medallionsOn, adamVisible, godVisible, lightningOn, twitchOn])

  const handleNavigate = useCallback((parent: GearNavItem, sub: GearSubItem) => {
    // External links open in new tab, don't scroll to ContentPage
    if (sub.href) {
      window.open(sub.href, '_blank', 'noopener')
      return
    }
    if (sub.keepMenu) return
    // Set animation lock IMMEDIATELY to prevent snap logic from fighting
    isAnimating.current = true
    const samePage = activePageRef.current?.sub.id === sub.id
    if (!samePage) {
      contentScrollRef.current = 0
      pageQueryRef.current = ''
      stableZoneRef.current = 'content'
      setActivePage({ parent, sub })
    }
    // Push URL state
    if (sub.id) {
      window.history.pushState({ subId: sub.id }, '', `#${sub.id}`)
    }
    if (samePage) {
      const target = Math.max(window.innerHeight, contentScrollRef.current || window.innerHeight)
      scrollRef.current?.scrollTo({ top: target, behavior: 'smooth' })
    } else {
      // Smooth scroll to content — delay slightly to ensure DOM has rendered content
      scrollToContent()
    }
    // Release animation lock after scroll settles
    setTimeout(() => { isAnimating.current = false }, 1500)
  }, [scrollToContent])

  const handleBackToTop = useCallback(() => {
    const el = scrollRef.current
    if (el && el.scrollTop >= window.innerHeight) contentScrollRef.current = el.scrollTop
    isAnimating.current = true
    el?.scrollTo({ top: 0, behavior: 'smooth' })
    window.history.pushState({ hero: true }, '', '#hero')
    setTimeout(() => { isAnimating.current = false }, 800)
  }, [])

  // ─── Single scroll handler — always active ──────────────────
  useEffect(() => {
    const el = scrollRef.current
    const bgEl = bgRef.current
    const cogEl = cogRef.current
    if (!el || !bgEl || !cogEl) return

    let ticking = false

    const onScroll = () => {
      if (ticking) return
      ticking = true
      requestAnimationFrame(() => {
        ticking = false
        const sy = el.scrollTop
        const vh = window.innerHeight
        const progress = Math.min(sy / vh, 1) // 0 = hero centered, 1 = content visible
        const heroNow = sy < vh * 0.45
        if (heroNow !== atHeroRef.current) {
          atHeroRef.current = heroNow
          setAtHero(heroNow)
          const pageId = activePageRef.current?.sub.id
          const hash = window.location.hash
          if (hash.includes('?')) pageQueryRef.current = hash.slice(hash.indexOf('?'))
          if (heroNow) window.history.replaceState({ hero: true }, '', '#hero')
          else if (pageId) window.history.replaceState({ subId: pageId }, '', `#${pageId}${pageQueryRef.current}`)
        }

        // Parallax: background at 1x, cog at ~0.35x
        bgEl.style.transform = `translateY(${-sy}px)`

        const cogEndY = -(vh * 0.5 + 80) // cog peek position
        cogEl.style.transform = `translateY(${cogEndY * progress}px)`
        cogEl.style.opacity = String(1 - progress * 0.5)
      })
    }

    // Snap zones: when user stops scrolling in the "dead zone" (10%–90%), snap to nearest edge
    let snapTimer: ReturnType<typeof setTimeout> | null = null

    const onScrollEnd = () => {
      if (snapTimer) clearTimeout(snapTimer)
      snapTimer = setTimeout(() => {
        if (isAnimating.current) return
        const sy = el.scrollTop
        const vh = window.innerHeight
        const progress = sy / vh

        if (!activePageRef.current) return
        if (sy <= vh * 0.1) {
          stableZoneRef.current = 'hero'
          return
        }
        if (sy >= vh * 0.9) {
          stableZoneRef.current = 'content'
          contentScrollRef.current = sy
          return
        }
        if (progress < 0.5) {
          // Upper dead zone snaps back to the hero. The subpage stays mounted.
          isAnimating.current = true
          el.scrollTo({ top: 0, behavior: 'smooth' })
          setTimeout(() => {
            isAnimating.current = false
            stableZoneRef.current = 'hero'
          }, 600)
        } else {
          // Lower dead zone snaps to the subpage. Coming back from the hero
          // restores the last settled subpage scroll position.
          isAnimating.current = true
          const target = stableZoneRef.current === 'hero'
            ? Math.max(vh, contentScrollRef.current || vh)
            : vh
          el.scrollTo({ top: target, behavior: 'smooth' })
          setTimeout(() => {
            isAnimating.current = false
            stableZoneRef.current = 'content'
          }, 600)
        }
      }, 150) // 150ms debounce — wait for scroll to actually stop
    }

    el.addEventListener('scroll', onScroll, { passive: true })
    el.addEventListener('scroll', onScrollEnd, { passive: true })

    // Initial parallax update
    onScroll()

    return () => {
      el.removeEventListener('scroll', onScroll)
      el.removeEventListener('scroll', onScrollEnd)
      if (snapTimer) clearTimeout(snapTimer)
    }
  }, []) // No dependencies — refs are stable, never re-creates


  return (
    <div
      ref={scrollRef}
      className="h-screen overflow-y-auto"
      style={{ background: 'linear-gradient(180deg, #D6DAF0 0%, #C9CEE8 50%, #BCC2E0 100%)' }}
    >
      {/* ─── Fixed background (parallax 1x) ─── */}
      <div className="fixed inset-0 z-0 pointer-events-none">
        <div
          ref={bgRef}
          className="absolute inset-0"
          style={{ willChange: 'transform' }}
        >
          <div className="w-full h-screen" style={{
            background: 'linear-gradient(135deg, #C9CEE8 0%, #D6DAF0 30%, #DEE2F4 50%, #D6DAF0 70%, #C9CEE8 100%)',
          }}>
            <div className="absolute inset-0 bg-black/5" />
            <PepePair
              adamVisible={medallionsOn && adamVisible}
              godVisible={medallionsOn && godVisible}
              onAnchors={onPepeAnchors}
              onPopAdam={() => {
                setAdamVisible(false)
                writeEffects({ medallions: medallionsOn, adam: false, god: godVisible, lightning: lightningOn, twitch: twitchOn })
              }}
              onPopGod={() => {
                setGodVisible(false)
                writeEffects({ medallions: medallionsOn, adam: adamVisible, god: false, lightning: lightningOn, twitch: twitchOn })
              }}
            />
            <LightningBolt
              visible={menuOpen && atHero && (lightningOn || twitchOn)}
              draw={lightningOn}
              satCount={navItems.length}
              touchStep={lightningStep}
              setTouchStep={setLightningStep}
              adamX={pepeAnchors.adam.x}
              adamY={pepeAnchors.adam.y}
              godX={pepeAnchors.god.x}
              godY={pepeAnchors.god.y}
            />
          </div>
        </div>
      </div>

      {/* ─── Fixed cog layer (parallax ~0.35x) — above content ─── */}
      <div
        ref={cogRef}
        className="fixed inset-0 pointer-events-none select-none"
        style={{ zIndex: 20, willChange: 'transform, opacity' }}
      >
        <GearHero
          title="COG WORKS"
          subtitle="Engineering the Future"
          items={navItems}
          onNavigate={handleNavigate}
          transparentBg
          lightningStep={lightningStep}
          twitchEnabled={twitchOn}
          onCenterClick={activePage && !atHero ? handleBackToTop : undefined}
          onMenuToggle={(open: boolean) => { setMenuOpen(open); if (!open) setLightningStep(-1) }}
        />
      </div>

      {/* ─── Scroll spacer (hero zone = 1 viewport height) ─── */}
      <div className="relative h-screen z-0 pointer-events-none">
        {/* Wallet Connect — bottom-right of hero */}
        <div className="absolute bottom-6 right-6 z-30 pointer-events-auto">
          <button
            onClick={() => isConnected ? disconnect() : ensureAnvilChain().catch(console.error)}
            className="group relative flex items-center gap-3 px-5 py-2.5 cursor-pointer overflow-hidden rounded-sm border-2 border-[#2a2d40] bg-[#1a1d2e] text-white font-bold text-sm tracking-wider transition-all duration-200 hover:border-cyan-500/60 hover:shadow-[0_4px_20px_rgba(0,0,0,0.3)]"
            style={{ fontFamily: "'Inter Tight', sans-serif" }}
          >
            {/* Animated gradient border glow */}
            <div className="absolute inset-0 rounded-sm opacity-0 group-hover:opacity-100 transition-opacity duration-300" style={{ background: 'linear-gradient(135deg, rgba(34,211,238,0.05), transparent 50%)' }} />
            {/* Pulse dot */}
            <div className="relative">
              <div className={`w-2.5 h-2.5 rounded-full ${isConnected ? 'bg-emerald-400' : 'bg-cyan-400'} group-hover:bg-emerald-400 transition-colors`} />
              <div className={`absolute inset-0 w-2.5 h-2.5 rounded-full ${isConnected ? 'bg-emerald-400' : 'bg-cyan-400'} animate-ping opacity-40`} />
            </div>
            {/* Wallet icon */}
            <svg className="w-5 h-5 text-cyan-400 group-hover:text-cyan-300 transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 12a2.25 2.25 0 00-2.25-2.25H15a3 3 0 11-6 0H5.25A2.25 2.25 0 003 12m18 0v6a2.25 2.25 0 01-2.25 2.25H5.25A2.25 2.25 0 013 18v-6m18 0V9M3 12V9m18 0a2.25 2.25 0 00-2.25-2.25H5.25A2.25 2.25 0 013 9m18 0V6a2.25 2.25 0 00-2.25-2.25H5.25A2.25 2.25 0 013 6v3" />
            </svg>
            <span className="relative z-10 uppercase">
              {isConnected ? `${address?.slice(0,6)}…${address?.slice(-4)}` : 'Connect Wallet'}
            </span>
            {/* Chevron */}
            <svg className="w-3.5 h-3.5 text-gray-500 group-hover:text-cyan-400 group-hover:translate-x-0.5 transition-all" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
            </svg>
          </button>
        </div>
      </div>

      {/* ─── Content ─── */}
      <AnimatePresence mode="wait">
        {activePage && (
          <motion.div
            key={activePage.sub.id || activePage.sub.label}
            className="relative z-10"
            style={{ background: 'linear-gradient(180deg, #D6DAF0 0%, #C9CEE8 100%)' }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: 0.3 } }}
            exit={{ opacity: 0, transition: { duration: 0.2 } }}
          >
            <div className="relative pb-24">
              <Suspense fallback={<div style={{ padding: 48, textAlign: 'center', fontFamily: "'DM Mono', monospace", color: '#4a4d5a' }}>Loading…</div>}>
              {(activePage.sub.id === 'mumu-mint' || activePage.sub.id === 'mumu-v2') ? (
                <MumuGallery />
              ) : activePage.sub.id === 'mumu-v1' ? (
                <MumuV1Mint />
              ) : activePage.sub.id === 'whirlpool-stake' ? (
                <StakingDashboard onNavigateSwap={navigateToSwap} />
              ) : activePage.sub.id === 'whirlpool-swap' ? (
                <SwapPage />
              ) : activePage.sub.id === 'whirlpool-mint' ? (
                <MintPage />
              ) : (
                <ContentPage parent={activePage.parent.label} sub={activePage.sub.label} />
              )}
              </Suspense>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

    </div>
  )
}
