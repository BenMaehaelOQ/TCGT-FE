export const DEFAULT_MAINNET_RPC = 'https://ethereum.publicnode.com'

export function getMainnetRpcUrl() {
  const configured = import.meta.env.VITE_MAINNET_RPC_URL?.trim()
  return configured || DEFAULT_MAINNET_RPC
}
