/**
 * WavesCard — The actual card component matching our Puppeteer renders.
 *
 * NOT the marketplace "Live Preview" — this is the canonical WavesTCG card
 * with HP/Mana/Crit orbs in one row (gold crit), themed sections, and art.
 */
import { useRef, useState, useEffect, type CSSProperties } from 'react'
import { cardFullUrl, cardThumbUrl } from '../lib/media'

export interface WavesCardData {
  name: string
  subtitle?: string       // Card subtitle shown in header under name (e.g. "Ocean Guardian")
  moveName?: string       // Move/attack name shown above flavor text (e.g. "Tidal Crash")
  level?: string | number
  image?: string
  type?: string
  stats?: { hp?: number; attack?: number; defense?: number; mana?: number; crit?: number } | null
  flavorText?: string
  artist?: string
  rarity?: string
  token_id?: number | string
  hp?: { value: string; color: string; textColor?: string }
  manaCost?: { value: string; color: string; textColor?: string } | { value: string; color: string; textColor?: string }[]
  crit?: { value: string; color: string; textColor?: string }
  theme?: any
}

interface Props {
  card: WavesCardData
  /** Width in px — height auto at 5:7 aspect (width:height) */
  width?: number
  /** Override art image src */
  artSrc?: string
  /** Grid cards use the thumbnail. Detail views pass "full". */
  artQuality?: 'thumb' | 'full'
  className?: string
  style?: CSSProperties
}

/* ── inline styles (no external CSS dependency) ─────────────────── */

const fonts = "'Cinzel', serif"
const monoFont = "'DM Mono', monospace"
const flavorFont = "'Crimson Text', serif"

function esc(s?: string) { return (s || '').replace(/\n/g, ' ') }

export default function WavesCard({ card, width: widthProp = 400, artSrc, artQuality = 'thumb', className, style }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [measuredWidth, setMeasuredWidth] = useState(widthProp > 0 ? widthProp : 240)
  const [artRatio, setArtRatio] = useState('1024 / 559')
  const fillParent = widthProp === 0

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const ro = new ResizeObserver(entries => {
      for (const e of entries) setMeasuredWidth(e.contentRect.width || el.offsetWidth || 240)
    })
    ro.observe(el)
    setMeasuredWidth(el.offsetWidth || (widthProp > 0 ? widthProp : 240))
    return () => ro.disconnect()
  }, [fillParent, widthProp])

  // Scale from the rendered width so max-width / parent caps still fit internals.
  const width = measuredWidth
  const t = card.theme || {}
  const hp = card.hp || { value: '0', color: 'radial-gradient(circle, #dc143c, #8b0000)', textColor: '#fff' }
  const crit = card.crit || { value: '0', color: 'radial-gradient(circle, #32cd32, #228b22)', textColor: '#fff' }
  const manaArr = Array.isArray(card.manaCost) ? card.manaCost : card.manaCost ? [card.manaCost] : []

  const fullUrl = artSrc || cardFullUrl(card.image)
  const thumbUrl = cardThumbUrl(card.image)
  const imgUrl = artQuality === 'full' || !thumbUrl ? fullUrl : thumbUrl

  // Scale factor for responsive sizing
  const s = width / 400

  const orbSize = 28 * s
  const orbGap = 4 * s

  const orbStyle = (bg: string, txtColor: string): CSSProperties => ({
    width: orbSize, height: orbSize, borderRadius: '50%',
    background: bg,
    border: `${2 * s}px solid #1a1a1a`,
    boxShadow: `0 ${2*s}px ${4*s}px rgba(0,0,0,0.4), inset 0 -${1*s}px ${2*s}px rgba(0,0,0,0.3)`,
    display: 'flex', flexDirection: 'column' as const, alignItems: 'center', justifyContent: 'center',
    color: txtColor,
  })

  const orbLabel: CSSProperties = {
    fontSize: 6 * s, fontWeight: 800, color: 'rgba(255,255,255,0.7)',
    fontFamily: fonts, letterSpacing: '0.05em', lineHeight: 1,
  }
  const orbVal: CSSProperties = {
    fontSize: 12 * s, fontWeight: 900, fontFamily: monoFont,
    lineHeight: 1, textShadow: `0 ${1*s}px ${2*s}px rgba(0,0,0,0.6)`,
  }

  return (
    <div ref={containerRef} className={['waves-card', className].filter(Boolean).join(' ')} style={{
      width: fillParent ? '100%' : widthProp, maxWidth: '100%',
      border: `${5*s}px solid #1a1a1a`,
      borderRadius: 14 * s,
      overflow: 'hidden',
      background: esc(t.background) || 'linear-gradient(145deg, #2a2a2a, #1a1a1a)',
      display: 'flex', flexDirection: 'column',
      fontFamily: fonts,
      boxShadow: `0 ${10*s}px ${40*s}px rgba(0,0,0,0.15)`,
      boxSizing: 'border-box',
      ...style,
      aspectRatio: '5 / 7',
      height: 'auto',
    }}>
      {/* ── Header ─────────────────────────────── */}
      <div style={{
        padding: `${10*s}px ${14*s}px`,
        display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start',
        background: esc(t.header?.background) || 'rgba(0,0,0,0.3)',
        color: t.header?.color || '#fff',
        textShadow: t.header?.textShadow || 'none',
        boxShadow: esc(t.header?.boxShadow || 'none'),
        borderBottom: `${3*s}px solid #1a1a2e`,
        flexShrink: 0,
        minWidth: 0,
        overflow: 'hidden',
      }}>
        <div style={{ minWidth: 0, flex: 1 }}>
          {/* HP / Mana / Crit orbs — one row */}
          <div style={{ display: 'flex', gap: orbGap, marginBottom: 4 * s, flexWrap: 'wrap' }}>
            {/* HP */}
            <div style={orbStyle(hp.color, hp.textColor || '#fff')}>
              <span style={orbLabel}>HP</span>
              <span style={orbVal}>{hp.value}</span>
            </div>
            {/* Mana orbs */}
            {manaArr.map((m, i) => (
              <div key={i} style={orbStyle(m.color, m.textColor || '#fff')}>
                <span style={orbLabel}>MANA</span>
                <span style={orbVal}>{m.value}</span>
              </div>
            ))}
            {/* Crit — gold */}
            <div style={{
              ...orbStyle('linear-gradient(135deg, gold, orange)', '#000'),
              boxShadow: `0 ${2*s}px ${4*s}px rgba(0,0,0,0.4), inset 0 -${1*s}px ${2*s}px rgba(0,0,0,0.3), 0 0 ${10*s}px rgba(255,215,0,0.5)`,
            }}>
              <span style={{ ...orbLabel, color: 'rgba(0,0,0,0.6)' }}>CRIT</span>
              <span style={{ ...orbVal, color: '#000', textShadow: `0 ${1*s}px ${2*s}px rgba(255,215,0,0.6)` }}>{crit.value}</span>
            </div>
          </div>
          <div style={{
            fontSize: 14 * s, fontWeight: 700, lineHeight: 1.2,
            letterSpacing: '0.1em', textTransform: 'uppercase' as const,
            display: 'flex', alignItems: 'baseline', gap: 4 * s,
            minWidth: 0, overflow: 'hidden',
          }}>
            <span style={{
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              minWidth: 0,
            }}>
              {card.name || 'Untitled'}
            </span>
            {card.subtitle && (
              <span style={{
                fontSize: 9 * s, fontWeight: 500, opacity: 0.7,
                letterSpacing: '0.05em',
                textTransform: 'none' as const,
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                minWidth: 0,
              }}>
                {card.subtitle}
              </span>
            )}
          </div>
        </div>
        {/* Level badge */}
        <div style={{
          padding: `${4*s}px ${8*s}px`, borderRadius: 12 * s,
          fontSize: 11 * s, fontWeight: 700,
          background: t.stat?.background || 'rgba(255,255,255,0.2)',
          color: t.stat?.color || '#fff',
          border: t.stat?.border || 'none',
          flexShrink: 0,
        }}>
          LVL {card.level || '★'}
        </div>
      </div>

      {/* ── Image ──────────────────────────────── */}
      <div style={{
        flex: '0 0 auto',
        width: `calc(100% - ${20*s}px)`,
        maxHeight: '52%',
        margin: `${8*s}px ${10*s}px`, borderRadius: 8 * s,
        overflow: 'hidden',
        aspectRatio: artRatio,
        background: esc(t.imageArea?.background) || 'rgba(0,0,0,0.2)',
        border: t.imageArea?.border || 'none',
        boxShadow: esc(t.imageArea?.boxShadow || 'none'),
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        {imgUrl ? (
          <img
            src={imgUrl}
            alt={card.name}
            loading="lazy"
            decoding="async"
            onLoad={(e) => {
              const { naturalWidth, naturalHeight } = e.currentTarget
              if (naturalWidth > 0 && naturalHeight > 0) {
                setArtRatio(`${naturalWidth} / ${naturalHeight}`)
              }
            }}
            onError={(e) => {
              if (fullUrl && e.currentTarget.src !== new URL(fullUrl, window.location.origin).href) {
                e.currentTarget.src = fullUrl
              }
            }}
            style={{
              width: '100%',
              height: 'auto',
              objectFit: 'cover',
              display: 'block',
            }}
          />
        ) : (
          <div style={{ color: 'rgba(255,255,255,0.3)', fontSize: 13 * s, textAlign: 'center' }}>
            <span style={{ fontSize: 40 * s, opacity: 0.5, display: 'block' }}>🖼️</span>
            No Image
          </div>
        )}
      </div>

      {/* ── Type + ATK/DEF ─────────────────────── */}
      <div style={{
        padding: `${10*s}px ${14*s}px`,
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        background: esc(t.typeSection?.background) || 'rgba(0,0,0,0.3)',
        color: t.typeSection?.color || '#fff',
        fontSize: 11 * s, fontWeight: 600,
        textShadow: t.typeSection?.textShadow || 'none',
        borderTop: `${2*s}px solid #1a1a2e`,
        borderBottom: `${2*s}px solid #1a1a2e`,
        flexShrink: 0,
        minWidth: 0,
        overflow: 'hidden',
        gap: 8 * s,
      }}>
        <div style={{
          textTransform: 'uppercase' as const,
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          minWidth: 0,
        }}>{card.type || 'Creature'}</div>
        <div style={{ display: 'flex', gap: 8 * s, flexShrink: 0 }}>
          {['ATK', 'DEF'].map(stat => (
            <div key={stat} style={{
              padding: `${4*s}px ${8*s}px`, borderRadius: 4 * s,
              fontSize: 10 * s, fontWeight: 'bold',
              background: t.stat?.background || 'rgba(255,255,255,0.2)',
              border: t.stat?.border || 'none',
              color: t.stat?.color || '#fff',
              textShadow: `${1*s}px ${1*s}px ${2*s}px rgba(0,0,0,0.8)`,
            }}>
              {stat}: {stat === 'ATK' ? (card.stats?.attack ?? 0) : (card.stats?.defense ?? 0)}
            </div>
          ))}
        </div>
      </div>

      {/* ── Flavor Text ────────────────────────── */}
      <div style={{
        padding: `${12*s}px ${16*s}px`,
        background: esc(t.flavorText?.background) || 'rgba(0,0,0,0.2)',
        color: t.flavorText?.color || '#ccc',
        fontSize: 12 * s, fontStyle: 'italic', lineHeight: 1.3,
        fontFamily: flavorFont, textAlign: 'center',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        flex: '1 1 0', minHeight: 0, position: 'relative',
        overflow: 'hidden',
        borderBottom: t.flavorText?.border || 'none',
      }}>
        <div style={{
          position: 'absolute', top: 0, left: 8 * s,
          fontSize: 28 * s, opacity: 0.4,
        }}>"</div>
        <div style={{
          display: '-webkit-box', WebkitLineClamp: 5,
          WebkitBoxOrient: 'vertical' as const, overflow: 'hidden',
          whiteSpace: 'pre-line',
          maxWidth: '100%',
        }}>
          {card.moveName && (
            <div style={{ fontWeight: 700, fontStyle: 'normal', marginBottom: 4 * s, color: '#fff' }}>
              {card.moveName}
            </div>
          )}
          {card.flavorText || 'No flavor text yet...'}
        </div>
        <div style={{
          position: 'absolute', bottom: 0, right: 8 * s,
          fontSize: 28 * s, opacity: 0.4,
        }}>"</div>
      </div>

      {/* ── Bottom ─────────────────────────────── */}
      <div style={{
        padding: `${10*s}px ${14*s}px`,
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        background: esc(t.bottomSection?.background) || 'rgba(0,0,0,0.3)',
        flexShrink: 0,
        minWidth: 0,
        overflow: 'hidden',
        gap: 8 * s,
      }}>
        <div style={{
          fontSize: 10 * s, color: t.flavorText?.color || '#888',
          fontFamily: fonts, opacity: 0.8,
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          minWidth: 0,
        }}>
          {card.artist || '◆Waves TCG◆'}
        </div>
        <div style={{
          padding: `${4*s}px ${10*s}px`, borderRadius: 8 * s,
          fontSize: 10 * s, fontWeight: 700,
          background: esc(t.rarity?.background) || 'linear-gradient(135deg, gold, orange)',
          color: t.rarity?.color || '#000',
          border: t.rarity?.border || `${2*s}px solid #1a1a1a`,
          boxShadow: esc(t.rarity?.boxShadow || 'none'),
          fontFamily: fonts, letterSpacing: '0.1em',
          flexShrink: 0,
        }}>
          {card.rarity || '★1/1★'}
        </div>
      </div>
    </div>
  )
}
