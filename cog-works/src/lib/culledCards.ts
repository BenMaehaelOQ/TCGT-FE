import culledNames from '../data/culledCards.json'

const culled = new Set(culledNames.map((name) => name.toLowerCase()))

/**
 * True for a card that was cut from the deck. A chain that was seeded before
 * the cut still returns it, so card lists have to check. A name that is back
 * in cardData.json counts as a current card again.
 */
export function isCulledCard(name: string, catalog: { has(key: string): boolean }): boolean {
  const key = name.toLowerCase()
  return culled.has(key) && !catalog.has(key)
}
