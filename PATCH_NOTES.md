# Patch Notes — Audit Fixes Release

> This is the record of one release, the contract and frontend audit fixes. Card counts and file sizes are from that time.
> For what changed since, see the [site changelog](cog-works/docs/CHANGELOG.md).

Combined `cog-works` + `erc-1142` workspace, prepared for [BenMaehaelOQ](https://github.com/BenMaehaelOQ).

## Co-promotional release invitation

**@opensea and @scatter_art (scatter.art): you're invited to join us for a co-promotional release of Whirlpool / cog-works!** 🌊

We'd love to launch this release together: card discovery and trading on OpenSea, and a co-hosted drop or mint experience with scatter.art. If you're interested in co-promoting, reach out and let's plan a joint release.

— Ben & BᛉNᛉ

---

## Changes

### High

1. **Missing `parseEther` import fixed** — `cog-works/src/pages/SwapPage.tsx` now imports `parseEther` from `viem`, so swaps, Buy WAVES and cash-out no longer throw at runtime.
2. **cog-works is self-contained** — the card-editor files cog-works used from the marketplace (`types.ts`, `CardPreview.tsx`, and its `card-preview.css`) were moved into `cog-works/src/marketplace/editor/`, and all imports were updated. The `@marketplace` alias and the marketplace `include` were removed from `cog-works/vite.config.ts` and `cog-works/tsconfig.json`, along with the temporary `react`/`react-dom` aliases. The broken standalone `erc-1142/marketplace/` app (missing `src/lib/`) was removed, and docs were updated.

### Medium

3. **WAVES supply cap** — on card 0, the 500 WAVES WETH-pool seed is now taken out of card 0's own 2,000 WAVES allocation, split proportionally: the AMM gets 375 (was 500), the minter gets 1,125 (was 1,500), and 500 goes to the WETH pool seed. Every card now mints exactly 2,000 WAVES, so 5,000 cards mint exactly the 10,000,000 MAX_SUPPLY. New tests: `testCard0MintsExactly2000WavesIncludingWethSeed`, `testMaxCardsCannotExceedWavesMaxSupply` (mints all 5,000 cards).
4. **Immutable GlobalRewards operators** — `GlobalRewards` takes `cardStaking` and `wethPool` in its constructor as immutable addresses (both must be non-zero). `registerOperator`, the `deployer` role, and the `isOperator` mapping were removed, so there is no admin who can add operators. `Deploy.s.sol`, `LocalDeploy.s.sol` and the test setup pass the predicted addresses and verify them after deployment.
5. **Swap-and-pop staker removal** — `CardStaking` now removes a staker from `cardStakers[cardId]` as soon as their shares on that card reach 0, using a new `cardStakerIndex[cardId][user]` mapping for O(1) swap-and-pop. Removal happens in `unstake`, in `swapStake` (when the source balance hits 0), and in `batchSwapStake` (which always moves the whole source position), before any `_findNewOwner` scan. All three places that add stakers (`_stakeInternal`, `swapStake`, `batchSwapStake`) now go through `_addCardStaker`, which records the index, so re-staking after a full exit re-adds the address once without duplicates. A new view `cardStakerCount(cardId)` returns the list length. The list now only holds addresses that currently have shares, so exited dust stakers can no longer inflate the owner scan. `MIN_STAKE` stays at 1 wei: raising it was not part of the chosen fix, and it would change which stakes are allowed. Addresses that keep a dust stake open are still listed while they stay staked.
   New tests: `testFullUnstakeRemovesStakerFromList`, `testPartialUnstakeKeepsStakerInList`, `testRestakeAfterFullUnstakeAddsWithoutDuplicates`, `testSwapStakeRemovesSourceStakerOnlyWhenFullyExited`, `testSwapStakeFullExitByNonOwnerRemovesFromSource`, `testBatchSwapStakeRemovesStakerFromAllSourceCards`, `testSwapAndPopRemovesMiddleElement`, `testSwapAndPopRemovesFirstElement`, `testSwapAndPopRemovesLastElement`, `testSwapAndPopRemovesOnlyElement`, `testFindNewOwnerAccurateAfterSwapAndPopChurn`, `testDustStakersDoNotAccumulateAfterExit`.
6. **Revert on zero weight** — `GlobalRewards.distributeMintFee()` now reverts with `"No active weight"` whenever `totalGlobalWeight == 0`, so ETH can no longer be sent there without being credited to stakers. `receive()` now also reverts (`"Use distributeMintFee"`), because plain ETH transfers were never credited to anyone and there is no admin or rescue function to recover them. No test, script, or frontend sends plain ETH to `GlobalRewards` or calls `distributeMintFee()` directly. Normal router mints still work, including card #0 and mints after everyone has unstaked, because `autoStake` runs before `distributeMintFee`. New tests: `testDistributeMintFeeRevertsWhenNoActiveWeight`, `testGlobalRewardsRejectsPlainEthTransfers`, `testRouterMintCard0SucceedsFromZeroWeight`, `testRouterMintSucceedsAfterEveryoneUnstakes`.
7. **Pull-based ETH rewards** — `GlobalRewards._harvest` now credits `claimableEth[user]` instead of pushing ETH with `user.call`. Users withdraw with `withdrawRewards()` (checks-effects-interactions, `nonReentrant`). New view `totalClaimableEth(user)` returns `pendingGlobalRewards(user) + claimableEth[user]`. A contract that rejects ETH can now stake and unstake normally (tested). Both frontends read `totalClaimableEth` for the pending display, and their claim buttons call `withdrawRewards()` after harvesting.
8. **Dependencies updated** — cog-works: `vite` 7.3.1 → 7.3.8, `@vitejs/plugin-react` 5.1.3 → 5.2.0, plus latest compatible minor/patch versions of the other packages. `npm audit`: 18 vulnerabilities (1 critical) → 5 moderate (all in `node-vibrant`'s `file-type` chain, fixable only by a breaking downgrade). erc-1142/frontend: `vite` 7.3.1 → 7.3.8 and other compatible updates; `npm audit`: 21 (2 critical) → 0.
9. **TypeScript errors fixed** — `npx tsc --noEmit` in cog-works passes with 0 errors (unused imports/variables removed, `MumuGallery.tsx` undefined topic guard, `writeAnvil` `value: bigint` typing, `connect-anvil.ts` connector typing, unused `uploadMetadataToIPFS` exported).
10. **Dev tooling and addresses**
    - `/api/mint-card` (dev server only) rejects bodies over 10 MB with `413 Payload Too Large` and stops buffering them.
    - `launch-dev.sh` and `launch-demo.sh` bind Anvil (and the demo Vite server) to `127.0.0.1` instead of `0.0.0.0`, and stop previous runs through PID files in `erc-1142/.run/` instead of broad `pkill -f`.
    - Contract addresses in `cog-works/src/contracts/erc1142.ts` and `erc-1142/frontend/src/contracts.ts` can be overridden with `VITE_*_ADDRESS` env vars, falling back to the local Anvil defaults. `launch-dev.sh` address injection was updated for the new format.

### Low

11. Skipped — `WhirlpoolStaking.sol` left untouched.
12. **Branding and links** — GitHub repo links in `cog-works/README.md` now point to `BenMaehaelOQ`. The GitHub Pages `external_url` in card metadata (`cog-works/public/data/metadata/*.json`, `cog-works/public/images/mumuFrensv2Images/*.json`, `erc-1142/scripts/generate-metadata.py`, the dev mint endpoint, and the unused IPFS helper) now points to `https://benmaehaeloq.github.io/cog-works/`. No social media directing URLs were found in the docs. The `howlonghasitben` X profile link in the cog-works navigation menu (`src/App.tsx`) was left unchanged because it is an app link, not a doc link or standalone credit.

### Security

- The hardcoded Pinata JWT previously removed from `cog-works/src/pages/MintPage.tsx` is still absent. Remember to revoke the old token in Pinata.

## Verification

- `erc-1142`: `forge build` succeeds; `forge test` → 75 passed, 0 failed (59 previous + 16 new for #5 and #6).
- `cog-works`: `npx tsc --noEmit` → 0 errors; `npm run build` succeeded in the previous pass (no frontend files changed for #5 or #6).
- `erc-1142/frontend`: `npm run build` succeeds.
