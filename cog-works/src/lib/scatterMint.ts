import {
  decodeFunctionData,
  encodeFunctionData,
  parseEther,
  zeroAddress,
  type Address,
  type Hex,
} from 'viem'
import { createPublicClient, http } from 'viem'
import { mainnet } from 'viem/chains'
import { getMainnetRpcUrl } from './mainnet'

const mainnetClient = createPublicClient({
  chain: mainnet,
  transport: http(getMainnetRpcUrl()),
})

export const SCATTER_API = 'https://api.scatter.art/v1'

export const SCATTER_ABI = [
  {
    type: 'function',
    name: 'mint',
    stateMutability: 'payable',
    inputs: [
      {
        name: 'auth',
        type: 'tuple',
        components: [
          { name: 'key', type: 'bytes32' },
          { name: 'proof', type: 'bytes32[]' },
        ],
      },
      { name: 'quantity', type: 'uint256' },
      { name: 'affiliate', type: 'address' },
      { name: 'signature', type: 'bytes' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'totalSupply',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'invites',
    stateMutability: 'view',
    inputs: [{ type: 'bytes32' }],
    outputs: [
      { name: 'price', type: 'uint128' },
      { name: 'start', type: 'uint32' },
      { name: 'end', type: 'uint32' },
      { name: 'limit', type: 'uint32' },
      { name: 'maxSupply', type: 'uint32' },
      { name: 'unitSize', type: 'uint32' },
      { name: 'tokenAddress', type: 'address' },
      { name: 'isBlacklist', type: 'bool' },
    ],
  },
] as const

export type MumuCollectionId = 'v1' | 'v2'

export interface MumuCollection {
  id: MumuCollectionId
  slug: string
  name: string
  address: Address
  scatterUrl: string
  fallbackKey: Hex
  maxSupplyFallback: number
}

export const MUMU_COLLECTIONS: Record<MumuCollectionId, MumuCollection> = {
  v1: {
    id: 'v1',
    slug: 'mumu-frens',
    name: 'Mumu Frens',
    address: '0xC388e31d7a85F59a18E4D3bCE52f531F5ebA1567',
    scatterUrl: 'https://www.scatter.art/c/mumu-frens',
    fallbackKey: '0x0000000000000000000000000000000000000000000000000000000000000001',
    maxSupplyFallback: 3000,
  },
  v2: {
    id: 'v2',
    slug: 'mumu-frens-v2',
    name: 'Mumu Frens v2',
    address: '0x0B202E6232F976D5a78A731cD621b82199F3D1be',
    scatterUrl: 'https://www.scatter.art/c/mumu-frens-v2',
    fallbackKey: '0x0000000000000000000000000000000000000000000000000000000000000000',
    maxSupplyFallback: 100,
  },
}

export interface ScatterList {
  id: string
  root: Hex
  name: string
  token_price: string
  wallet_limit: number
  end_time: string | null
  unit_size: number
}

export interface MintTx {
  to: Address
  value: bigint
  data: Hex
  source: 'api' | 'fallback'
}

const ENDED_PUBLIC_V1 = '0x0000000000000000000000000000000000000000000000000000000000000000'

export function isEndedList(list: ScatterList, collection: MumuCollection) {
  if (collection.id === 'v1' && list.root.toLowerCase() === ENDED_PUBLIC_V1) return true
  if (!list.end_time) return false
  const end = Date.parse(list.end_time)
  return Number.isFinite(end) && end > 0 && end < Date.now()
}

export function priceEth(list: ScatterList) {
  const n = Number(list.token_price)
  return Number.isFinite(n) ? n : 0
}

async function scatterFetch(path: string, init?: RequestInit) {
  const res = await fetch(`${SCATTER_API}${path}`, init)
  const text = await res.text()
  let body: unknown = null
  try { body = text ? JSON.parse(text) : null } catch { body = text }
  if (!res.ok) {
    const message = typeof body === 'string' ? body : (body as { message?: string } | null)?.message || `Scatter API ${res.status}`
    throw new Error(message)
  }
  return body
}

export async function fetchCollectionSupply(collection: MumuCollection) {
  try {
    const data = await scatterFetch(`/collection/${collection.slug}`) as { num_items?: number; max_items?: number }
    if (typeof data.num_items === 'number' && typeof data.max_items === 'number') {
      return { minted: data.num_items, max: data.max_items }
    }
  } catch {
    // Fall through to the contract.
  }
  const minted = await mainnetClient.readContract({
    address: collection.address,
    abi: SCATTER_ABI,
    functionName: 'totalSupply',
  })
  return { minted: Number(minted), max: collection.maxSupplyFallback }
}

export async function fetchEligibleLists(collection: MumuCollection, minter?: string) {
  const query = minter ? `?minterAddress=${minter}` : ''
  const lists = await scatterFetch(`/collection/${collection.slug}/eligible-invite-lists${query}`) as ScatterList[]
  return lists.filter(list => !isEndedList(list, collection) && list.unit_size !== 0)
}

export async function buildApiMintTx(
  collection: MumuCollection,
  minter: string,
  listId: string,
  quantity: number,
): Promise<MintTx> {
  const body = await scatterFetch('/mint', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      collectionAddress: collection.address,
      chainId: 1,
      minterAddress: minter,
      lists: [{ id: listId, quantity }],
    }),
  }) as { mintTransaction?: { to: Address; value: string; data: Hex } }
  const tx = body.mintTransaction
  if (!tx?.to || !tx.data) throw new Error('Scatter did not return a mint transaction')
  return { to: tx.to, value: BigInt(tx.value), data: tx.data, source: 'api' }
}

export async function readInvitePrice(collection: MumuCollection, key: Hex) {
  const invite = await mainnetClient.readContract({
    address: collection.address,
    abi: SCATTER_ABI,
    functionName: 'invites',
    args: [key],
  })
  return invite[0]
}

export async function buildFallbackMintTx(
  collection: MumuCollection,
  quantity: number,
): Promise<MintTx> {
  const price = await readInvitePrice(collection, collection.fallbackKey)
  const data = encodeFunctionData({
    abi: SCATTER_ABI,
    functionName: 'mint',
    args: [
      { key: collection.fallbackKey, proof: [] },
      BigInt(quantity),
      zeroAddress,
      '0x',
    ],
  })
  return {
    to: collection.address,
    value: price * BigInt(quantity),
    data,
    source: 'fallback',
  }
}

export function assertMintTx(collection: MumuCollection, tx: MintTx, expectedValue: bigint) {
  if (tx.to.toLowerCase() !== collection.address.toLowerCase()) {
    throw new Error('Mint transaction target does not match this collection')
  }
  if (tx.value !== expectedValue) {
    throw new Error(`Mint price changed. Expected ${expectedValue} wei, transaction asks for ${tx.value} wei`)
  }
  try {
    const decoded = decodeFunctionData({ abi: SCATTER_ABI, data: tx.data })
    if (decoded.functionName !== 'mint') throw new Error('Transaction is not a mint')
  } catch (err) {
    // Scatter appends a tag after the ABI payload. A matching selector is enough when decoding the tagged bytes fails.
    if (!tx.data.startsWith('0x4a21a2df')) throw err
  }
}

export async function simulateMint(tx: MintTx, from: Address) {
  await mainnetClient.call({
    account: from,
    to: tx.to,
    data: tx.data,
    value: tx.value,
  })
  return mainnetClient.estimateGas({
    account: from,
    to: tx.to,
    data: tx.data,
    value: tx.value,
  })
}

export function explainMintError(err: unknown) {
  const raw = err instanceof Error ? err.message : String(err)
  const text = raw.toLowerCase()
  if (text.includes('user rejected') || text.includes('user denied') || text.includes('rejected the request')) {
    return 'The wallet request was rejected.'
  }
  if (text.includes('insufficient funds') || text.includes('exceeds balance')) {
    return 'Insufficient funds for this mint.'
  }
  if (text.includes('sold out') || text.includes('max supply') || text.includes('minted out')) {
    return 'This collection is sold out.'
  }
  if (text.includes('not eligible') || text.includes('invalid proof') || text.includes('unauthorized') || text.includes('mint has ended')) {
    return 'This wallet is not eligible for that mint list.'
  }
  if (text.includes('limit')) return 'This wallet has reached the mint limit for that list.'
  return raw.length > 180 ? `${raw.slice(0, 180)}…` : raw
}

export function ethLabel(wei: bigint) {
  const eth = Number(wei) / 1e18
  return `${eth} ETH`
}

export { parseEther }
