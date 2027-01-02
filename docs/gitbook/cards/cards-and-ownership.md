---
description: "The card collection, and how it relates to the arena."
---

# Cards and ownership

The site has a collection of 69 cards. In the Whirlpool, each card has its own token, and **whoever stakes the most of it
owns the card**. Anyone can take a card by out-staking its owner.

{% hint style="warning" %}
The Whirlpool runs only on a local test chain. On the live site you can browse cards and design one, but you can't
forge, stake or trade. The contracts have had no professional audit.
{% endhint %}

## What a card has

| Part | In the arena |
|---|---|
| Mana cost, health, attack | Used when the card is summoned |
| Defense, crit, level, move, rarity | Not used yet |

## How this connects to the game

Today it doesn't. The arena never asks for a wallet, everyone plays with the same cards, and owning or forging a card
changes nothing in a match.

## Read more

* [Card factory](https://github.com/BenMaehaelOQ/TCGT-FE/blob/main/docs/CARD_FACTORY.md): designing and forging a card
* [Ownership](https://github.com/BenMaehaelOQ/TCGT-FE/blob/main/docs/OWNERSHIP.md): winning, holding and losing one
* [Mumu Frens](https://github.com/BenMaehaelOQ/TCGT-FE/blob/main/docs/MUMU_FRENS.md): a separate NFT collection on
  Ethereum mainnet. Its mints use real ETH
