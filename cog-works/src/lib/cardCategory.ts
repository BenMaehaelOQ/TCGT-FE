export type CardCategory = 'Combat' | 'Consumable' | 'Counter'

export const CARD_CATEGORIES: CardCategory[] = ['Combat', 'Consumable', 'Counter']

/** Old main desktop art window: 305.5 × 172.797 on a 330×440 staking card. */
export const ART_WINDOW_ASPECT = '305.5 / 172.797'

export function cardCategory(type?: string, stored?: string): CardCategory {
  if (stored === 'Combat' || stored === 'Consumable' || stored === 'Counter') return stored
  const raw = (type || '').trim().toLowerCase()
  const kind = raw.split(/[—–-]/)[0].trim()
  if (kind === 'consumable' || raw.startsWith('consumable')) return 'Consumable'
  if (kind === 'counter' || kind === 'trap' || kind === 'reaction' || /\b(counter|trap|reaction)\b/.test(kind)) {
    return 'Counter'
  }
  // Creature, Construct, untyped fighters, and other combat-facing types.
  return 'Combat'
}
