/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_ANVIL_RPC_URL?: string
  readonly VITE_MAINNET_RPC_URL?: string
  readonly VITE_PINATA_JWT?: string
  // Optional contract address overrides (0x + 40 hex chars). Fall back to local Anvil defaults.
  readonly VITE_WHIRLPOOL_ADDRESS?: string
  readonly VITE_WAVES_ADDRESS?: string
  readonly VITE_BIDNFT_ADDRESS?: string
  readonly VITE_WETH_ADDRESS?: string
  readonly VITE_SURFSWAP_ADDRESS?: string
  readonly VITE_ROUTER_ADDRESS?: string
  readonly VITE_CARD_STAKING_ADDRESS?: string
  readonly VITE_WETH_POOL_ADDRESS?: string
  readonly VITE_GLOBAL_REWARDS_ADDRESS?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
