import { http, createConfig } from 'wagmi';
import { mainnet } from 'wagmi/chains';
import { coinbaseWallet, injected } from 'wagmi/connectors';
import { getAnvilRpcUrl } from './anvil-rpc';
import { getMainnetRpcUrl } from '../lib/mainnet';

const anvilRpcUrl = getAnvilRpcUrl();

// Anvil local testnet as custom chain
export const anvilChain = {
  id: 31337,
  name: 'Anvil Local',
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: {
    default: { http: [anvilRpcUrl] },
  },
  blockExplorers: {
    default: { name: 'Local', url: anvilRpcUrl },
  },
} as const;

export const config = createConfig({
  chains: [anvilChain, mainnet],
  connectors: [
    injected(), // Existing mint, stake, and swap prompts still use the injected connector.
    coinbaseWallet({
      appName: 'TCGT',
      preference: { options: 'eoaOnly' },
    }),
  ],
  multiInjectedProviderDiscovery: true,
  transports: {
    [anvilChain.id]: http(anvilRpcUrl, { batch: true }),
    [mainnet.id]: http(getMainnetRpcUrl()),
  },
});
