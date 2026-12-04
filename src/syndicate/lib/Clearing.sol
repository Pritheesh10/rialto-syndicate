// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/**
 * @title  Clearing
 * @notice The uniform-price fill of a syndicated loan.
 *
 * Rules (docs/03-design.md, M1):
 *  1. Only bids at or under the borrower's reserve rate take part (the caller filters).
 *  2. Fill in rate order, cheapest first; equal rates keep commit order.
 *  3. No position larger than `maxShareBps` of the principal.
 *  4. At most `maxMembers` funded positions.
 *  5. The clearing rate is the rate of the last bid needed; everyone funded earns it.
 *  6. If the marginal rate group cannot all be filled, it is split pro rata to
 *     each bid's capped size. Rounding dust goes one unit at a time, in commit
 *     order, to positions still under their cap.
 */
library Clearing {
    struct Bid {
        uint256 idx; // commitment index, so the caller can map fills back
        uint256 amount; // what the bidder offered to fund
        uint32 rate; // annual rate in basis points
    }

    struct Result {
        uint256[] fills; // indexed by commitment index
        uint32 clearingRate;
        uint256 total;
        uint8 members;
    }

    struct Ctx {
        uint256 cap; // largest single position
        uint256 remaining; // principal still to fill
        uint8 maxMembers;
    }

    function clear(Bid[] memory bids, uint256 slots, uint256 principal, uint16 maxShareBps, uint8 maxMembers)
        internal
        pure
        returns (Result memory res)
    {
        res.fills = new uint256[](slots);
        if (bids.length == 0 || principal == 0) return res;
        _sort(bids);

        Ctx memory ctx = Ctx({cap: (principal * maxShareBps) / 10_000, remaining: principal, maxMembers: maxMembers});
        uint256 i = 0;
        while (i < bids.length && ctx.remaining != 0 && res.members < maxMembers) {
            uint256 j = i;
            while (j < bids.length && bids[j].rate == bids[i].rate) j++;
            _fillGroup(bids, i, j, ctx, res);
            i = j;
        }
        res.total = principal - ctx.remaining;
    }

    /// Fill one group of equal-rate bids, [i, j).
    function _fillGroup(Bid[] memory bids, uint256 i, uint256 j, Ctx memory ctx, Result memory res) private pure {
        uint256 room = ctx.maxMembers - res.members;
        uint256 end = j - i > room ? i + room : j;

        uint256 groupCap;
        for (uint256 k = i; k < end; k++) {
            groupCap += _min(bids[k].amount, ctx.cap);
        }
        if (groupCap == 0) return;
        res.clearingRate = bids[i].rate;

        if (groupCap <= ctx.remaining) {
            for (uint256 k = i; k < end; k++) {
                uint256 f = _min(bids[k].amount, ctx.cap);
                if (f == 0) continue;
                res.fills[bids[k].idx] = f;
                res.members++;
            }
            ctx.remaining -= groupCap;
            return;
        }

        // pro rata at the margin
        uint256 given;
        for (uint256 k = i; k < end; k++) {
            uint256 f = (ctx.remaining * _min(bids[k].amount, ctx.cap)) / groupCap;
            res.fills[bids[k].idx] = f;
            given += f;
        }
        uint256 dust = ctx.remaining - given;
        while (dust != 0) {
            for (uint256 k = i; k < end && dust != 0; k++) {
                if (res.fills[bids[k].idx] < _min(bids[k].amount, ctx.cap)) {
                    res.fills[bids[k].idx] += 1;
                    dust--;
                }
            }
        }
        for (uint256 k = i; k < end; k++) {
            if (res.fills[bids[k].idx] != 0) res.members++;
        }
        ctx.remaining = 0;
    }

    /// Insertion sort by (rate, idx). At most 16 elements.
    function _sort(Bid[] memory a) private pure {
        for (uint256 i = 1; i < a.length; i++) {
            Bid memory key = a[i];
            uint256 j = i;
            while (j > 0 && (a[j - 1].rate > key.rate || (a[j - 1].rate == key.rate && a[j - 1].idx > key.idx))) {
                a[j] = a[j - 1];
                j--;
            }
            a[j] = key;
        }
    }

    function _min(uint256 x, uint256 y) private pure returns (uint256) {
        return x < y ? x : y;
    }
}
