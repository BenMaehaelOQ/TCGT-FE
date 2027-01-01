/** SwapPage — Whirlpool swapStake Interface
 *
 * Redesigned to match StakingDashboard visual philosophy:
 * - All inline styles (no Tailwind)
 * - Gold steampunk theme (#c8a55a, #8a6d2b)
 * - Stats header bar
 * - Card grids for inventory and market
 * - Compact center swap panel
 * - Cinzel + DM Mono fonts
 * - Framer Motion animations
 */

import { useState, useMemo, useEffect, useRef } from 'react'
import { formatEther, parseEther } from 'viem'
import { useToast } from '../components/Toast'
import { useWhirlpool, readCardPool, readWethPool, readTokenBalance, readStake, type PoolReserves } from '../hooks/useWhirlpool'
import { useCardData } from '../hooks/useCardData'
import CardFromData, { buildFallbackCard } from '../components/CardFromData'
import SnapCarousel from '../components/SnapCarousel'
import { cardCategory, type CardCategory } from '../lib/cardCategory'
import CardFilterBar from '../components/CardFilterBar'
// CardState type removed — no longer needed without modal

// ─── Types ──────────────────────────────────────────────────────
interface CardPool {
  id: number
  name: string
  number: number
  image: string
  rarity: 'Common' | 'Rare' | 'Epic' | 'Legendary'
  type: string
  category: CardCategory
  owner: string
  ownerShares: number
  totalStaked: number
  priceWaves: number
  topStakers: { address: string; shares: number; percentage: number }[]
  stealAmount: number
  userShares?: number
  userPercentage?: number
  isOwner?: boolean
}

// ─── Helpers ────────────────────────────────────────────────────
// ─── Slippage Estimation (constant product AMM) ──────────────
const SWAP_FEE_BPS = 30 // 0.3%
const BPS = 10000

/**
 * Estimate output from a constant product swap, matching SurfSwap: 0.3% fee on the input,
 * plus 0.3% on the output when a card or WETH is sold for WAVES (`outputFee`).
 */
function quoteAmmSwap(amountIn: number, reserveIn: number, reserveOut: number, outputFee = false): { amountOut: number; priceImpact: number } {
  if (reserveIn <= 0 || reserveOut <= 0 || amountIn <= 0) return { amountOut: 0, priceImpact: 0 }
  const amtAfterFee = amountIn * (1 - SWAP_FEE_BPS / BPS)
  // Same as reserveOut - k / newReserveIn, without losing precision on small amounts
  const grossOut = reserveOut * amtAfterFee / (reserveIn + amtAfterFee)
  const amountOut = outputFee ? grossOut * (1 - SWAP_FEE_BPS / BPS) : grossOut
  // Price impact: compare effective price vs mid-market
  const midPrice = reserveOut / reserveIn
  const effectivePrice = amountOut / amountIn
  const priceImpact = midPrice > 0 ? (1 - effectivePrice / midPrice) * 100 : 0
  return { amountOut, priceImpact }
}

/** Quote card→WETH: card→WAVES (card pool) → WAVES→WETH (weth pool) */
function quoteCardToEth(tokenAmount: number, cardWavesR: number, cardCardsR: number, wethPoolWavesR: number, wethPoolWethR: number) {
  const hop1 = quoteAmmSwap(tokenAmount, cardCardsR, cardWavesR, true) // card→WAVES
  const hop2 = quoteAmmSwap(hop1.amountOut, wethPoolWavesR, wethPoolWethR) // WAVES→WETH
  const midWaves = tokenAmount * (cardWavesR / cardCardsR)
  const midWeth = midWaves * (wethPoolWethR / wethPoolWavesR)
  const totalImpact = midWeth > 0 ? (1 - hop2.amountOut / midWeth) * 100 : 0
  return { wavesOut: hop1.amountOut, wethOut: hop2.amountOut, priceImpact: totalImpact, hop1Impact: hop1.priceImpact, hop2Impact: hop2.priceImpact }
}

/** Quote WAVES→WETH */
function quoteWavesToEth(wavesAmount: number, wethPoolWavesR: number, wethPoolWethR: number) {
  const result = quoteAmmSwap(wavesAmount, wethPoolWavesR, wethPoolWethR)
  return { wethOut: result.amountOut, priceImpact: result.priceImpact }
}

/** Quote card→card: card→WAVES (source pool) → WAVES→card (target pool) */
function quoteCardToCard(tokenAmount: number, from: PoolReserves, to: PoolReserves) {
  const wavesOut = quoteAmmSwap(tokenAmount, from.other, from.waves, true).amountOut
  return { wavesOut, tokensOut: quoteAmmSwap(wavesOut, to.waves, to.other).amountOut }
}

/** Quote swapStake: it takes the staked tokens out of the source pool, then sells them back to it */
function quoteSwapStake(stakedTokens: number, from: PoolReserves, to: PoolReserves) {
  return quoteCardToCard(stakedTokens, { waves: from.waves, other: from.other - stakedTokens }, to)
}

/** Minimum to accept for one swap, in wei: its quote less the slippage tolerance */
function minReceived(quotedOut: number, slippageBps: number): bigint {
  const min = quotedOut > 0 ? parseEther((quotedOut * (1 - slippageBps / BPS)).toFixed(18)) : 0n
  // A zero minimum would accept any price, so refuse to swap without a usable quote
  if (min === 0n) throw new Error('No price available for this swap')
  return min
}


// Activity feed types
interface ActivityEntry {
  type: 'stake' | 'unstake' | 'swap' | 'ownership'
  actor: string
  amount: string
  time: string
}

const ACTIVITY_BADGE: Record<string, { bg: string; color: string; label: string }> = {
  stake:     { bg: 'rgba(16,185,129,0.15)', color: '#10b981', label: 'STAKE' },
  unstake:   { bg: 'rgba(239,68,68,0.15)',  color: '#ef4444', label: 'UNSTAKE' },
  swap:      { bg: 'rgba(59,130,246,0.15)', color: '#3b82f6', label: 'SWAP' },
  ownership: { bg: 'rgba(245,158,11,0.15)', color: '#f59e0b', label: 'OWNER' },
}

function shortAddr(addr: string): string {
  if (!addr || addr.length < 10) return addr || '???'
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`
}

function priceToRarity(price: number): 'Common' | 'Rare' | 'Epic' | 'Legendary' {
  if (price >= 1) return 'Legendary'
  if (price >= 0.3) return 'Epic'
  if (price >= 0.1) return 'Rare'
  return 'Common'
}

// ─── Main SwapPage ──────────────────────────────────────────────
export default function SwapPage() {
  const whirlpool = useWhirlpool()
  const { cards: allCardData } = useCardData()
  const toast = useToast()
  const [inventorySearch, setInventorySearch] = useState('')
  const [marketSearch, setMarketSearch] = useState('')
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set())
  const [targetId, setTargetId] = useState<number | null>(null)
  const [marketCategory, setMarketCategory] = useState<'all' | CardCategory>('all')
  const [marketSort, setMarketSort] = useState<'name' | 'id' | 'price' | 'rarity'>('name')
  const [hoveredMarketCard, setHoveredMarketCard] = useState<string | null>(null)
  const [hoverActivity, setHoverActivity] = useState<ActivityEntry[]>([])
  const [buyWavesMode, setBuyWavesMode] = useState(false)
  const [buyWavesAmount, setBuyWavesAmount] = useState('')
  const [cashOutOpen, setCashOutOpen] = useState(false)
  const [cashOutMode, setCashOutMode] = useState<'waves' | 'card'>('waves')
  const [cashOutCardId, setCashOutCardId] = useState<number | null>(null)
  const [cashOutAmount, setCashOutAmount] = useState('')
  const [cashingOut, setCashingOut] = useState(false)
  const [loadingActivity, setLoadingActivity] = useState(false)
  const [wavesAmount, setWavesAmount] = useState('')
  const [includeWaves, setIncludeWaves] = useState(false)

  // Impressive slippage protection (addresses previous audit finding)
  const [slippageBps, setSlippageBps] = useState(50) // 0.50% default - user configurable
  const slippageOptions = [10, 25, 50, 100, 200] // 0.1%, 0.25%, 0.5%, 1%, 2%

  // Build cardData.json lookup by name for enrichment
  const cardDataByName = useMemo(() => {
    const map = new Map<string, typeof allCardData[0]>()
    allCardData.forEach(c => map.set(c.name.toLowerCase(), c))
    return map
  }, [allCardData])

  const catalogCards = useMemo(() => allCardData.map((cd, index) => ({
    id: index,
    name: cd.name,
    symbol: cd.type || '',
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
  // cardData.json is the deck: a card on the chain that is not in it is not shown.
  const sourceCards = useMemo(() => whirlpool.cards.length > 0
    ? whirlpool.cards.filter(c => cardDataByName.has(c.name.toLowerCase()))
    : catalogCards, [whirlpool.cards, catalogCards, cardDataByName])

  // Build on-chain lookup by name
  const onChainByName = useMemo(() => {
    const map = new Map<string, typeof sourceCards[0]>()
    sourceCards.forEach(c => map.set(c.name.toLowerCase(), c))
    return map
  }, [sourceCards])

  // Source of truth: ON-CHAIN data, enrich with cardData.json
  const allPools: CardPool[] = useMemo(() => sourceCards.map((chain) => {
    const cd = cardDataByName.get(chain.name.toLowerCase())
    const price = parseFloat(chain.price) || 0
    const totalStaked = parseFloat(chain.cardReserve) || 0
    const ownerShares = totalStaked
    const owner = chain.owner || ''
    return {
      id: chain.id,
      name: chain.name,
      number: chain.id + 1,
      image: cd?.image || chain.uri || '',
      rarity: priceToRarity(price),
      type: cd?.type || chain.symbol || '',
      category: cardCategory(cd?.type, cd?.category),
      owner: owner ? shortAddr(owner) : '—',
      ownerShares,
      totalStaked,
      priceWaves: price,
      topStakers: owner ? [{ address: shortAddr(owner), shares: ownerShares, percentage: 100 }] : [],
      stealAmount: Math.max(0, ownerShares * 0.51),
    }
  }), [sourceCards, cardDataByName])

  const myCards: CardPool[] = useMemo(() => allPools.filter(pool => {
    const chain = onChainByName.get(pool.name.toLowerCase())
    return chain && (parseFloat(chain.myBalance) > 0 || parseFloat(chain.myStake) > 0)
  }).map(pool => {
    const chain = onChainByName.get(pool.name.toLowerCase())!
    const myStake = parseFloat(chain.myStake) || 0
    const myBalance = parseFloat(chain.myBalance) || 0
    return {
      ...pool,
      userShares: myStake + myBalance,
      userPercentage: pool.totalStaked > 0 ? Math.round((myStake / pool.totalStaked) * 100) : 0,
      isOwner: chain.owner.toLowerCase() === whirlpool.address?.toLowerCase(),
    }
  }), [allPools, onChainByName, whirlpool.address])

  const selectedCards = myCards.filter(c => selectedIds.has(c.id))
  const targetPool = allPools.find(p => p.id === targetId) || null

  const totalValue = useMemo(() => {
    return myCards.reduce((sum, c) => sum + (c.userShares || 0) * c.priceWaves, 0)
  }, [myCards])

  const filteredInventory = useMemo(() => {
    if (!inventorySearch) return myCards
    const q = inventorySearch.toLowerCase()
    return myCards.filter(c => c.name.toLowerCase().includes(q) || c.type.toLowerCase().includes(q))
  }, [inventorySearch, myCards])

  const filteredMarket = useMemo(() => {
    let cards = allPools
    if (marketSearch) {
      const q = marketSearch.toLowerCase()
      cards = cards.filter(c => c.name.toLowerCase().includes(q) || c.type.toLowerCase().includes(q))
    }
    if (marketCategory !== 'all') {
      cards = cards.filter(c => c.category === marketCategory)
    }
    const rarityRank = { Legendary: 0, Epic: 1, Rare: 2, Common: 3 }
    cards = [...cards].sort((a, b) => {
      if (marketSort === 'id') return a.id - b.id
      if (marketSort === 'price') return b.priceWaves - a.priceWaves || a.name.localeCompare(b.name)
      if (marketSort === 'rarity') return rarityRank[a.rarity] - rarityRank[b.rarity] || a.name.localeCompare(b.name)
      return a.name.localeCompare(b.name)
    })
    return cards
  }, [marketSearch, marketCategory, marketSort, allPools])

  const [marketVisible, setMarketVisible] = useState(12)
  const marketMoreRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => { setMarketVisible(12) }, [marketSearch, marketCategory, marketSort])
  useEffect(() => {
    const node = marketMoreRef.current
    if (!node) return
    const io = new IntersectionObserver((entries) => {
      if (entries.some(e => e.isIntersecting)) setMarketVisible(n => n + 12)
    }, { rootMargin: '200px' })
    io.observe(node)
    return () => io.disconnect()
  }, [filteredMarket.length, marketVisible])
  const visibleMarket = filteredMarket.slice(0, marketVisible)
  const toggleSelect = (id: number) => {
    setSelectedIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })
  }

  const removeSelected = (id: number) => {
    setSelectedIds(prev => { const n = new Set(prev); n.delete(id); return n })
  }

  const parsedWaves = parseFloat(wavesAmount) || 0
  const hasCardSelection = selectedIds.size > 0
  const hasWavesInput = includeWaves && parsedWaves > 0
  const canSwap = (hasCardSelection || hasWavesInput) && targetId !== null && !selectedIds.has(targetId!)

  const swapEstimate = useMemo(() => {
    if ((!hasCardSelection && !hasWavesInput) || !targetPool) return null
    const midWaves = selectedCards.reduce((sum, p) => sum + (p.userShares || 0) * p.priceWaves, 0) + (hasWavesInput ? parsedWaves : 0)
    const tokensOutMid = targetPool.priceWaves > 0 ? midWaves / targetPool.priceWaves : 0

    // Walk through the same legs, in the same order, as handleSwap. Each one moves the target pool's price.
    const targetChain = whirlpool.cards.find(c => c.id === targetPool.id)
    const target: PoolReserves = {
      waves: parseFloat(targetChain?.wavesReserve || '0'), other: parseFloat(targetChain?.cardReserve || '0'),
    }
    const feeKept = 1 - SWAP_FEE_BPS / BPS
    let totalWavesOut = 0
    let quotedOut = 0

    if (hasWavesInput) {
      const out = quoteAmmSwap(parsedWaves, target.waves, target.other).amountOut
      totalWavesOut += parsedWaves
      quotedOut += out
      target.waves += parsedWaves * feeKept
      target.other -= out
    }
    for (const card of selectedCards) {
      const c = whirlpool.cards.find(cc => cc.id === card.id)
      if (!c) continue
      const staked = parseFloat(c.myStake) || 0
      const wallet = parseFloat(c.myBalance) || 0
      const from: PoolReserves = { waves: parseFloat(c.wavesReserve), other: parseFloat(c.cardReserve) }
      if (staked > 0) {
        // The tokens swapStake buys stay in the target pool
        const leg = quoteSwapStake(staked, from, target)
        totalWavesOut += leg.wavesOut
        quotedOut += leg.tokensOut
        from.waves -= leg.wavesOut / feeKept
        target.waves += leg.wavesOut * feeKept
      }
      if (wallet > 0) {
        const leg = quoteCardToCard(wallet, from, target)
        totalWavesOut += leg.wavesOut
        quotedOut += leg.tokensOut
        target.waves += leg.wavesOut * feeKept
        target.other -= leg.tokensOut
      }
    }
    const tokensOut = quotedOut > 0 ? quotedOut : tokensOutMid
    const priceImpact = quotedOut > 0 && tokensOutMid > 0 ? (1 - quotedOut / tokensOutMid) * 100 : 0
    const wouldSteal = tokensOut > targetPool.ownerShares

    // Sum of the per-leg minimums handleSwap sends
    const minOut = quotedOut * (1 - slippageBps / BPS)

    return { wavesOut: totalWavesOut, tokensOut, tokensOutMid, priceImpact, wouldSteal, sourceCount: selectedCards.length, wavesAdded: hasWavesInput ? parsedWaves : 0, minOut }
  }, [selectedCards, targetPool, hasCardSelection, hasWavesInput, parsedWaves, whirlpool.cards, slippageBps])

  const handleSwap = async () => {
    if (!canSwap || targetId === null) return
    try {
      // Every leg moves the pools the next one trades against, so each minimum comes from
      // a quote on reserves read right before that leg.

      // 1. WAVES → card token swap (separate tx via SurfSwap AMM)
      if (hasWavesInput && parsedWaves > 0) {
        const target = await readCardPool(targetId)
        const quote = quoteAmmSwap(parsedWaves, target.waves, target.other)
        await whirlpool.swap('waves', `card-${targetId}`, wavesAmount, 'wallet', minReceived(quote.amountOut, slippageBps))
      }

      // 2. Card → card swaps
      if (selectedCards.length > 0) {
        for (const card of selectedCards) {
          const c = whirlpool.cards.find(cc => cc.id === card.id)
          if (!c) continue
          const staked = parseFloat(c.myStake) || 0
          const wallet = parseFloat(c.myBalance) || 0

          // Staked shares → swapStake
          if (staked > 0) {
            const [stake, from, target] = await Promise.all([
              readStake(card.id, whirlpool.address!), readCardPool(card.id), readCardPool(targetId),
            ])
            const quote = quoteSwapStake(stake, from, target)
            await whirlpool.swapStake(card.id, targetId, c.myShares, minReceived(quote.tokensOut, slippageBps))
          }
          // Wallet balance → sell to WAVES via AMM, then buy target card
          if (wallet > 0) {
            const [from, target] = await Promise.all([readCardPool(card.id), readCardPool(targetId)])
            const quote = quoteCardToCard(wallet, from, target)
            await whirlpool.swap(`card-${card.id}`, `card-${targetId}`, c.myBalance, 'wallet', minReceived(quote.tokensOut, slippageBps))
          }
        }
      }

      // Force fresh reload after all swaps
      await whirlpool.loadCards()
      toast.success('Swap complete!')
      setSelectedIds(new Set())
      setTargetId(null)
      setWavesAmount('')
      setIncludeWaves(false)
    } catch (err: any) { 
      toast.error(err?.shortMessage || err?.message || 'Swap failed')
      // Still refresh on error — partial swaps may have landed
      whirlpool.loadCards().catch(() => {})
    }
  }

  const handleBuyWaves = () => {
    setBuyWavesMode(true)
    setBuyWavesAmount('')
    setSelectedIds(new Set())
    setTargetId(null)
    setIncludeWaves(false)
  }

  const handleBuyWavesExecute = async () => {
    const amt = parseFloat(buyWavesAmount)
    if (!amt || amt <= 0 || !whirlpool.isConnected) return
    try {
      // Quote before wrapping, so a pool without a price fails before any ETH is wrapped
      const pool = await readWethPool()
      const buyMin = minReceived(quoteAmmSwap(amt, pool.other, pool.waves, true).amountOut, slippageBps)
      await whirlpool.wrapEth(buyWavesAmount)
      await whirlpool.swap('weth', 'waves', buyWavesAmount, 'wallet', buyMin)
      toast.success(`Bought WAVES with ${buyWavesAmount} ETH`)
      setBuyWavesMode(false)
      setBuyWavesAmount('')
      await whirlpool.loadCards()
    } catch (err: any) {
      toast.error(err?.shortMessage || err?.message || 'Buy WAVES failed')
      whirlpool.loadCards().catch(() => {})
    }
  }

  const cancelBuyWaves = () => {
    setBuyWavesMode(false)
    setBuyWavesAmount('')
  }

  const handleCashOut = async () => {
    if (!whirlpool.isConnected) { toast.error('Connect wallet first'); return }
    const amt = parseFloat(cashOutAmount)
    if (!amt || amt <= 0) { toast.error('Enter an amount'); return }
    if (cashOutMode === 'card' && cashOutCardId === null) {
      toast.error('Select a card first')
      return
    }
    setCashingOut(true)
    try {
      if (cashOutMode === 'waves') {
        const pool = await readWethPool()
        const minWeth = minReceived(quoteWavesToEth(amt, pool.waves, pool.other).wethOut, slippageBps)
        await whirlpool.swap('waves', 'weth', cashOutAmount, 'wallet', minWeth)
        toast.success(`Swapped ${cashOutAmount} WAVES → ETH`)
      } else {
        const chain = whirlpool.cards.find(c => c.id === cashOutCardId)
        if (!chain || !whirlpool.address) { toast.error('Card not found'); setCashingOut(false); return }
        const requested = parseEther(cashOutAmount)

        // If user has staked shares, unstake ALL first to get real tokens
        const stakedShares = parseFloat(chain.myShares || '0')
        if (stakedShares > 0) {
          toast.info(`Unstaking ${stakedShares.toFixed(2)} shares...`)
          await whirlpool.unstake(cashOutCardId!, chain.myShares)
        }
        
        // Swap the requested amount, or the whole wallet balance if that is less. Balance and reserves come
        // from the chain: unstaking changed both, and `whirlpool.cards` here is still the list from before it.
        const walletBal = await readTokenBalance(chain.address, whirlpool.address)
        const swapWei = requested < walletBal ? requested : walletBal
        if (swapWei <= 0n) { toast.error('No tokens available to swap'); setCashingOut(false); return }

        const swapAmount = parseFloat(formatEther(swapWei))
        const [cardPool, wethPool] = await Promise.all([readCardPool(chain.id), readWethPool()])
        const quote = quoteCardToEth(swapAmount, cardPool.waves, cardPool.other, wethPool.waves, wethPool.other)
        await whirlpool.swap(`card-${chain.id}`, 'weth', formatEther(swapWei), 'wallet', minReceived(quote.wethOut, slippageBps))
        toast.success(`Swapped ${swapAmount.toFixed(2)} $${chain.symbol || '?'} → ETH`)
      }
      setCashOutOpen(false)
      setCashOutAmount('')
      await whirlpool.loadCards()
    } catch (err: any) {
      console.error('[CashOut] error', err)
      toast.error(err?.shortMessage || err?.message || 'Cash out failed')
      whirlpool.loadCards().catch(() => {})
    }
    setCashingOut(false)
  }

  return (
    <div className="page-shell" style={{ width: '100%', margin: '60px 0 32px', padding: '0 24px', position: 'relative', minHeight: '100vh' }}>

      {/* ── Header ── */}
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
            Whirlpool Swap
          </h2>
          <p style={{
            fontFamily: "'DM Mono', monospace",
            fontSize: 12,
            fontWeight: 600,
            color: '#4a4d5a',
            margin: '2px 0 0',
          }}>
            Trade positions · Steal ownership · Build dominance
            {whirlpool.wethPoolSeeded && <span style={{ marginLeft: 12, color: '#10b981', fontSize: 10 }}>● WETH POOL SECURELY SEEDED</span>}
          </p>
        </div>
      </div>

      {/* ── Thin gold separator ── */}
      <div style={{ height: 1, background: 'linear-gradient(90deg, #c8a55a, transparent 80%)', marginBottom: 24 }} />

      {/* ── Stats: floating chips ── */}
      <div style={{ display: 'flex', gap: 32, marginBottom: 28, flexWrap: 'wrap' }}>
        {[
          { label: 'Your Positions', value: myCards.length.toString(), accent: false },
          { label: 'Total Value', value: `${totalValue.toFixed(4)} WAVES`, accent: true },
          { label: 'Wallet', value: whirlpool.isConnected ? shortAddr(whirlpool.address || '') : 'Not Connected', accent: false },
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
      </div>

      {/* ── Main Layout: 3 columns, carousel on phones ── */}
      <SnapCarousel
        labels={['Inventory', 'Stage', 'Market']}
        desktopStyle={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr)',
          gap: 16,
          alignItems: 'stretch',
          width: '100%',
          maxWidth: '100%',
        }}
      >

        {/* ─── LEFT: My Inventory ─── */}
        <div style={{
          background: 'linear-gradient(180deg, #2a2d3a, #1a1d2e, #22252f)',
          border: '1px solid rgba(200,165,90,0.2)',
          borderRadius: 4,
          padding: 20,
          maxHeight: 'min(760px, calc(100dvh - 140px))',
          display: 'flex',
          flexDirection: 'column',
        }}>
          <h3 style={{
            fontFamily: "'Cinzel', serif",
            fontSize: 14,
            color: '#c8a55a',
            margin: '0 0 16px',
            textTransform: 'uppercase',
            letterSpacing: 1,
          }}>
            My Inventory
          </h3>

          <div style={{ marginBottom: 16 }}>
            <CardFilterBar
              search={inventorySearch}
              onSearch={setInventorySearch}
              searchPlaceholder="Search inventory…"
              searchLabel="Search inventory"
            />
          </div>

          {/* WAVES Token Selector */}
          <div
            onClick={() => setIncludeWaves(!includeWaves)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '10px 12px',
              marginBottom: 12,
              background: includeWaves ? 'rgba(200,165,90,0.08)' : 'rgba(26,29,46,0.5)',
              border: includeWaves ? '2px solid #c8a55a' : '1px solid rgba(58,61,74,0.4)',
              borderRadius: 4,
              cursor: 'pointer',
              transition: 'all 0.2s',
            }}
          >
            <div style={{
              width: 28,
              height: 28,
              borderRadius: '50%',
              background: 'linear-gradient(135deg, #c8a55a, #e8c56a)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontFamily: "'Cinzel', serif",
              fontSize: 11,
              fontWeight: 900,
              color: '#1a1d2e',
              flexShrink: 0,
            }}>
              W
            </div>
            <div style={{ flex: 1 }}>
              <div style={{
                fontFamily: "'Cinzel', serif",
                fontSize: 11,
                fontWeight: 700,
                color: '#f0e6d0',
              }}>
                $WAVES
              </div>
              <div style={{
                fontFamily: "'DM Mono', monospace",
                fontSize: 9,
                color: '#c8a55a',
              }}>
                Balance: {parseFloat(whirlpool.wavesBalance).toFixed(4)}
              </div>
            </div>
            {includeWaves && (
              <input
                type="number"
                placeholder="0.00"
                value={wavesAmount}
                onClick={e => e.stopPropagation()}
                onChange={e => setWavesAmount(e.target.value)}
                style={{
                  width: 80,
                  background: 'transparent',
                  border: 'none',
                  borderBottom: '1px solid #c8a55a',
                  color: '#c8a55a',
                  fontFamily: "'DM Mono', monospace",
                  fontSize: 12,
                  fontWeight: 700,
                  textAlign: 'right',
                  outline: 'none',
                  padding: '2px 0',
                }}
              />
            )}
            <div style={{
              width: 18,
              height: 18,
              borderRadius: 3,
              border: includeWaves ? '2px solid #c8a55a' : '1px solid #4a4d5a',
              background: includeWaves ? '#c8a55a' : 'transparent',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              fontSize: 11,
              color: '#1a1d2e',
              fontWeight: 900,
            }}>
              {includeWaves ? '✓' : ''}
            </div>
          </div>

          {/* Card Grid — simple 2-col, min 300px */}
          <div style={{ 
            flex: 1, 
            overflowY: 'auto', 
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, clamp(160px, 18vw, 220px)), 1fr))',
            gap: 12,
            paddingRight: 8,
          }}>
            {filteredInventory.length === 0 ? (
              <p style={{
                fontFamily: "'DM Mono', monospace",
                color: '#4a4d5a',
                fontSize: 11,
                textAlign: 'center',
                padding: '40px 0',
                gridColumn: '1 / -1',
              }}>
                {whirlpool.isConnected ? 'No cards in inventory' : 'Connect wallet'}
              </p>
            ) : (
              filteredInventory.map((card) => {
                const selected = selectedIds.has(card.id)
                return (
                  <div
                    key={card.name}
                    onClick={() => toggleSelect(card.id)}
                    style={{
                      cursor: 'pointer',
                      border: selected ? '2px solid #c8a55a' : '2px solid transparent',
                      borderRadius: 4,
                      boxShadow: selected ? '0 0 15px rgba(200,165,90,0.4)' : 'none',
                      transition: 'all 0.2s',
                      width: '100%',
                    }}
                  >
                    <CardFromData name={card.name} width={0} fallbackData={buildFallbackCard(card.name)} />
                  </div>
                )
              })
            )}
          </div>
        </div>

        {/* ─── CENTER: Swap Stage ─── */}
        <div style={{
          background: 'linear-gradient(180deg, #2a2d3a, #1a1d2e, #22252f)',
          border: '1px solid rgba(200,165,90,0.2)',
          borderRadius: 4,
          padding: 20,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 16,
        }}>
          <h3 style={{
            fontFamily: "'Cinzel', serif",
            fontSize: 14,
            color: buyWavesMode ? '#6366f1' : '#c8a55a',
            margin: 0,
            textTransform: 'uppercase',
            letterSpacing: 1,
            textAlign: 'center',
          }}>
            {buyWavesMode ? 'Buy WAVES' : 'Swap Stage'}
          </h3>

          {buyWavesMode ? (
            /* ── Buy WAVES mode: WETH → WAVES via AMM ── */
            <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center' }}>
              {/* Pool visualization */}
              <div style={{
                width: '100%', padding: 16, borderRadius: 4,
                background: 'rgba(99,102,241,0.06)', border: '1px solid rgba(99,102,241,0.2)',
                textAlign: 'center',
              }}>
                <div style={{ fontSize: 28, marginBottom: 8 }}>Ξ → 🌊</div>
                <div style={{ fontFamily: "'Cinzel', serif", fontSize: 13, color: '#818cf8', fontWeight: 700 }}>
                  WETH ↔ WAVES Pool
                </div>
                <div style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: '#4a4d5a', marginTop: 4 }}>
                  ETH is auto-wrapped to WETH before swap
                </div>
              </div>

              {/* ETH balance */}
              <div style={{
                width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                padding: '8px 12px', borderRadius: 3,
                background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(58,61,74,0.3)',
              }}>
                <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: '#6b7280' }}>ETH Balance</span>
                <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 12, fontWeight: 700, color: '#d0d0d0' }}>
                  {parseFloat(whirlpool.ethBalance).toFixed(4)} ETH
                </span>
              </div>

              {/* Amount input */}
              <div style={{ width: '100%' }}>
                <label style={{ fontFamily: "'DM Mono', monospace", fontSize: 9, color: '#4a4d5a', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                  Amount (ETH)
                </label>
                <input
                  type="number" placeholder="0.00" value={buyWavesAmount}
                  onChange={e => setBuyWavesAmount(e.target.value)}
                  style={{
                    width: '100%', marginTop: 4, padding: '10px 12px', boxSizing: 'border-box',
                    background: 'rgba(26,29,46,0.5)', border: '1px solid rgba(99,102,241,0.3)', borderRadius: 3,
                    color: '#d0d0d0', fontSize: 14, fontFamily: "'DM Mono', monospace", fontWeight: 700,
                    outline: 'none', textAlign: 'center',
                  }}
                />
              </div>

              {/* Execute */}
              <button
                onClick={handleBuyWavesExecute}
                disabled={!buyWavesAmount || parseFloat(buyWavesAmount) <= 0 || !whirlpool.isConnected}
                style={{
                  width: '100%', padding: '12px 0', borderRadius: 3,
                  background: buyWavesAmount && parseFloat(buyWavesAmount) > 0
                    ? 'linear-gradient(135deg, #4338ca, #6366f1)'
                    : '#2a2d3a',
                  border: 'none', cursor: buyWavesAmount ? 'pointer' : 'not-allowed',
                  fontFamily: "'Cinzel', serif", fontSize: 13, fontWeight: 900, letterSpacing: 2,
                  color: buyWavesAmount ? '#fff' : '#4a4d5a',
                }}
              >
                BUY WAVES
              </button>

              {/* Cancel */}
              <button
                onClick={cancelBuyWaves}
                style={{
                  width: '100%', padding: '8px 0',
                  background: 'transparent', border: '1px solid rgba(58,61,74,0.4)', borderRadius: 3,
                  fontFamily: "'DM Mono', monospace", fontSize: 10, color: '#4a4d5a', cursor: 'pointer',
                }}
              >
                ← Back to Swap
              </button>
            </div>
          ) : (
          /* ── Normal swap mode ── */
          <>
          {/* Selected source cards as pills */}
          <div style={{
            width: '100%',
            minHeight: 80,
            background: 'rgba(26,29,46,0.5)',
            border: '1px solid rgba(58,61,74,0.4)',
            borderRadius: 3,
            padding: 12,
            display: 'flex',
            flexWrap: 'wrap',
            gap: 6,
            alignContent: 'flex-start',
          }}>
            {selectedCards.length === 0 && !hasWavesInput ? (
              <span style={{
                fontFamily: "'DM Mono', monospace",
                fontSize: 11,
                color: '#4a4d5a',
                width: '100%',
                textAlign: 'center',
                padding: '24px 0',
              }}>
                ← Select from inventory
              </span>
            ) : (
              <>
              {hasWavesInput && (
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  background: 'rgba(200,165,90,0.15)',
                  border: '1px solid rgba(200,165,90,0.4)',
                  borderRadius: 12,
                  padding: '4px 10px',
                }}>
                  <span style={{
                    fontFamily: "'DM Mono', monospace",
                    fontSize: 10,
                    color: '#c8a55a',
                    fontWeight: 700,
                  }}>
                    {parsedWaves.toFixed(4)} WAVES
                  </span>
                  <button
                    onClick={() => { setIncludeWaves(false); setWavesAmount('') }}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#8a6d2b',
                      fontSize: 12,
                      cursor: 'pointer',
                      padding: 0,
                      display: 'flex',
                      alignItems: 'center',
                    }}
                  >✕</button>
                </div>
              )}
              {selectedCards.map(card => (
                <div key={card.name} style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  background: 'rgba(200,165,90,0.1)',
                  border: '1px solid rgba(200,165,90,0.3)',
                  borderRadius: 12,
                  padding: '4px 8px 4px 10px',
                }}>
                  <span style={{
                    fontFamily: "'DM Mono', monospace",
                    fontSize: 10,
                    color: '#c8a55a',
                    fontWeight: 600,
                  }}>
                    {card.name}
                  </span>
                  <button
                    onClick={() => removeSelected(card.id)}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#8a6d2b',
                      fontSize: 12,
                      cursor: 'pointer',
                      padding: 0,
                      display: 'flex',
                      alignItems: 'center',
                    }}
                  >✕</button>
                </div>
              ))}
              </>
            )}
          </div>

          {/* Gold divider */}
          <div style={{
            width: 80,
            height: 2,
            background: 'linear-gradient(90deg, transparent, #c8a55a, transparent)',
            position: 'relative',
          }}>
            <div style={{
              position: 'absolute',
              top: '50%',
              left: '50%',
              transform: 'translate(-50%, -50%)',
              fontFamily: "'DM Mono', monospace",
              fontSize: 16,
              color: '#c8a55a',
            }}>→</div>
          </div>

          {/* Target card */}
          <div style={{
            width: 'min(240px, calc(72dvh * 5 / 7))',
            aspectRatio: '5 / 7',
            overflow: 'hidden',
            border: targetPool ? '2px solid rgba(200,165,90,0.5)' : '1px dashed rgba(58,61,74,0.5)',
            borderRadius: 4,
            background: 'rgba(26,29,46,0.5)',
            position: 'relative',
          }}>
            {targetPool ? (
              <>
                <CardFromData name={targetPool.name} width={0} fallbackData={buildFallbackCard(targetPool.name)} />
                <div style={{
                  position: 'absolute',
                  bottom: 0,
                  left: 0,
                  right: 0,
                  padding: '20px 8px 8px',
                  background: 'linear-gradient(transparent, rgba(0,0,0,0.85))',
                }}>
                  <div style={{
                    fontFamily: "'Cinzel', serif",
                    fontSize: 11,
                    fontWeight: 800,
                    color: '#f0e6d0',
                    textShadow: '0 1px 3px rgba(0,0,0,0.8)',
                  }}>
                    {targetPool.name}
                  </div>
                  <div style={{
                    fontFamily: "'DM Mono', monospace",
                    fontSize: 8,
                    color: '#d1c4a0',
                    marginTop: 2,
                  }}>
                    {targetPool.rarity} · {targetPool.priceWaves.toFixed(4)} WAVES
                  </div>
                </div>
                <button
                  onClick={() => setTargetId(null)}
                  style={{
                    position: 'absolute',
                    top: 6,
                    right: 6,
                    width: 20,
                    height: 20,
                    background: 'rgba(0,0,0,0.7)',
                    border: 'none',
                    borderRadius: '50%',
                    color: '#fff',
                    fontSize: 12,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >✕</button>
              </>
            ) : (
              <div style={{
                width: '100%',
                height: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}>
                <span style={{
                  fontFamily: "'DM Mono', monospace",
                  fontSize: 11,
                  color: '#4a4d5a',
                }}>
                  Browse market →
                </span>
              </div>
            )}
          </div>

          {/* Swap estimate */}
          {swapEstimate && (
            <div style={{
              width: '100%',
              background: 'rgba(26,29,46,0.5)',
              border: '1px solid rgba(58,61,74,0.4)',
              borderRadius: 3,
              padding: 12,
            }}>
              {swapEstimate.sourceCount > 1 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                  <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: '#6b7280' }}>
                    Positions merged
                  </span>
                  <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: '#c8a55a', fontWeight: 600 }}>
                    {swapEstimate.sourceCount}
                  </span>
                </div>
              )}
              {swapEstimate.wavesAdded > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                  <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: '#6b7280' }}>
                    WAVES added
                  </span>
                  <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: '#c8a55a', fontWeight: 600 }}>
                    +{swapEstimate.wavesAdded.toFixed(4)}
                  </span>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: '#6b7280' }}>
                  Total WAVES
                </span>
                <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: '#c8a55a', fontWeight: 600 }}>
                  {swapEstimate.wavesOut.toFixed(4)}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: '#6b7280' }}>
                  Tokens acquired
                </span>
                <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: '#10b981', fontWeight: 600 }}>
                  {swapEstimate.tokensOut.toFixed(4)}
                </span>
              </div>
              {/* New: Protected min receive thanks to slippage control */}
              {swapEstimate.minOut > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                  <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: '#6b7280' }}>
                    Guaranteed min (after { (slippageBps/100).toFixed(2) }%)
                  </span>
                  <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: '#4ade80', fontWeight: 600 }}>
                    {swapEstimate.minOut.toFixed(4)}
                  </span>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: '#6b7280' }}>
                  Price impact
                </span>
                <span style={{ 
                  fontFamily: "'DM Mono', monospace", fontSize: 10, fontWeight: 600,
                  color: swapEstimate.priceImpact > 5 ? '#ef4444' : swapEstimate.priceImpact > 2 ? '#f59e0b' : '#4ade80',
                }}>
                  {swapEstimate.priceImpact.toFixed(2)}%{swapEstimate.priceImpact > 5 ? ' ⚠️' : ''}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: '#6b7280' }}>
                  Takes ownership?
                </span>
                <span style={{ 
                  fontFamily: "'DM Mono', monospace", 
                  fontSize: 10, 
                  color: swapEstimate.wouldSteal ? '#f59e0b' : '#6b7280',
                  fontWeight: swapEstimate.wouldSteal ? 700 : 400,
                }}>
                  {swapEstimate.wouldSteal ? '⚡ YES' : 'No'}
                </span>
              </div>
            </div>
          )}

          <p style={{
            fontFamily: "'DM Mono', monospace",
            fontSize: 9,
            color: '#6b7280',
            textAlign: 'center',
            margin: 0,
          }}>
            Est. Gas: <span style={{ color: '#c8a55a' }}>~181k gas (~0.002 ETH)</span>
          </p>

          {/* Impressive Slippage Tolerance Control (new post-audit UX) */}
          <div style={{ marginBottom: 12, fontFamily: "'DM Mono', monospace", fontSize: 10, color: '#c8a55a' }}>
            SLIPPAGE TOLERANCE
            <div style={{ display: 'flex', gap: 4, marginTop: 4, flexWrap: 'wrap' }}>
              {slippageOptions.map(bps => {
                const selected = slippageBps === bps
                const label = (bps / 100).toFixed(bps < 100 ? 2 : 1) + '%'
                return (
                  <button key={bps} onClick={() => setSlippageBps(bps)} style={{
                    padding: '2px 8px', fontSize: 9, borderRadius: 2,
                    background: selected ? '#c8a55a' : 'transparent',
                    color: selected ? '#1a1d2e' : '#c8a55a',
                    border: '1px solid #c8a55a', cursor: 'pointer',
                    fontFamily: "'DM Mono', monospace"
                  }}>
                    {label}
                  </button>
                )
              })}
              <span style={{ alignSelf: 'center', marginLeft: 6, fontSize: 9, color: '#8a6d2b' }}>
                (min receive protected)
              </span>
            </div>
          </div>

          {/* Swap button */}
          <button
            disabled={!canSwap}
            onClick={handleSwap}
            style={{
              width: '100%',
              padding: '14px 0',
              fontFamily: "'Cinzel', serif",
              fontSize: 13,
              fontWeight: 700,
              color: canSwap ? '#1a1d2e' : '#4a4d5a',
              background: canSwap 
                ? (swapEstimate?.wouldSteal 
                  ? 'linear-gradient(135deg, #f59e0b, #d97706)' 
                  : 'linear-gradient(135deg, #c8a55a, #e8c56a)')
                : '#2a2d3a',
              border: canSwap ? 'none' : '1px solid rgba(58,61,74,0.4)',
              borderRadius: 2,
              cursor: canSwap ? 'pointer' : 'not-allowed',
              textTransform: 'uppercase',
              letterSpacing: 1,
              boxShadow: canSwap ? '0 4px 16px rgba(200,165,90,0.3)' : 'none',
              transition: 'all 0.2s',
            }}
            onMouseEnter={e => {
              if (canSwap) {
                e.currentTarget.style.transform = 'translateY(-1px)'
                e.currentTarget.style.boxShadow = '0 6px 20px rgba(200,165,90,0.4)'
              }
            }}
            onMouseLeave={e => {
              if (canSwap) {
                e.currentTarget.style.transform = 'translateY(0)'
                e.currentTarget.style.boxShadow = '0 4px 16px rgba(200,165,90,0.3)'
              }
            }}
          >
            {canSwap
              ? (swapEstimate?.wouldSteal ? '⚡ SWAP TO STEAL' : 'INITIATE SWAP')
              : 'SELECT CARDS'}
          </button>

          {/* Buy WAVES button */}
          <button
            onClick={handleBuyWaves}
            style={{
              width: '100%',
              padding: '10px 0',
              fontFamily: "'DM Mono', monospace",
              fontSize: 11,
              fontWeight: 600,
              color: '#c8a55a',
              background: 'transparent',
              border: '1px solid rgba(200,165,90,0.3)',
              borderRadius: 2,
              cursor: 'pointer',
              textTransform: 'uppercase',
              letterSpacing: 1,
              transition: 'all 0.2s',
            }}
            onMouseEnter={e => {
              e.currentTarget.style.borderColor = 'rgba(200,165,90,0.6)'
              e.currentTarget.style.background = 'rgba(200,165,90,0.05)'
            }}
            onMouseLeave={e => {
              e.currentTarget.style.borderColor = 'rgba(200,165,90,0.3)'
              e.currentTarget.style.background = 'transparent'
            }}
          >
            Buy $WAVES
          </button>
          </>
          )}
        </div>

        {/* ─── RIGHT: Market Search ─── */}
        <div style={{
          background: 'linear-gradient(180deg, #2a2d3a, #1a1d2e, #22252f)',
          border: '1px solid rgba(200,165,90,0.2)',
          borderRadius: 4,
          padding: 16,
          maxHeight: 'min(760px, calc(100dvh - 140px))',
          display: 'flex',
          flexDirection: 'column',
          minWidth: 0,
          width: '100%',
          overflow: 'hidden',
          boxSizing: 'border-box',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <h3 style={{
              fontFamily: "'Cinzel', serif",
              fontSize: 14,
              color: '#c8a55a',
              margin: 0,
              textTransform: 'uppercase',
              letterSpacing: 1,
            }}>
              Market Browse
            </h3>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 10, color: '#4a4d5a' }}>
                ({allPools.length})
              </span>
              {/* Cash Out to ETH button */}
              <div style={{ position: 'relative' }}>
                <button
                  onClick={() => setCashOutOpen(!cashOutOpen)}
                  style={{
                    background: cashOutOpen ? 'rgba(99,102,241,0.2)' : 'rgba(99,102,241,0.08)',
                    border: `1px solid ${cashOutOpen ? '#6366f1' : '#4a4d5a'}`,
                    borderRadius: 4,
                    padding: '3px 8px',
                    cursor: 'pointer',
                    display: 'flex', alignItems: 'center', gap: 4,
                    fontSize: 10, fontFamily: "'DM Mono', monospace", fontWeight: 700,
                    color: '#6366f1',
                    transition: 'all 0.15s',
                  }}
                >
                  <span style={{ fontSize: 12 }}>Ξ</span> Cash Out
                </button>
                {cashOutOpen && (
                  <div style={{
                    position: 'absolute', top: '100%', right: 0, marginTop: 4,
                    background: 'linear-gradient(135deg, #1a1d2e, #22252f)',
                    border: '1px solid #6366f1',
                    borderRadius: 6, padding: 12, width: 240, zIndex: 100,
                    boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
                  }}>
                    <div style={{ fontFamily: "'Cinzel', serif", fontSize: 11, color: '#6366f1', marginBottom: 8, fontWeight: 700 }}>
                      CASH OUT → ETH
                    </div>
                    {/* Mode toggle */}
                    <div style={{ display: 'flex', gap: 4, marginBottom: 8 }}>
                      {(['waves', 'card'] as const).map(m => (
                        <button key={m} onClick={() => setCashOutMode(m)} style={{
                          flex: 1, padding: '4px 0', fontSize: 9, fontFamily: "'DM Mono', monospace", fontWeight: 700,
                          background: cashOutMode === m ? 'rgba(99,102,241,0.2)' : 'transparent',
                          border: `1px solid ${cashOutMode === m ? '#6366f1' : '#3a3d4a'}`,
                          borderRadius: 3, color: cashOutMode === m ? '#6366f1' : '#4a4d5a', cursor: 'pointer',
                        }}>
                          {m === 'waves' ? '$WAVES' : 'Card Token'}
                        </button>
                      ))}
                    </div>
                    {/* Card selector (card mode only) */}
                    {cashOutMode === 'card' && (
                      <select
                        value={cashOutCardId ?? ''}
                        onChange={e => setCashOutCardId(e.target.value ? Number(e.target.value) : null)}
                        style={{
                          width: '100%', marginBottom: 8, padding: '4px 6px',
                          background: '#1a1d2e', border: '1px solid #3a3d4a', borderRadius: 3,
                          color: '#d0d0d0', fontSize: 10, fontFamily: "'DM Mono', monospace", outline: 'none',
                        }}
                      >
                        <option value="">Select card...</option>
                        {myCards.map(c => {
                          const ch = whirlpool.cards.find(x => x.id === c.id)
                          const total = parseFloat(ch?.myStake || '0') + parseFloat(ch?.myBalance || '0')
                          return <option key={c.id} value={c.id}>{c.name} ({total.toFixed(0)} tokens ≈ {(total * c.priceWaves).toFixed(2)} WAVES)</option>
                        })}
                      </select>
                    )}
                    {/* Amount */}
                    <input
                      type="number" placeholder="0.00" value={cashOutAmount}
                      onChange={e => setCashOutAmount(e.target.value)}
                      style={{
                        width: '100%', marginBottom: 4, padding: '6px 8px', boxSizing: 'border-box',
                        background: 'transparent', border: '1px solid #3a3d4a', borderRadius: 3,
                        color: '#d0d0d0', fontSize: 12, fontFamily: "'DM Mono', monospace", outline: 'none',
                      }}
                    />
                    {cashOutMode === 'waves' ? (() => {
                      const inputAmt = parseFloat(cashOutAmount) || 0
                      const wpWaves = parseFloat(whirlpool.wethPoolWaves || '0')
                      const wpWeth = parseFloat(whirlpool.wethPoolWeth || '0')
                      const estimate = inputAmt > 0 ? quoteWavesToEth(inputAmt, wpWaves, wpWeth) : null
                      return (
                      <div style={{ fontSize: 9, color: '#4a4d5a', fontFamily: "'DM Mono', monospace", marginBottom: 8 }}>
                        <div>Balance: {parseFloat(whirlpool.wavesBalance).toFixed(4)} WAVES</div>
                        {estimate && (
                          <div style={{ marginTop: 4, padding: '4px 6px', background: 'rgba(99,102,241,0.08)', borderRadius: 3, border: '1px solid #2a2d3a' }}>
                            <div style={{ color: '#d0d0d0' }}>Est. output: <strong style={{ color: '#818cf8' }}>{estimate.wethOut.toFixed(6)} ETH</strong></div>
                            <div style={{ color: estimate.priceImpact > 5 ? '#ef4444' : estimate.priceImpact > 2 ? '#f59e0b' : '#4ade80' }}>
                              Price impact: {estimate.priceImpact.toFixed(2)}%{estimate.priceImpact > 5 && ' ⚠️ HIGH'}
                            </div>
                          </div>
                        )}
                      </div>)
                    })() : cashOutCardId !== null ? (() => {
                      const ch = whirlpool.cards.find(c => c.id === cashOutCardId)
                      const mc = myCards.find(c => c.id === cashOutCardId)
                      const wal = parseFloat(ch?.myBalance || '0')
                      const stk = parseFloat(ch?.myStake || '0')
                      const total = wal + stk
                      const wavesValue = total * (mc?.priceWaves || 0)
                      // Slippage estimate for current input amount
                      const inputAmt = parseFloat(cashOutAmount) || 0
                      const cardWavesR = parseFloat(ch?.wavesReserve || '0')
                      // Cashing out unstakes first, which takes the staked tokens out of the pool
                      const cardCardsR = parseFloat(ch?.cardReserve || '0') - stk
                      const wpWaves = parseFloat(whirlpool.wethPoolWaves || '0')
                      const wpWeth = parseFloat(whirlpool.wethPoolWeth || '0')
                      const estimate = inputAmt > 0 ? quoteCardToEth(inputAmt, cardWavesR, cardCardsR, wpWaves, wpWeth) : null
                      return (
                        <div style={{ fontSize: 9, color: '#4a4d5a', fontFamily: "'DM Mono', monospace", marginBottom: 8 }}>
                          <div>Wallet: {wal.toFixed(1)} · Staked: {stk.toFixed(1)} · <strong style={{ color: '#d0d0d0' }}>Total: {total.toFixed(1)}</strong></div>
                          <div>≈ {wavesValue.toFixed(4)} WAVES (mid-price){stk > 0 && <span style={{ color: '#6366f1' }}> (will auto-unstake)</span>}</div>
                          <button onClick={() => setCashOutAmount(total.toFixed(2))} style={{
                            marginTop: 2, padding: '1px 6px', fontSize: 8, background: 'rgba(99,102,241,0.15)',
                            border: '1px solid #6366f1', borderRadius: 2, color: '#6366f1', cursor: 'pointer',
                          }}>MAX</button>
                          {estimate && (
                            <div style={{ marginTop: 4, padding: '4px 6px', background: 'rgba(99,102,241,0.08)', borderRadius: 3, border: '1px solid #2a2d3a' }}>
                              <div style={{ color: '#d0d0d0' }}>Est. output: <strong style={{ color: '#818cf8' }}>{estimate.wethOut.toFixed(6)} ETH</strong></div>
                              <div>via {estimate.wavesOut.toFixed(2)} WAVES</div>
                              <div style={{ color: estimate.priceImpact > 5 ? '#ef4444' : estimate.priceImpact > 2 ? '#f59e0b' : '#4ade80' }}>
                                Price impact: {estimate.priceImpact.toFixed(2)}%{estimate.priceImpact > 5 && ' ⚠️ HIGH'}
                              </div>
                            </div>
                          )}
                        </div>
                      )
                    })() : null}
                    <button
                      onClick={handleCashOut}
                      disabled={cashingOut || !cashOutAmount}
                      style={{
                        width: '100%', padding: '6px 0',
                        background: cashingOut ? '#3a3d4a' : 'linear-gradient(135deg, #6366f1, #818cf8)',
                        border: 'none', borderRadius: 3, cursor: cashingOut ? 'wait' : 'pointer',
                        color: '#fff', fontSize: 11, fontFamily: "'Cinzel', serif", fontWeight: 700,
                      }}
                    >
                      {cashingOut ? 'Processing...' : `Swap → ETH`}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div style={{ marginBottom: 12 }}>
            <CardFilterBar
              search={marketSearch}
              onSearch={setMarketSearch}
              searchPlaceholder="Search market…"
              searchLabel="Search market"
              selects={[
                {
                  id: 'type',
                  ariaLabel: 'Filter by type',
                  value: marketCategory,
                  inactiveValue: 'all',
                  onChange: (value) => setMarketCategory(value as 'all' | CardCategory),
                  options: [
                    { value: 'all', label: 'All' },
                    { value: 'Combat', label: 'Combat' },
                    { value: 'Consumable', label: 'Consumable' },
                    { value: 'Counter', label: 'Counter' },
                  ],
                },
                {
                  id: 'sort',
                  ariaLabel: 'Sort market cards',
                  value: marketSort,
                  inactiveValue: 'name',
                  onChange: (value) => setMarketSort(value as 'name' | 'id' | 'price' | 'rarity'),
                  options: [
                    { value: 'name', label: 'A→Z' },
                    { value: 'id', label: 'ID' },
                    { value: 'price', label: 'Price' },
                    { value: 'rarity', label: 'Rarity' },
                  ],
                },
              ]}
            />
          </div>

          {/* Card grid — cards fill the market panel and stay centered */}
          <div className="swap-market-grid" style={{ 
            flex: 1, 
            overflowY: 'auto',
            overflowX: 'hidden',
            minWidth: 0,
            alignContent: 'start',
          }}>
            {filteredMarket.length === 0 ? (
              <p style={{
                fontFamily: "'DM Mono', monospace",
                color: '#4a4d5a',
                fontSize: 11,
                textAlign: 'center',
                padding: '40px 0',
                gridColumn: '1 / -1',
              }}>
                {whirlpool.cards.length === 0 && allCardData.length === 0
                  ? 'Loading cards...'
                  : marketCategory === 'Counter'
                    ? 'No counter cards yet'
                    : 'No cards match'}
              </p>
            ) : (
              visibleMarket.map((card) => {
                const isTarget = targetId === card.id
                const isHovered = hoveredMarketCard === card.name
                return (
                  <div
                    key={card.name}
                    onClick={() => setTargetId(isTarget ? null : card.id)}
                    onMouseEnter={async () => {
                      setHoveredMarketCard(card.name)
                      setHoverActivity([])
                      setLoadingActivity(true)
                      try {
                        const events = await whirlpool.getCardEvents(card.id, 6)
                        const entries: ActivityEntry[] = events.map(e => {
                          const addr = e.args?.user || e.args?.newOwner || '???'
                          const short = typeof addr === 'string' ? `${addr.slice(0,6)}…${addr.slice(-4)}` : '???'
                          const amt = e.args?.amount ? (Number(e.args.amount) / 1e18).toFixed(2) : '—'
                          return { type: e.type, actor: short, amount: amt, time: `blk ${e.block}` }
                        })
                        setHoverActivity(entries)
                      } catch { setHoverActivity([]) }
                      setLoadingActivity(false)
                    }}
                    onMouseLeave={() => { setHoveredMarketCard(null); setHoverActivity([]) }}
                    style={{
                      cursor: 'pointer',
                      position: 'relative',
                      width: '100%',
                      minWidth: 0,
                      border: isTarget ? '2px solid #c8a55a' : '2px solid transparent',
                      borderRadius: 4,
                      boxShadow: isTarget ? '0 0 15px rgba(200,165,90,0.4)' : 'none',
                      transition: 'all 0.2s',
                      boxSizing: 'border-box',
                    }}
                  >
                    <CardFromData name={card.name} width={0} fallbackData={buildFallbackCard(card.name)} />

                    {/* Activity hover overlay */}
                    {isHovered && (
                      <div style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        right: 0,
                        bottom: 0,
                        background: 'rgba(10,12,20,0.92)',
                        borderRadius: 4,
                        padding: '12px 10px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 4,
                        overflow: 'hidden',
                        zIndex: 2,
                      }}>
                        <div style={{
                          fontFamily: "'Cinzel', serif",
                          fontSize: 11,
                          fontWeight: 700,
                          color: '#c8a55a',
                          marginBottom: 4,
                          textTransform: 'uppercase',
                          letterSpacing: 1,
                        }}>
                          Recent Activity
                        </div>
                        {loadingActivity && hoverActivity.length === 0 && (
                          <div style={{
                            fontFamily: "'DM Mono', monospace",
                            fontSize: 9,
                            color: '#4a4d5a',
                            textAlign: 'center',
                            padding: '8px 0',
                          }}>Loading…</div>
                        )}
                        {!loadingActivity && hoverActivity.length === 0 && (
                          <div style={{
                            fontFamily: "'DM Mono', monospace",
                            fontSize: 9,
                            color: '#4a4d5a',
                            textAlign: 'center',
                            padding: '8px 0',
                          }}>No activity yet</div>
                        )}
                        {hoverActivity.map((entry, i) => {
                          const badge = ACTIVITY_BADGE[entry.type]
                          return (
                            <div key={i} style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 6,
                              padding: '4px 6px',
                              background: 'rgba(255,255,255,0.03)',
                              borderRadius: 3,
                              border: '1px solid rgba(58,61,74,0.3)',
                            }}>
                              <span style={{
                                fontFamily: "'DM Mono', monospace",
                                fontSize: 7,
                                fontWeight: 800,
                                padding: '1px 5px',
                                borderRadius: 2,
                                background: badge.bg,
                                color: badge.color,
                                letterSpacing: 0.5,
                                flexShrink: 0,
                              }}>
                                {badge.label}
                              </span>
                              <span style={{
                                fontFamily: "'DM Mono', monospace",
                                fontSize: 8,
                                color: '#d0d0d0',
                                flex: 1,
                                minWidth: 0,
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}>
                                {entry.actor}
                              </span>
                              {entry.amount !== '—' && (
                                <span style={{
                                  fontFamily: "'DM Mono', monospace",
                                  fontSize: 8,
                                  fontWeight: 700,
                                  color: entry.type === 'unstake' ? '#ef4444' : '#10b981',
                                  flexShrink: 0,
                                }}>
                                  {entry.type === 'unstake' ? '-' : '+'}{entry.amount}
                                </span>
                              )}
                              <span style={{
                                fontFamily: "'DM Mono', monospace",
                                fontSize: 7,
                                color: '#4a4d5a',
                                flexShrink: 0,
                              }}>
                                {entry.time}
                              </span>
                            </div>
                          )
                        })}
                        {isTarget && (
                          <div style={{
                            marginTop: 'auto',
                            textAlign: 'center',
                            fontFamily: "'DM Mono', monospace",
                            fontSize: 8,
                            fontWeight: 700,
                            color: '#c8a55a',
                            padding: '4px 0',
                          }}>
                            ✓ SELECTED AS TARGET
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )
              })
            )}
          </div>
          {marketVisible < filteredMarket.length && <div ref={marketMoreRef} style={{ height: 20 }} />}
        </div>
      </SnapCarousel>

    </div>
  )
}
