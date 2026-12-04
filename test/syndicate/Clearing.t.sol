// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {Clearing} from "../../src/syndicate/lib/Clearing.sol";
import {ScoreMath} from "../../src/syndicate/lib/ScoreMath.sol";

contract ClearingHarness {
    function clear(Clearing.Bid[] memory bids, uint256 slots, uint256 principal)
        external
        pure
        returns (Clearing.Result memory)
    {
        return Clearing.clear(bids, slots, principal, 4_000, 10);
    }

    function wmedian(uint256[] memory v, uint256[] memory w) external pure returns (uint256, bool) {
        return ScoreMath.weightedMedian(v, w, v.length);
    }
}

/// Properties of the uniform-price fill, checked over random bid books.
contract ClearingFuzzTest is Test {
    ClearingHarness h = new ClearingHarness();

    function _book(uint256 seed, uint256 n) internal pure returns (Clearing.Bid[] memory bids) {
        bids = new Clearing.Bid[](n);
        for (uint256 i = 0; i < n; i++) {
            uint256 r = uint256(keccak256(abi.encode(seed, i)));
            bids[i] = Clearing.Bid({
                idx: i,
                amount: 1 + (r % 10_000e6),
                rate: uint32(100 + ((r >> 128) % 8)) // few distinct rates, so ties are common
            });
        }
    }

    function testFuzz_fillProperties(uint256 seed, uint8 nRaw, uint64 principalRaw) public view {
        uint256 n = bound(nRaw, 1, 16);
        uint256 principal = bound(principalRaw, 1e6, 50_000e6);
        Clearing.Bid[] memory bids = _book(seed, n);
        Clearing.Result memory res = h.clear(bids, n, principal);

        uint256 cap = (principal * 4_000) / 10_000;
        uint256 sum;
        uint256 members;
        for (uint256 i = 0; i < n; i++) {
            uint256 f = res.fills[i];
            assertLe(f, cap, "no position above 40%");
            assertLe(f, bids[i].amount, "never more than offered");
            if (f != 0) {
                members++;
                assertLe(bids[i].rate, res.clearingRate, "nobody funded above the clearing rate");
            }
            sum += f;
        }
        assertEq(sum, res.total, "fills add up");
        assertLe(res.total, principal);
        assertEq(members, res.members);
        assertLe(members, 10);

        // every strictly cheaper bid is filled to its capped size (unless the member limit bit)
        if (members < 10) {
            for (uint256 i = 0; i < n; i++) {
                if (bids[i].rate < res.clearingRate) {
                    uint256 want = bids[i].amount < cap ? bids[i].amount : cap;
                    assertEq(res.fills[i], want, "cheaper bids fill completely");
                }
            }
            // if not fully filled, every bid was used up
            if (res.total < principal) {
                for (uint256 i = 0; i < n; i++) {
                    uint256 want = bids[i].amount < cap ? bids[i].amount : cap;
                    assertEq(res.fills[i], want);
                }
            }
        }
    }

    function testFuzz_weightedMedianWithinRange(uint256 seed, uint8 nRaw) public view {
        uint256 n = bound(nRaw, 1, 16);
        uint256[] memory v = new uint256[](n);
        uint256[] memory w = new uint256[](n);
        uint256 lo = type(uint256).max;
        uint256 hi;
        for (uint256 i = 0; i < n; i++) {
            uint256 r = uint256(keccak256(abi.encode(seed, i)));
            v[i] = r % 10_001;
            w[i] = 1 + ((r >> 64) % 1e12);
            if (v[i] < lo) lo = v[i];
            if (v[i] > hi) hi = v[i];
        }
        (uint256 m, bool ok) = h.wmedian(v, w);
        assertTrue(ok);
        assertGe(m, lo);
        assertLe(m, hi);
    }

    function test_weightedMedian_heavyWeightWins() public view {
        uint256[] memory v = new uint256[](3);
        uint256[] memory w = new uint256[](3);
        (v[0], v[1], v[2]) = (100, 5_000, 9_000);
        (w[0], w[1], w[2]) = (1, 1, 100);
        (uint256 m,) = h.wmedian(v, w);
        assertEq(m, 9_000);
    }

    function test_brierIsProper() public pure {
        // expected loss at true p=6% is minimised by reporting 6%
        uint256 p = 600;
        uint256 best = type(uint256).max;
        uint256 argmin;
        for (uint256 q = 0; q <= 2_000; q += 100) {
            uint256 loss = (10_000 - p) * ScoreMath.brier(q, false) + p * ScoreMath.brier(q, true);
            if (loss < best) {
                best = loss;
                argmin = q;
            }
        }
        assertEq(argmin, 600);
    }

    function test_weight_reserveHugging() public pure {
        // unfilled part counts only within 1.5x the clearing rate (F10)
        assertEq(ScoreMath.weight(4_000, 0, 1_350, 900), 1_000);
        assertEq(ScoreMath.weight(4_000, 0, 1_351, 900), 0);
        assertEq(ScoreMath.weight(4_000, 2_000, 900, 900), 2_500);
    }
}
