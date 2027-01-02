# Game and guide gaps

Found while writing the [player guide](gitbook/README.md) from the code on 2027-01-01. This is a working list for the team,
not part of the guide. Paths are under `cog-works/game/src/`. Nothing here has been changed in the game.

## Looks like a bug

| What happens | Where | Decide |
|---|---|---|
| **Dodging doesn't prevent damage.** `iFrames` is set during a roll, but no damage source asks for it | `combat/DamageService.ts` (`respectsIFrames`) | Should a dodge avoid hits? Which ones? |
| **Detonate hits at any distance.** Its 12 damage is applied before the distance check; only the knockback needs you close | `field/interplay/apply.ts`, `detonate_patch` | Move the damage inside the check |
| **Gravestone Zombies hit about 7x harder than summoned ones:** 9.7 against 1.3. The ×4 for weak cards is also applied to them | `field/GraveSystem.ts` (`RISEN_ATK_DMG`), `match/CombatLoop.ts` (`summonAttackHpMult`) | Comments call 2.2 a chip, so 9.7 looks accidental |
| **The rival's ward can't be broken by a hit.** Yours can | `combat/DamageService.ts`, `onPlayerTagged` | Make it the same for both |
| **Fireballs ignore arena walls.** Only the floor, the target and a pool rim stop them | `field/FireballSystem.ts` | Block them, or make it a feature |
| **Curse is never applied,** so the Cursed execute finisher can't happen | `combat/StatusBag.ts`, `field/interplay/detect.ts` | Give it a source or remove it |
| **"Max summons (3)"** is the message, but the limit is 16 | `combat/PlayerCastController.ts` | Fix the text |
| **Test keys work in real matches:** J, K and N | `input/GameplayInputRouter.ts` | Limit them to dev builds |

## The game needs a decision

1. **What does owning a card do in a match?** Nothing connects the two, and it is the first thing a card holder will ask.
2. **Which cards come next?** Only Zombie is playable, out of 69 in the deck, and Zombie was cut from the site's deck. TCGT-GL
   also has summon models for Acolyte and Imp. Air Elemental is there too, but was left out as not canon.
3. **What do defense, crit, level, move and rarity do?** The factory sells them as stats. The arena ignores them.
4. **How do non-creatures play?** There are 2 Consumables in the deck, and Counter is a mint type with no rules.
5. **Do fighters differ?** They are only looks today.
6. **Where does gear go?** Eight pieces exist in `gear.json`, waiting for a mode.
7. **Can players aim by distance?** Every spell lands 5.5 m ahead. Nothing in the game says so.
8. **Multiplayer, progress, difficulty:** none exist. Which comes first?

## Missing from the game for new players

- No tutorial or hints. Nothing in the game explains that elements combine.
- Combination names appear only in the developer console, so players can't learn them.
- No spell descriptions in character select to help choose.

## Missing from the guide

- Screenshots or short clips, above all one for each of the 15 combinations.
- Story: who the fighters are, what the four maps are, what ᛉ stands for.
- A card list with art, once more cards are playable.
- A page for each fighter, if they become different.
- Strategy from people who have played a lot. The tips so far come from reading the rules.
- A roadmap, if you want to publish one.
