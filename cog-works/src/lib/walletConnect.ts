import { connect, disconnect, getAccount, getConnectors } from '@wagmi/core'
import { config } from '../contracts/wagmi-config'

export type WalletId = 'metamask' | 'coinbase' | 'rabby'

export const WALLETS: Record<WalletId, {
  id: WalletId
  label: string
  rdns?: string
  installUrl: string
  deepLink?: (pageUrl: string) => string
}> = {
  metamask: {
    id: 'metamask',
    label: 'MetaMask',
    rdns: 'io.metamask',
    installUrl: 'https://metamask.io/download/',
    deepLink: (pageUrl) => `https://metamask.app.link/dapp/${pageUrl.replace(/^https?:\/\//, '')}`,
  },
  coinbase: {
    id: 'coinbase',
    label: 'Coinbase Wallet',
    installUrl: 'https://www.coinbase.com/wallet/downloads',
    deepLink: (pageUrl) => `https://go.cb-w.com/dapp?cb_url=${encodeURIComponent(pageUrl)}`,
  },
  rabby: {
    id: 'rabby',
    label: 'Rabby',
    rdns: 'io.rabby',
    installUrl: 'https://rabby.io/',
  },
}

type Eip6963ProviderDetail = {
  info: { uuid: string; name: string; icon: string; rdns: string }
  provider: unknown
}

const discovered = new Map<string, Eip6963ProviderDetail>()

function rememberProvider(event: Event) {
  const detail = (event as CustomEvent<Eip6963ProviderDetail>).detail
  if (detail?.info?.rdns) discovered.set(detail.info.rdns, detail)
}

if (typeof window !== 'undefined') {
  window.addEventListener('eip6963:announceProvider', rememberProvider)
  window.dispatchEvent(new Event('eip6963:requestProvider'))
}

export function refreshWalletDiscovery() {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new Event('eip6963:requestProvider'))
}

export function findDiscoveredWallet(rdns: string) {
  refreshWalletDiscovery()
  return discovered.get(rdns)
}

export function isMobileBrowser() {
  if (typeof navigator === 'undefined') return false
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
}

export function connectedWalletId(): WalletId | null {
  const account = getAccount(config)
  if (!account.isConnected || !account.connector) return null
  const id = account.connector.id
  const rdns = 'rdns' in account.connector ? String(account.connector.rdns || '') : ''
  if (id === 'coinbaseWalletSDK' || rdns === 'com.coinbase.wallet') return 'coinbase'
  if (id === 'io.rabby' || rdns === 'io.rabby') return 'rabby'
  if (id === 'io.metamask' || rdns === 'io.metamask') return 'metamask'
  return null
}

function connectorFor(wallet: WalletId) {
  const connectors = getConnectors(config)
  if (wallet === 'coinbase') {
    return connectors.find((connector) => connector.id === 'coinbaseWalletSDK')
  }
  const rdns = WALLETS[wallet].rdns
  return connectors.find((connector) => connector.id === rdns)
}

export function walletAvailable(wallet: WalletId) {
  if (wallet === 'coinbase') {
    refreshWalletDiscovery()
    if (discovered.has('com.coinbase.wallet')) return true
    const ethereum = (window as Window & { ethereum?: { isCoinbaseWallet?: boolean; providers?: { isCoinbaseWallet?: boolean }[] } }).ethereum
    if (ethereum?.isCoinbaseWallet) return true
    if (ethereum?.providers?.some((provider) => provider.isCoinbaseWallet)) return true
    return false
  }
  return Boolean(findDiscoveredWallet(WALLETS[wallet].rdns || ''))
}

function errorCode(error: unknown) {
  if (!error || typeof error !== 'object') return undefined
  const record = error as { code?: number; cause?: { code?: number } }
  return record.code ?? record.cause?.code
}

export function isQuietWalletError(error: unknown) {
  const code = errorCode(error)
  if (code === 4001 || code === -32002) return true
  const message = error instanceof Error ? error.message : String(error)
  return /user rejected|user denied|rejected the request|already pending|request already pending/i.test(message)
}

export async function connectWallet(wallet: WalletId) {
  const connector = connectorFor(wallet)
  if (!connector) throw new Error(`${WALLETS[wallet].label} is not available`)
  const account = getAccount(config)
  if (account.isConnected && account.connector?.id !== connector.id) {
    await disconnect(config)
  }
  await connect(config, { connector })
}

export async function disconnectWallet() {
  await disconnect(config)
}
