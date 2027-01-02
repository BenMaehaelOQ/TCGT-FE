// SPDX-License-Identifier: GPL-3.0-only
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title GlobalRewards — Central weight registry + ETH mint fee distribution hub
/// @author Whirlpool Team
/// @notice Manages weighted ETH distribution to all staking contracts (CardStaking, WethPool).
/// @dev MasterChef-style O(1) accumulator. Staking contracts register/remove weight on behalf of users.
///      The two operators (CardStaking and WethPool) are fixed at construction as immutable addresses,
///      so there is no deployer role and no way to add operators later (zero admin power).
///      ETH rewards are pull-based: harvests credit claimableEth[user]; users withdraw with withdrawRewards().
///      ReentrancyGuard + effects-before-interactions block cross-operator reentrancy.
contract GlobalRewards is ReentrancyGuard {
    uint256 private constant ACC_PRECISION = 1e18;

    // ─── State ──────────────────────────────────────────────────
    uint256 public accEthPerWeight;
    uint256 public totalGlobalWeight;
    mapping(address => uint256) public userGlobalWeight;
    mapping(address => uint256) public userGlobalDebt;
    /// @notice Harvested ETH rewards not yet withdrawn by the user
    mapping(address => uint256) public claimableEth;

    // ─── Auth (immutable operators) ─────────────────────────────
    address public immutable cardStaking;
    address public immutable wethPool;

    // ─── Events ─────────────────────────────────────────────────
    event MintFeeDistributed(uint256 amount);
    event RewardsHarvested(address indexed user, uint256 amount);
    event RewardsWithdrawn(address indexed user, uint256 amount);

    /// @param cardStaking_ CardStaking contract address (predicted via CREATE nonce before deployment)
    /// @param wethPool_ WethPool contract address (predicted via CREATE nonce before deployment)
    constructor(address cardStaking_, address wethPool_) {
        require(cardStaking_ != address(0), "Zero cardStaking");
        require(wethPool_ != address(0), "Zero wethPool");
        cardStaking = cardStaking_;
        wethPool = wethPool_;
    }

    modifier onlyOperator() {
        require(msg.sender == cardStaking || msg.sender == wethPool, "Not operator");
        _;
    }

    // ═══════════════════════════════════════════════════════════
    //                    OPERATOR FUNCTIONS
    // ═══════════════════════════════════════════════════════════

    /// @notice Add global weight for a user (called by staking contracts on stake)
    /// @param user Address to add weight for
    /// @param weight Amount of weight to add
    function addWeight(address user, uint256 weight) external onlyOperator {
        userGlobalWeight[user] += weight;
        totalGlobalWeight += weight;
        userGlobalDebt[user] = userGlobalWeight[user] * accEthPerWeight / ACC_PRECISION;
    }

    /// @notice Remove global weight for a user (called by staking contracts on unstake)
    /// @param user Address to remove weight from
    /// @param weight Amount of weight to remove
    function removeWeight(address user, uint256 weight) external onlyOperator {
        userGlobalWeight[user] -= weight;
        totalGlobalWeight -= weight;
        userGlobalDebt[user] = userGlobalWeight[user] * accEthPerWeight / ACC_PRECISION;
    }

    /// @notice Harvest pending ETH rewards for a user (called by staking contracts before weight changes)
    /// @dev Pull-based: credits claimableEth[user] instead of pushing ETH, so a user contract that
    ///      rejects ETH can never block its own stake / unstake / claim calls.
    /// @param user Address to harvest for
    function harvestGlobal(address user) external onlyOperator nonReentrant {
        _harvest(user);
    }

    // ═══════════════════════════════════════════════════════════
    //                    USER FUNCTIONS
    // ═══════════════════════════════════════════════════════════

    /// @notice Withdraw all harvested ETH rewards credited to the caller
    /// @dev Checks-effects-interactions. Only pays out already-harvested rewards; call
    ///      CardStaking.claimRewards / WethPool.claimWETHRewards first to harvest new accruals.
    function withdrawRewards() external nonReentrant {
        uint256 amount = claimableEth[msg.sender];
        require(amount > 0, "Nothing to withdraw");
        claimableEth[msg.sender] = 0;
        (bool ok,) = msg.sender.call{value: amount}("");
        require(ok, "ETH transfer failed");
        emit RewardsWithdrawn(msg.sender, amount);
    }

    // ═══════════════════════════════════════════════════════════
    //                    FEE DISTRIBUTION
    // ═══════════════════════════════════════════════════════════

    /// @notice Distribute ETH mint fee to all stakers weighted by global weight
    /// @dev Called by WhirlpoolRouter when a card is minted (sends ETH with call).
    ///      Reverts when no stake has weight, so ETH can never be sent here without being
    ///      credited to stakers. Router mints are unaffected: autoStake runs before this call,
    ///      so the minter's stake always gives the system non-zero weight.
    function distributeMintFee() external payable {
        require(totalGlobalWeight > 0, "No active weight");
        if (msg.value > 0) {
            accEthPerWeight += msg.value * ACC_PRECISION / totalGlobalWeight;
        }
        emit MintFeeDistributed(msg.value);
    }

    // ═══════════════════════════════════════════════════════════
    //                    VIEWS
    // ═══════════════════════════════════════════════════════════

    /// @notice Get pending ETH rewards from global mint fee distribution (accrued, not yet harvested)
    /// @dev Does not include already-harvested rewards in claimableEth[user].
    ///      Total ETH owed to the user = pendingGlobalRewards(user) + claimableEth[user].
    /// @param user Address to query
    /// @return Pending ETH reward amount
    function pendingGlobalRewards(address user) external view returns (uint256) {
        if (userGlobalWeight[user] == 0) return 0;
        return userGlobalWeight[user] * accEthPerWeight / ACC_PRECISION - userGlobalDebt[user];
    }

    /// @notice Total ETH owed to a user: accrued (unharvested) rewards + harvested but unwithdrawn rewards
    /// @param user Address to query
    /// @return Total ETH the user can receive (harvest, then withdrawRewards)
    function totalClaimableEth(address user) external view returns (uint256) {
        uint256 pending = 0;
        if (userGlobalWeight[user] > 0) {
            pending = userGlobalWeight[user] * accEthPerWeight / ACC_PRECISION - userGlobalDebt[user];
        }
        return claimableEth[user] + pending;
    }

    // ═══════════════════════════════════════════════════════════
    //                    INTERNAL
    // ═══════════════════════════════════════════════════════════

    function _harvest(address user) internal {
        if (userGlobalWeight[user] > 0) {
            uint256 pending = userGlobalWeight[user] * accEthPerWeight / ACC_PRECISION - userGlobalDebt[user];
            if (pending > 0) {
                // Effects before interactions (fix for cross-contract reentrancy via multiple operators)
                userGlobalDebt[user] = userGlobalWeight[user] * accEthPerWeight / ACC_PRECISION;
                // Pull pattern: credit the user instead of pushing ETH
                claimableEth[user] += pending;
                emit RewardsHarvested(user, pending);
            }
        }
    }

    /// @dev Plain ETH transfers are rejected: ETH sent this way would never be credited to
    ///      stakers and, with no admin or rescue function, would be stuck forever.
    ///      ETH must arrive through distributeMintFee().
    receive() external payable {
        revert("Use distributeMintFee");
    }
}
