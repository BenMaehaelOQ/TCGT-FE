import { useEffect, useMemo, useState } from 'react'
import { useAccount, useConnect, useSwitchChain } from 'wagmi'
import { injected } from 'wagmi/connectors'
import { useSendTransaction, useWaitForTransactionReceipt } from 'wagmi'
import { mainnet } from 'wagmi/chains'
import {
  MUMU_COLLECTIONS,
  assertMintTx,
  buildApiMintTx,
  buildFallbackMintTx,
  explainMintError,
  fetchCollectionSupply,
  fetchEligibleLists,
  priceEth,
  readInvitePrice,
  simulateMint,
  type MumuCollectionId,
  type ScatterList,
} from '../lib/scatterMint'

const TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef'

export default function ScatterMintPanel({ collectionId }: { collectionId: MumuCollectionId }) {
  const collection = MUMU_COLLECTIONS[collectionId]
  const { address, isConnected, chainId } = useAccount()
  const { connect } = useConnect()
  const { switchChain, isPending: switching } = useSwitchChain()
  const { sendTransactionAsync, data: txHash, isPending: sending, reset } = useSendTransaction()
  const { data: receipt, isLoading: confirming, isSuccess } = useWaitForTransactionReceipt({ hash: txHash, chainId: mainnet.id })

  const [supply, setSupply] = useState<{ minted: number; max: number } | null>(null)
  const [lists, setLists] = useState<ScatterList[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [quantity, setQuantity] = useState(1)
  const [apiDown, setApiDown] = useState(false)
  const [fallbackPrice, setFallbackPrice] = useState<bigint | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [mintedIds, setMintedIds] = useState<number[]>([])

  const selected = lists.find(list => list.id === selectedId) || null
  const unitPrice = selected ? priceEth(selected) : fallbackPrice !== null ? Number(fallbackPrice) / 1e18 : null
  const maxQty = Math.max(1, Math.min(10, selected?.wallet_limit && selected.wallet_limit < 1000 ? selected.wallet_limit : 10, supply ? Math.max(1, supply.max - supply.minted) : 10))
  const soldOut = supply !== null && supply.minted >= supply.max
  const onMainnet = chainId === mainnet.id

  useEffect(() => {
    let cancelled = false
    fetchCollectionSupply(collection).then(next => { if (!cancelled) setSupply(next) }).catch(() => {})
    return () => { cancelled = true }
  }, [collection])

  useEffect(() => {
    let cancelled = false
    setError(null)
    fetchEligibleLists(collection, address)
      .then(next => {
        if (cancelled) return
        setApiDown(false)
        setLists(next)
        setSelectedId(current => current && next.some(list => list.id === current) ? current : next[0]?.id || null)
      })
      .catch(async () => {
        if (cancelled) return
        setApiDown(true)
        setLists([])
        setSelectedId(null)
        try {
          const price = await readInvitePrice(collection, collection.fallbackKey)
          if (!cancelled) setFallbackPrice(price)
        } catch (err) {
          if (!cancelled) setError(explainMintError(err))
        }
      })
    return () => { cancelled = true }
  }, [collection, address])

  useEffect(() => {
    if (quantity > maxQty) setQuantity(maxQty)
  }, [quantity, maxQty])

  useEffect(() => {
    if (!isSuccess || !receipt) return
    const ids: number[] = []
    for (const log of receipt.logs) {
      if (log.address.toLowerCase() === collection.address.toLowerCase() && log.topics[0] === TRANSFER_TOPIC && log.topics[3]) {
        ids.push(parseInt(log.topics[3], 16))
      }
    }
    setMintedIds(ids)
    fetchCollectionSupply(collection).then(setSupply).catch(() => {})
  }, [isSuccess, receipt, collection])

  const totalLabel = useMemo(() => {
    if (unitPrice === null) return '—'
    return `${(unitPrice * quantity).toFixed(4)} ETH`
  }, [unitPrice, quantity])

  const mint = async () => {
    if (!address || !onMainnet || soldOut) return
    setBusy(true)
    setError(null)
    try {
      let tx
      let expected: bigint
      if (!apiDown && selected) {
        tx = await buildApiMintTx(collection, address, selected.id, quantity)
        expected = tx.value
        const shown = BigInt(Math.round(priceEth(selected) * 1e18)) * BigInt(quantity)
        // API value is authoritative, but it must match the live list price shown in the panel.
        if (shown !== tx.value && !(priceEth(selected) === 0 && tx.value === 0n)) {
          throw new Error('Mint price changed. Refresh and try again.')
        }
      } else {
        tx = await buildFallbackMintTx(collection, quantity)
        expected = tx.value
      }
      assertMintTx(collection, tx, expected)
      await simulateMint(tx, address)
      if (chainId !== mainnet.id) throw new Error('Switch to Ethereum before minting.')
      await sendTransactionAsync({
        to: tx.to,
        data: tx.data,
        value: tx.value,
        chainId: mainnet.id,
      })
    } catch (err) {
      setError(explainMintError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="scatter-mint" style={{
      background: 'linear-gradient(180deg, #2a2d3a, #1a1d2e)',
      border: '2px solid #3a3d4a',
      borderRadius: 6,
      padding: 16,
      color: '#d0d0d0',
      width: '100%',
      boxSizing: 'border-box',
    }}>
      <h3 style={{ margin: '0 0 8px', fontFamily: "'Cinzel', serif", color: '#c8a55a', fontSize: 16, textAlign: 'center' }}>
        Mint {collection.name}
      </h3>
      <p style={{ margin: '0 0 12px', textAlign: 'center', fontFamily: "'DM Mono', monospace", fontSize: 11, color: '#9a9daa' }}>
        {supply ? `${supply.minted} / ${supply.max} minted` : 'Reading supply…'}
      </p>

      {apiDown && (
        <p style={{ margin: '0 0 10px', fontSize: 11, color: '#e8c97a', fontFamily: "'DM Mono', monospace" }}>
          Scatter API unavailable. Public mint fallback is using the contract price.
        </p>
      )}

      {!apiDown && lists.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 12 }}>
          {lists.map(list => (
            <button
              key={list.id}
              type="button"
              onClick={() => setSelectedId(list.id)}
              style={{
                textAlign: 'left',
                padding: '8px 10px',
                borderRadius: 3,
                border: `1px solid ${selectedId === list.id ? '#c8a55a' : '#4a4d5a'}`,
                background: selectedId === list.id ? 'rgba(200,165,90,0.12)' : '#1a1d2e',
                color: '#e8e8e8',
                cursor: 'pointer',
                fontFamily: "'DM Mono', monospace",
                fontSize: 11,
              }}
            >
              {list.name} · {priceEth(list) === 0 ? 'Free' : `${priceEth(list)} ETH`}
              {list.wallet_limit < 1000 ? ` · limit ${list.wallet_limit}` : ''}
            </button>
          ))}
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 12, marginBottom: 10 }}>
        <button type="button" onClick={() => setQuantity(q => Math.max(1, q - 1))} style={qtyBtn}>−</button>
        <span style={{ minWidth: 24, textAlign: 'center', fontWeight: 700 }}>{quantity}</span>
        <button type="button" onClick={() => setQuantity(q => Math.min(maxQty, q + 1))} style={qtyBtn}>+</button>
      </div>
      <p style={{ textAlign: 'center', color: '#c8a55a', fontFamily: "'DM Mono', monospace", margin: '0 0 12px' }}>{totalLabel}</p>

      {!isConnected ? (
        <button type="button" onClick={() => connect({ connector: injected() })} style={primaryBtn}>Connect Wallet</button>
      ) : !onMainnet ? (
        <button
          type="button"
          onClick={() => switchChain({ chainId: mainnet.id })}
          disabled={switching}
          style={primaryBtn}
        >
          {switching ? 'Switching…' : 'Switch to Ethereum'}
        </button>
      ) : isSuccess ? (
        <div style={{ textAlign: 'center' }}>
          <p style={{ color: '#4ade80', fontWeight: 700 }}>Minted {mintedIds.length ? mintedIds.map(id => `#${id}`).join(', ') : ''}</p>
          {txHash && <a href={`https://etherscan.io/tx/${txHash}`} target="_blank" rel="noopener noreferrer" style={{ color: '#60a5fa', fontSize: 11 }}>View on Etherscan</a>}
          <button type="button" onClick={() => { reset(); setMintedIds([]) }} style={{ ...qtyBtn, width: 'auto', padding: '6px 12px', marginTop: 8 }}>Mint more</button>
        </div>
      ) : (
        <button type="button" onClick={mint} disabled={busy || sending || confirming || soldOut || (!apiDown && !selected)} style={primaryBtn}>
          {soldOut ? 'Sold out' : busy || sending ? 'Confirm in wallet…' : confirming ? 'Confirming…' : `Mint ${quantity}`}
        </button>
      )}

      {error && <p style={{ color: '#f87171', fontSize: 11, fontFamily: "'DM Mono', monospace", marginTop: 10 }}>{error}</p>}
      <a href={collection.scatterUrl} target="_blank" rel="noopener noreferrer" style={{ display: 'block', textAlign: 'center', marginTop: 12, color: '#c8a55a', fontSize: 12 }}>
        View on Scatter
      </a>
    </div>
  )
}

const qtyBtn: React.CSSProperties = {
  width: 32, height: 32, background: '#2a2d40', border: '1px solid #4a4d5a', color: '#d0d0d0', cursor: 'pointer', borderRadius: 2,
}
const primaryBtn: React.CSSProperties = {
  width: '100%', padding: '12px 0', border: 'none', borderRadius: 3, cursor: 'pointer',
  background: 'linear-gradient(135deg, #c8a55a, #e8c97a)', color: '#1a1d2e', fontWeight: 700,
}
