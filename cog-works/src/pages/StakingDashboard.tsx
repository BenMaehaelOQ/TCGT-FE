/**
 * StakingDashboard — Whirlpool card staking overview
 *
 * Displays a grid of card NFTs with ownership/staking data.
 * Each card shows its image, owner badge, risk meter, and top-4 holders on click.
 * Features:
 *   - Stats row: total cards, total staked, your stakes, pending rewards
 *   - Rewards breakdown panel (card pool fees, ETH pool, ownership bonuses)
 *   - Filter/sort: All | Mine | Top | At Risk + A→Z | ↓Staked
 *   - Per-card: click to reveal ranked holder list + stake/unstake actions
 *   - SurfSwap icon navigates to swap page via onNavigateSwap callback
 *
 * Theme: "open air" layout on 4chan blue board bg (#D6DAF0)
 *   - Dark text for legibility on light background
 *   - Gold accents (#8a6d2b), DM Mono + Cinzel fonts
 *   - No containing boxes — floating stats, pill filters, clean cards
 *
 * Wired to useWhirlpool hook for live Anvil data.
 */
import { useState, useMemo, useEffect, useRef } from 'react'
import { useToast } from '../components/Toast'
import { motion, AnimatePresence } from 'framer-motion'
import { useWhirlpool } from '../hooks/useWhirlpool'
import { useCardData } from '../hooks/useCardData'
import CardFromData, { buildFallbackCard } from '../components/CardFromData'
import CardDetailModal from '../components/CardDetailModal'
import { CARD_CATEGORIES, cardCategory, type CardCategory } from '../lib/cardCategory'

/** Segment colors for donut charts and holder indicators */
const COLORS = ['#0ea5e9', '#f97316', '#10b981', '#8b5cf6', '#ef4444', '#f59e0b', '#06b6d4']


function shortAddr(addr: string): string {
  if (!addr || addr.length < 10) return addr || '???'
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`
}

type SortKey = 'name' | 'total' | 'id' | 'rarity'
type FilterKey = 'all' | 'myStakes' | 'topHolders' | 'risk'
type StakeKey = 'any' | 'staked' | 'unstaked' | 'mine'

function cardKind(type?: string) {
  const raw = (type || '').trim()
  if (!raw) return 'Other'
  return raw.split(/[—–-]/)[0].trim() || 'Other'
}

function haystack(card: { name: string; id: number; tokenId?: string | number; type?: string; category?: string; rarity?: string; subtitle?: string; artist?: string; flavorText?: string; level?: string | number; kind?: string; stats?: { hp?: number; attack?: number; defense?: number; mana?: number; crit?: number } | null }) {
  const stats = card.stats || {}
  return [
    card.name, card.id, card.tokenId, card.type, card.category, card.rarity, card.subtitle, card.artist, card.flavorText, card.level, card.kind,
    stats.hp, stats.attack, stats.defense, stats.mana, stats.crit,
  ].filter(v => v !== undefined && v !== null && v !== '').join(' ').toLowerCase()
}

function getRiskPct(ownerStake: number, total: number) {
  if (total <= 0 || ownerStake <= 0) return 0
  const margin = ownerStake / total
  return Math.max(0, Math.min(1, 1 - margin))
}

export default function StakingDashboard(_props: { onNavigateSwap?: () => void }) {
  const whirlpool = useWhirlpool()
  const { cards: allCardData } = useCardData()
  const toast = useToast()
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<FilterKey>('all')
  const [sort, setSort] = useState<SortKey>('name')
  const [rarity, setRarity] = useState('all')
  const [kind, setKind] = useState('all')
  const [category, setCategory] = useState<'all' | CardCategory>('all')
  const [stake, setStake] = useState<StakeKey>('any')
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && (window.innerWidth < 760 || window.innerHeight < 520))
  useEffect(() => {
    const update = () => setNarrow(window.innerWidth < 760 || window.innerHeight < 520)
    update()
    window.addEventListener('resize', update)
    window.addEventListener('orientationchange', update)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('orientationchange', update)
    }
  }, [])
  const [rewardsOpen, setRewardsOpen] = useState(false)
  const [modalCardId, setModalCardId] = useState<number | null>(null)
  const [modalSourceRect, setModalSourceRect] = useState<DOMRect | null>(null)
  const [visibleCount, setVisibleCount] = useState(12)
  const loadMoreRef = useRef<HTMLDivElement | null>(null)
  // Derive modal card from live on-chain data so it updates on events
  const modalCard = modalCardId !== null ? whirlpool.cards.find(c => c.id === modalCardId) || null : null

  // Build a lookup from cardData.json by name (for enrichment: art, themes, flavor text)
  const cardDataByName = useMemo(() => {
    const map = new Map<string, typeof allCardData[0]>()
    allCardData.forEach(c => map.set(c.name.toLowerCase(), c))
    return map
  }, [allCardData])

  // Build a lookup from on-chain cards by name (kept for modal clicks)
  const onChainByName = useMemo(() => {
    const map = new Map<string, typeof whirlpool.cards[0]>()
    whirlpool.cards.forEach(c => map.set(c.name.toLowerCase(), c))
    return map
  }, [whirlpool.cards])

  // Show cardData.json names immediately, then replace with on-chain rows as they arrive.
  const catalogCards = useMemo(() => allCardData.map((cd, index) => ({
    id: index,
    name: cd.name,
    symbol: '',
    uri: cd.image || '',
    address: '0x0000000000000000000000000000000000000000' as `0x${string}`,
    owner: '',
    price: '0',
    wavesReserve: '0',
    cardReserve: '0',
    myStake: '0',
    myShares: '0',
    myBalance: '0',
  })), [allCardData])
  const sourceCards = whirlpool.cards.length > 0 ? whirlpool.cards : catalogCards

  // Derived data — source of truth is ON-CHAIN data, enrich with cardData.json
  const cardData = useMemo(() => sourceCards.map((chain) => {
    const cd = cardDataByName.get(chain.name.toLowerCase())
    const total = parseFloat(chain.cardReserve) || 0
    const myStake = parseFloat(chain.myStake) || 0
    const isYou = myStake > 0
    const owner = chain.owner || ''
    const stakers = owner ? [
      { label: shortAddr(owner), value: total, color: COLORS[0], isYou: owner.toLowerCase() === whirlpool.address?.toLowerCase() },
    ] : []
    if (isYou && owner.toLowerCase() !== whirlpool.address?.toLowerCase()) {
      stakers.push({ label: shortAddr(whirlpool.address || ''), value: myStake, color: COLORS[1], isYou: true })
    }
    return {
      name: chain.name,
      id: chain.id,
      uri: cd?.image || chain.uri || '',
      stakers,
      total,
      myStake,
      hasYou: isYou,
      owner,
      onChain: true,
      tokenId: cd?.token_id,
      type: cd?.type || '',
      rarity: cd?.rarity || '',
      subtitle: cd?.subtitle || '',
      artist: cd?.artist || '',
      flavorText: cd?.flavorText || '',
      level: cd?.level,
      stats: cd?.stats || null,
      kind: cardKind(cd?.type),
      category: cardCategory(cd?.type, cd?.category),
    }
  }), [sourceCards, cardDataByName, whirlpool.address])

  // Auto-open card modal from URL hash param (e.g. #whirlpool-stake?card=aboleth)
  useEffect(() => {
    if (whirlpool.cards.length === 0) return
    const hash = window.location.hash
    const match = hash.match(/[?&]card=([^&]+)/)
    if (!match) return
    const slug = decodeURIComponent(match[1]).toLowerCase().replace(/-/g, ' ')
    const chain = whirlpool.cards.find(c => c.name.toLowerCase() === slug || c.name.toLowerCase().replace(/\s+/g, '-') === match[1].toLowerCase())
    if (chain) {
      setModalCardId(chain.id)
    }
  }, [whirlpool.cards])

  const totalStaked = useMemo(() => cardData.reduce((s, c) => s + c.total, 0), [cardData])
  const yourStakes = useMemo(() => cardData.reduce((s, c) => s + c.myStake, 0), [cardData])
  const pendingRewards = whirlpool.pendingGlobal

  const rarities = useMemo(() => Array.from(new Set(cardData.map(c => c.rarity).filter(Boolean))).sort(), [cardData])
  const kinds = useMemo(() => Array.from(new Set(cardData.map(c => c.kind).filter(Boolean))).sort(), [cardData])

  const cards = useMemo(() => {
    const q = search.trim().toLowerCase()
    let result = cardData.filter(c => !q || haystack(c).includes(q))
    if (filter === 'myStakes') result = result.filter(c => c.hasYou)
    if (filter === 'risk') result = result.filter(c => getRiskPct(c.stakers[0]?.value || 0, c.total) > 0.6)
    if (rarity !== 'all') result = result.filter(c => c.rarity === rarity)
    if (kind !== 'all') result = result.filter(c => c.kind === kind)
    if (category !== 'all') result = result.filter(c => c.category === category)
    if (stake === 'staked') result = result.filter(c => c.total > 0)
    if (stake === 'unstaked') result = result.filter(c => c.total <= 0)
    if (stake === 'mine') result = result.filter(c => c.hasYou)
    if (sort === 'name') result.sort((a, b) => a.name.localeCompare(b.name))
    else if (sort === 'id') result.sort((a, b) => Number(a.tokenId ?? a.id) - Number(b.tokenId ?? b.id))
    else if (sort === 'rarity') result.sort((a, b) => (a.rarity || '').localeCompare(b.rarity || '') || a.name.localeCompare(b.name))
    else result.sort((a, b) => b.total - a.total)
    return result
  }, [search, sort, filter, rarity, kind, stake, category, cardData])

  const categoryCounts = useMemo(() => {
    const counts = { Combat: 0, Consumable: 0, Counter: 0 }
    cardData.forEach(c => { counts[c.category] += 1 })
    return counts
  }, [cardData])

  useEffect(() => { setVisibleCount(12) }, [search, sort, filter, rarity, kind, stake, category])

  useEffect(() => {
    const node = loadMoreRef.current
    if (!node) return
    const io = new IntersectionObserver((entries) => {
      if (entries.some(e => e.isIntersecting)) setVisibleCount(n => n + 12)
    }, { rootMargin: '240px' })
    io.observe(node)
    return () => io.disconnect()
  }, [cards.length, visibleCount])

  const visibleCards = cards.slice(0, visibleCount)

  // Reward breakdown (estimated from pending)
  const pendingNum = parseFloat(pendingRewards) || 0
  const rewardBreakdown = {
    total: pendingNum,
    cardPools: pendingNum * 0.7,
    ethPool: pendingNum * 0.2,
    bonuses: pendingNum * 0.1,
    cards: cardData.filter(c => c.hasYou).map(c => ({
      name: c.name,
      reward: c.total > 0 ? (c.myStake / c.total) * pendingNum * 0.7 : 0,
    })),
  }

  const handleClaimAll = async () => {
    try {
      await whirlpool.claimRewards()
      toast.success('Rewards claimed!')
    } catch (err: any) { toast.error(err?.shortMessage || err?.message || 'Claim failed') }
  }

  const handleStake = async (cardId: number, e: React.MouseEvent) => {
    e.stopPropagation()
    const amount = prompt('Amount to stake:')
    if (amount && parseFloat(amount) > 0) {
      try {
        await whirlpool.stake(cardId, amount)
        const card = whirlpool.cards.find(c => c.id === cardId)
        toast.success(`${amount} $${card?.symbol || 'cardTOKEN'} Staked`)
      } catch (err: any) { toast.error(err?.shortMessage || err?.message || 'Stake failed') }
    }
  }

  const handleUnstake = async (cardId: number, e: React.MouseEvent) => {
    e.stopPropagation()
    const card = whirlpool.cards.find(c => c.id === cardId)
    const shares = card?.myShares || '0'
    const effective = card?.myStake || '0'
    const amount = prompt(`Shares to unstake (you have ${parseFloat(shares).toFixed(2)} shares ≈ ${parseFloat(effective).toFixed(2)} tokens):`, shares)
    if (amount && parseFloat(amount) > 0) {
      try {
        await whirlpool.unstake(cardId, amount)
        const card = whirlpool.cards.find(c => c.id === cardId)
        toast.success(`${amount} $${card?.symbol || 'cardTOKEN'} Unstaked`)
      } catch (err: any) { toast.error(err?.shortMessage || err?.message || 'Unstake failed') }
    }
  }

  return (
    <div className="page-shell" style={{ width: '100%', margin: '60px 0 32px', padding: '0 24px', position: 'relative', minHeight: '100vh' }}>

      {/* ── Header: open, no box ── */}
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 8 }}>
        <div>
          <h2 style={{
            fontFamily: "'Cinzel', serif",
            fontSize: 32,
            fontWeight: 900,
            color: '#8a6d2b',
            margin: 0,
            letterSpacing: 1,
          }}>
            Whirlpool Staking
          </h2>
          <p style={{
            fontFamily: "'DM Mono', monospace",
            fontSize: 12,
            fontWeight: 600,
            color: '#4a4d5a',
            margin: '2px 0 0',
          }}>
            Stake tokens · Own cards · Earn rewards
          </p>
        </div>
      </div>

      {/* ── Thin gold separator ── */}
      <div style={{ height: 1, background: 'linear-gradient(90deg, #c8a55a, transparent 80%)', marginBottom: 24 }} />

      {/* ── Stats: floating chips, not boxes ── */}
      <div style={{ display: 'flex', gap: 32, marginBottom: 28, flexWrap: 'wrap' }}>
        {[
          { label: 'Cards', value: (whirlpool.cards.length || allCardData.length).toString(), accent: false },
          { label: 'Total Staked', value: totalStaked.toFixed(2), accent: false },
          { label: 'Your Stakes', value: yourStakes.toFixed(2), accent: true },
          { label: 'Pending Rewards', value: parseFloat(pendingRewards).toFixed(4), accent: true },
        ].map(stat => (
          <div key={stat.label} style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
            <span style={{
              fontFamily: "'DM Mono', monospace",
              fontSize: 10,
              color: '#4a4d5a',
              textTransform: 'uppercase',
              letterSpacing: 1,
            }}>
              {stat.label}
            </span>
            <span style={{
              fontFamily: "'DM Mono', monospace",
              fontSize: 20,
              color: stat.accent ? '#8a6d2b' : '#2a2d3a',
              fontWeight: 700,
            }}>
              {stat.value}
            </span>
          </div>
        ))}

        {/* Claim + breakdown toggle */}
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, alignItems: 'center' }}>
          <button
            onClick={() => setRewardsOpen(!rewardsOpen)}
            style={{
              fontFamily: "'DM Mono', monospace",
              fontSize: 11,
              padding: '6px 14px',
              border: '1px solid rgba(200,165,90,0.3)',
              background: 'transparent',
              color: '#8a6d2b',
              cursor: 'pointer',
              borderRadius: 2,
            }}
          >
            {rewardsOpen ? '✕ Close' : '📊 Breakdown'}
          </button>
          <button
            onClick={handleClaimAll}
            style={{
              fontFamily: "'Cinzel', serif",
              fontSize: 12,
              fontWeight: 700,
              color: '#1a1d2e',
              background: 'linear-gradient(135deg, #c8a55a, #e8c56a)',
              border: 'none',
              padding: '8px 20px',
              borderRadius: 2,
              cursor: 'pointer',
              boxShadow: '0 2px 10px rgba(200,165,90,0.25)',
            }}
          >
            ⚡ Claim All
          </button>
        </div>
      </div>

      {/* ── Rewards Breakdown Panel (slides open) ── */}
      <AnimatePresence>
        {rewardsOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3 }}
            style={{ overflow: 'hidden', marginBottom: 24 }}
          >
            <div style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: 20,
              padding: '20px 0',
              borderTop: '1px solid rgba(200,165,90,0.15)',
              borderBottom: '1px solid rgba(200,165,90,0.15)',
            }}>
              {/* Left: source breakdown */}
              <div>
                <h3 style={{
                  fontFamily: "'Cinzel', serif",
                  fontSize: 14,
                  color: '#8a6d2b',
                  margin: '0 0 16px',
                }}>
                  Reward Sources
                </h3>
                {[
                  { label: 'Card Pool Fees', value: rewardBreakdown.cardPools, pct: 70, color: '#0ea5e9' },
                  { label: 'ETH Staking Pool', value: rewardBreakdown.ethPool, pct: 20, color: '#8b5cf6' },
                  { label: 'Ownership Bonuses', value: rewardBreakdown.bonuses, pct: 10, color: '#f97316' },
                ].map(src => (
                  <div key={src.label} style={{ marginBottom: 14 }}>
                    <div style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      marginBottom: 4,
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <div style={{ width: 8, height: 8, borderRadius: '50%', background: src.color }} />
                        <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 12, fontWeight: 700, color: '#2a2d3a' }}>
                          {src.label}
                        </span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                        <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 14, color: '#2a2d3a', fontWeight: 600 }}>
                          {src.value.toFixed(4)}
                        </span>
                        <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, fontWeight: 700, color: '#4a4d5a' }}>
                          {src.pct}%
                        </span>
                      </div>
                    </div>
                    {/* Progress bar */}
                    <div style={{ height: 3, background: 'rgba(255,255,255,0.05)', borderRadius: 2 }}>
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${src.pct}%` }}
                        transition={{ duration: 0.8, delay: 0.2 }}
                        style={{ height: '100%', background: src.color, borderRadius: 2 }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Right: per-card rewards */}
              <div>
                <h3 style={{
                  fontFamily: "'Cinzel', serif",
                  fontSize: 14,
                  color: '#8a6d2b',
                  margin: '0 0 16px',
                }}>
                  Your Card Rewards
                </h3>
                {rewardBreakdown.cards.length === 0 ? (
                  <p style={{ fontFamily: "'DM Mono', monospace", fontSize: 12, color: '#4a4d5a' }}>
                    No staked positions yet
                  </p>
                ) : rewardBreakdown.cards.map(cr => (
                  <div key={cr.name} style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '8px 0',
                    borderBottom: '1px solid rgba(255,255,255,0.04)',
                  }}>
                    <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 12, fontWeight: 700, color: '#2a2d3a' }}>
                      {cr.name}
                    </span>
                    <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 13, color: '#8a6d2b', fontWeight: 800 }}>
                      +{cr.reward.toFixed(4)}
                    </span>
                  </div>
                ))}
                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  padding: '10px 0 0',
                  marginTop: 4,
                }}>
                  <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 11, fontWeight: 700, color: '#4a4d5a', textTransform: 'uppercase' }}>
                    ETH Pool (1.5x boost)
                  </span>
                  <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 13, color: '#8b5cf6', fontWeight: 600 }}>
                    +{rewardBreakdown.ethPool.toFixed(4)}
                  </span>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Sticky search and filters ── */}
      <div className="stake-toolbar">
        <input
          type="search"
          placeholder="Search name, ID, type, rarity, stats…"
          value={search}
          onChange={e => setSearch(e.target.value)}
          aria-label="Search cards"
          style={{
            background: 'rgba(255,255,255,0.55)',
            border: '1px solid #b7bdd6',
            borderRadius: 8,
            color: '#1a1d2e',
            padding: '8px 10px',
            fontSize: 13,
            fontFamily: "'DM Mono', monospace",
            outline: 'none',
            width: '100%',
            boxSizing: 'border-box',
          }}
        />
        <div className="stake-toolbar-row">
          {([
            { key: 'all' as FilterKey, label: 'All' },
            { key: 'myStakes' as FilterKey, label: 'Mine' },
            { key: 'topHolders' as FilterKey, label: 'Top' },
            { key: 'risk' as FilterKey, label: 'At Risk' },
          ]).map(opt => (
            <button
              key={opt.key}
              onClick={() => setFilter(opt.key)}
              style={{
                fontFamily: "'DM Mono', monospace",
                fontSize: 11,
                padding: '4px 10px',
                border: 'none',
                borderRadius: 12,
                background: filter === opt.key ? 'rgba(200,165,90,0.2)' : 'transparent',
                color: filter === opt.key ? '#8a6d2b' : '#4a4d5a',
                cursor: 'pointer',
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <div className="stake-toolbar-row">
          {CARD_CATEGORIES.map(cat => (
            <button
              key={cat}
              onClick={() => setCategory(prev => prev === cat ? 'all' : cat)}
              style={{
                fontFamily: "'DM Mono', monospace",
                fontSize: 11,
                padding: '4px 10px',
                border: 'none',
                borderRadius: 12,
                background: category === cat ? 'rgba(200,165,90,0.2)' : 'transparent',
                color: category === cat ? '#8a6d2b' : '#4a4d5a',
                cursor: 'pointer',
              }}
            >
              {cat} ({categoryCounts[cat]})
            </button>
          ))}
        </div>
        <div className="stake-toolbar-row">
          <select value={rarity} onChange={e => setRarity(e.target.value)} aria-label="Filter by rarity">
            <option value="all">Rarity</option>
            {rarities.map(r => <option key={r} value={r}>{r}</option>)}
          </select>
          <select value={kind} onChange={e => setKind(e.target.value)} aria-label="Filter by type">
            <option value="all">Type</option>
            {kinds.map(k => <option key={k} value={k}>{k}</option>)}
          </select>
          <select value={stake} onChange={e => setStake(e.target.value as StakeKey)} aria-label="Filter by staked status">
            <option value="any">Stake</option>
            <option value="staked">Staked</option>
            <option value="unstaked">Unstaked</option>
            <option value="mine">My stake</option>
          </select>
          <select value={sort} onChange={e => setSort(e.target.value as SortKey)} aria-label="Sort cards">
            <option value="name">A→Z</option>
            <option value="total">Staked</option>
            <option value="id">ID</option>
            <option value="rarity">Rarity</option>
          </select>
        </div>
      </div>

      {/* ── Card grid: open layout, cards breathe ── */}
      <p className="stake-count">Showing {Math.min(visibleCount, cards.length)} of {cards.length}</p>
      <div className="stake-card-row" style={{
        display: 'grid',
        gridTemplateColumns: narrow ? '1fr' : 'repeat(auto-fill, minmax(min(360px, 100%), 1fr))',
        gap: narrow ? 20 : 32,
        justifyItems: 'center',
        padding: narrow ? '0 4px' : 0,
      }}>
        {/* WETH Pool Card — always first */}
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: 'easeOut' }}
          style={{ cursor: 'default', width: narrow ? '100%' : 330, maxWidth: narrow ? 420 : 330 }}
        >
          <div style={{
            width: '100%', minHeight: (narrow ? 280 : 330) * (7/5),
            borderRadius: 8,
            background: 'linear-gradient(145deg, #1a1d2e, #22252f)',
            border: '2px solid #6366f1',
            boxShadow: '0 0 20px rgba(99,102,241,0.15), 0 8px 32px rgba(0,0,0,0.4)',
            display: 'flex', flexDirection: 'column',
            overflowY: 'auto', position: 'relative',
          }}>
            {/* Header */}
            <div style={{
              padding: '16px 20px 12px',
              background: 'linear-gradient(135deg, #4338ca, #6366f1)',
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            }}>
              <div>
                <div style={{ fontFamily: "'Cinzel', serif", fontSize: 18, fontWeight: 900, color: '#fff', letterSpacing: 1 }}>
                  Ξ WETH POOL
                </div>
                <div style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: 'rgba(255,255,255,0.6)', marginTop: 2 }}>
                  Global Fee Rewards
                </div>
              </div>
              <div style={{
                width: 44, height: 44, borderRadius: '50%',
                background: 'linear-gradient(135deg, #818cf8, #c4b5fd)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 22, fontWeight: 900, color: '#1e1b4b',
                boxShadow: '0 4px 12px rgba(99,102,241,0.4)',
              }}>
                Ξ
              </div>
            </div>

            {/* Stats */}
            <div style={{ flex: 1, padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 10 }}>
              {[
                { label: 'Your Shares', value: `${parseFloat(whirlpool.myWethShares).toFixed(4)}`, highlight: parseFloat(whirlpool.myWethShares) > 0 },
                { label: 'Claimable WETH', value: `${parseFloat(whirlpool.claimableWeth).toFixed(4)} WETH`, highlight: parseFloat(whirlpool.claimableWeth) > 0 },
                { label: 'Claimable WAVES', value: `${parseFloat(whirlpool.claimableWaves).toFixed(4)} WAVES`, highlight: parseFloat(whirlpool.claimableWaves) > 0 },
                { label: 'ETH Balance', value: `${parseFloat(whirlpool.ethBalance).toFixed(4)} ETH` },
                { label: 'Pool WETH', value: `${parseFloat(whirlpool.wethPoolWeth).toFixed(4)}` },
                { label: 'Pool WAVES', value: `${parseFloat(whirlpool.wethPoolWaves).toFixed(4)}` },
                { label: 'Pending Rewards', value: `${parseFloat(whirlpool.pendingGlobal).toFixed(6)} ETH`, highlight: parseFloat(whirlpool.pendingGlobal) > 0 },
              ].map(s => (
                <div key={s.label} style={{
                  display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                  padding: '8px 12px', borderRadius: 4,
                  background: s.highlight ? 'rgba(99,102,241,0.08)' : 'rgba(255,255,255,0.02)',
                  border: `1px solid ${s.highlight ? 'rgba(99,102,241,0.3)' : 'rgba(58,61,74,0.3)'}`,
                }}>
                  <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: '#6b7280', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                    {s.label}
                  </span>
                  <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 12, fontWeight: 700, color: s.highlight ? '#818cf8' : '#d0d0d0' }}>
                    {s.value}
                  </span>
                </div>
              ))}

              <div style={{ fontFamily: "'DM Mono', monospace", fontSize: 9, color: '#4a4d5a', textAlign: 'center', marginTop: 4, fontStyle: 'italic' }}>
                Stake WETH to earn a share of all mint fees
              </div>
            </div>

            {/* Action buttons */}
            <div style={{
              padding: '12px 20px 16px',
              display: 'flex', gap: 8,
              borderTop: '1px solid rgba(99,102,241,0.15)',
            }}>
              <button
                onClick={async () => {
                  const amt = prompt('Amount of ETH to wrap & stake:')
                  if (amt && parseFloat(amt) > 0) {
                    try {
                      await whirlpool.wrapEth(amt)
                      await whirlpool.stakeWETH(amt)
                      toast.success(`${amt} ETH → WETH Staked`)
                    } catch (e: any) { toast.error(e?.shortMessage || e?.message || 'Stake failed') }
                  }
                }}
                style={{
                  flex: 1, padding: '8px 0', borderRadius: 4,
                  background: 'linear-gradient(135deg, #4338ca, #6366f1)',
                  border: 'none', cursor: 'pointer',
                  fontFamily: "'Cinzel', serif", fontSize: 11, fontWeight: 700, color: '#fff',
                }}
              >
                ⬆ Stake
              </button>
              <button
                onClick={async () => {
                  const shares = whirlpool.myWethShares
                  const claimable = whirlpool.claimableWeth
                  const amt = prompt(`Shares to unstake (you have ${parseFloat(shares).toFixed(4)} shares ≈ ${parseFloat(claimable).toFixed(4)} WETH):`)
                  if (amt && parseFloat(amt) > 0) {
                    try { await whirlpool.unstakeWETH(amt); toast.success(`Unstaked → WETH`) }
                    catch (e: any) { toast.error(e?.shortMessage || e?.message || 'Unstake failed') }
                  }
                }}
                style={{
                  flex: 1, padding: '8px 0', borderRadius: 4,
                  background: 'transparent',
                  border: '1px solid #6366f1', cursor: 'pointer',
                  fontFamily: "'Cinzel', serif", fontSize: 11, fontWeight: 700, color: '#6366f1',
                }}
              >
                ⬇ Unstake
              </button>
              {parseFloat(whirlpool.pendingGlobal) > 0 && (
                <button
                  onClick={async () => {
                    try { await whirlpool.claimRewards(); toast.success('Rewards claimed!') }
                    catch (e: any) { toast.error(e?.shortMessage || e?.message || 'Claim failed') }
                  }}
                  style={{
                    flex: 1, padding: '8px 0', borderRadius: 4,
                    background: 'linear-gradient(135deg, #c8a55a, #e8c96a)',
                    border: 'none', cursor: 'pointer',
                    fontFamily: "'Cinzel', serif", fontSize: 11, fontWeight: 700, color: '#1a1d2e',
                  }}
                >
                  ★ Claim
                </button>
              )}
            </div>
          </div>
        </motion.div>

        {visibleCards.map((card, i) => {
          const risk = getRiskPct(card.stakers[0]?.value || 0, card.total)
          const sorted = [...card.stakers].sort((a, b) => b.value - a.value)
          const ownerLabel = shortAddr(card.owner)
          const hasYou = card.hasYou
          const CARD_W = narrow ? 0 : 330

          return (
            <motion.div
              key={card.name}
              data-card-wrapper
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, delay: Math.min(i, 6) * 0.03, ease: 'easeOut' }}
              onClick={(e) => {
                setModalSourceRect(e.currentTarget.getBoundingClientRect())
                const chainCard = onChainByName.get(card.name.toLowerCase())
                if (chainCard) {
                  setModalCardId(chainCard.id)
                }
              }}
              style={{
                cursor: 'pointer',
                position: 'relative',
                width: narrow ? '100%' : CARD_W,
                maxWidth: narrow ? 420 : CARD_W,
              }}
              whileHover={{ scale: 1.03 }}
            >
              {/* Card container */}
              <div style={{
                width: '100%',
                aspectRatio: '5 / 7',
                overflow: 'hidden',
                outline: hasYou ? '2px solid #8a6d2b' : 'none',
                position: 'relative',
              }}>
                <CardFromData name={card.name} width={CARD_W} fallbackData={buildFallbackCard(card.name)} />

                {/* Top 4 holders overlay on hover (only if on-chain) */}
                {card.onChain && card.stakers.length > 0 && (
                  <div
                    className="holders-overlay"
                    style={{
                      position: 'absolute',
                      top: 10,
                      left: 10,
                      right: 10,
                      zIndex: 10,
                      opacity: 0,
                      transition: 'opacity 0.2s',
                      pointerEvents: 'none',
                    }}
                  >
                      {sorted.slice(0, 4).map((staker, si) => {
                        const pct = card.total > 0 ? ((staker.value / card.total) * 100).toFixed(1) : '0'
                        return (
                          <div key={si} style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                            padding: '3px 0',
                            borderBottom: si < 3 ? '1px solid rgba(255,255,255,0.1)' : 'none',
                          }}>
                            <span style={{
                              fontFamily: "'DM Mono', monospace",
                              fontSize: 11,
                              fontWeight: 800,
                              color: si === 0 ? '#e8d5a0' : 'rgba(255,255,255,0.7)',
                              width: 16,
                              textAlign: 'right',
                            }}>
                              {si + 1}.
                            </span>
                            <div style={{
                              width: 7, height: 7, borderRadius: '50%',
                              background: staker.color,
                              flexShrink: 0,
                            }} />
                            <span style={{
                              fontFamily: "'DM Mono', monospace",
                              fontSize: 10,
                              fontWeight: 700,
                              color: staker.isYou ? '#e8d5a0' : 'rgba(255,255,255,0.85)',
                              flex: 1,
                              textShadow: '0 1px 2px rgba(0,0,0,0.8)',
                            }}>
                              {staker.label}{staker.isYou ? ' (You)' : ''}{si === 0 ? ' ★' : ''}
                            </span>
                            <span style={{
                              fontFamily: "'DM Mono', monospace",
                              fontSize: 10,
                              fontWeight: 700,
                              color: 'rgba(255,255,255,0.6)',
                              textShadow: '0 1px 2px rgba(0,0,0,0.8)',
                            }}>
                              {pct}%
                            </span>
                          </div>
                        )
                      })}
                  </div>
                )}

                {/* Card name overlay at bottom */}
                <div style={{
                  position: 'absolute',
                  bottom: 0,
                  left: 0,
                  right: 0,
                  padding: '24px 10px 10px',
                  background: 'linear-gradient(transparent, rgba(0,0,0,0.75))',
                  borderRadius: '0 0 4px 4px',
                }}>
                  <div style={{
                    fontFamily: "'Cinzel', serif",
                    fontSize: 13,
                    fontWeight: 900,
                    color: '#f0e6d0',
                    textShadow: '0 1px 3px rgba(0,0,0,0.8)',
                  }}>
                    {card.name}
                  </div>
                  <div style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginTop: 2,
                  }}>
                    <span style={{
                      fontFamily: "'DM Mono', monospace",
                      fontSize: 9,
                      fontWeight: 700,
                      color: '#d1c4a0',
                      textShadow: '0 1px 2px rgba(0,0,0,0.8)',
                    }}>
                      ★ {ownerLabel.slice(0, 10)}
                    </span>
                    {hasYou && (
                      <span style={{
                        fontFamily: "'DM Mono', monospace",
                        fontSize: 8,
                        fontWeight: 800,
                        color: '#e8d5a0',
                        background: 'rgba(0,0,0,0.4)',
                        padding: '1px 6px',
                        borderRadius: 2,
                        letterSpacing: 1,
                      }}>
                        YOU
                      </span>
                    )}
                  </div>
                </div>

                {/* Risk bar at very bottom */}
                <div style={{
                  position: 'absolute',
                  bottom: 0,
                  left: 0,
                  right: 0,
                  height: 3,
                  borderRadius: '0 0 4px 4px',
                  overflow: 'hidden',
                }}>
                  <div style={{
                    width: `${risk * 100}%`,
                    height: '100%',
                    background: risk > 0.6 ? '#ef4444' : risk > 0.3 ? '#f59e0b' : '#10b981',
                  }} />
                </div>
              </div>

              {/* Card click opens modal directly — no expand panel */}
            </motion.div>
          )
        })}
      </div>

      {visibleCount < cards.length && <div ref={loadMoreRef} style={{ height: 24 }} />}

      {cards.length === 0 && (
        <p style={{
          fontFamily: "'DM Mono', monospace",
          color: '#4a4d5a',
          textAlign: 'center',
          padding: '80px 0',
        }}>
          {whirlpool.cards.length === 0 && allCardData.length === 0
            ? 'Loading cards...'
            : category === 'Counter'
              ? 'No counter cards yet'
              : 'No cards match your search.'}
        </p>
      )}


      {modalCard && (
        <CardDetailModal
          card={modalCard}
          sourceRect={modalSourceRect}
          onClose={() => { setModalCardId(null); setModalSourceRect(null); window.history.replaceState({}, '', '#whirlpool-stake') }}
          onStake={(id) => handleStake(id, { stopPropagation: () => {} } as any)}
          onUnstake={(id) => handleUnstake(id, { stopPropagation: () => {} } as any)}
          getCardEvents={whirlpool.getCardEvents}
        />
      )}

    </div>
  )
}
