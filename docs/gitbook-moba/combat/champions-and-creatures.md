---
description: "Starting numbers for the units that will fight on the map."
---

# Champions and creatures

{% hint style="info" %}
These units exist in the fighting rules but don't appear on the map yet. Their numbers come from the one-on-one arena and
have not been balanced for ten players.
{% endhint %}

## Champions

Champions are the fighters that players control. They all have the same numbers for now:

| | |
|---|---|
| Health | 100, doesn't come back by itself |
| Mana | 35, plus 0.65 a second |
| Running speed | 7.5 meters a second |
| Attack | 5.5 damage, every 0.55 seconds |
| Reach | 3.2 meters |

## Creatures

Creatures walk down a lane and fight what they meet.

| | Health | Damage | Seconds between attacks | Speed | Starts a fight within |
|---|---|---|---|---|---|
| Standard | 3 | 1.2 | 2.2 | 3.4 m/s | 9 m |
| Zombie | 3 | 1.32 | 1.15 | 4.6 m/s | 10.35 m |
| Swarm | 3 | 1.02 | 1.87 | 3.91 m/s | 7.65 m |
| Bruiser | 3 | 1.5 | 2.75 | 2.72 m/s | 9 m |

With 3 health, any creature falls to one champion attack.

## Who a creature attacks

1. Enemy creatures first, then towers and the core, then champions.
2. Among those, the nearest. Zombies go for the most wounded instead.
3. All but the bruiser avoid a target that their allies already crowd around.

A creature stays on its target until the target dies or gets away, unless something it prefers comes close.
