// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/**
 * @title  ScoreMath
 * @notice Pure arithmetic for the Scorebook (docs/03-design.md, M3).
 *
 * Units: a PD is in basis points (0..10_000), so a Brier score is in bps^2
 * (0..1e8, where 1e8 means "certain and wrong"). Weights are cash base units.
 */
library ScoreMath {
    uint256 internal constant ONE = 10_000; // 100% in bps
    uint256 internal constant B_MAX = ONE * ONE; // Brier of a total miss

    /// Brier loss of forecast `pd` against outcome `defaulted`.
    function brier(uint256 pd, bool defaulted) internal pure returns (uint256) {
        uint256 d = defaulted ? ONE - pd : pd;
        return d * d;
    }

    /**
     * @notice Weighted median of `vals` by `w` over the first `n` entries.
     * @dev Sort by value; the median is the first value where the cumulative
     *      weight reaches half the total. If it lands exactly on the half, the
     *      median is the midpoint of that value and the next one (so an even
     *      split between 1% and 3% gives 2%, as in the worked example).
     *      Zero total weight returns (0, false).
     */
    function weightedMedian(uint256[] memory vals, uint256[] memory w, uint256 n)
        internal
        pure
        returns (uint256, bool)
    {
        if (n == 0) return (0, false);
        _sortPairs(vals, w, n);
        uint256 total;
        for (uint256 i = 0; i < n; i++) {
            total += w[i];
        }
        if (total == 0) return (0, false);
        uint256 cum;
        for (uint256 i = 0; i < n; i++) {
            cum += w[i];
            if (cum * 2 == total && i + 1 < n) {
                // the next value with positive weight
                uint256 k = i + 1;
                while (k < n && w[k] == 0) k++;
                if (k < n) return ((vals[i] + vals[k]) / 2, true);
                return (vals[i], true);
            }
            if (cum * 2 >= total) return (vals[i], true);
        }
        return (vals[n - 1], true);
    }

    /// Plain median of the first `n` values (midpoint of the two middles when even).
    function median(uint256[] memory vals, uint256 n) internal pure returns (uint256, bool) {
        if (n == 0) return (0, false);
        uint256[] memory ones = new uint256[](n);
        for (uint256 i = 0; i < n; i++) {
            ones[i] = 1;
        }
        return weightedMedian(vals, ones, n);
    }

    /**
     * @notice Scoring weight of a revealed, eligible bid.
     * @dev funded + 25% of the unfilled part, but the unfilled part only counts
     *      if the bid's rate was within 1.5x the clearing rate (F1, F10). A bid
     *      above the reserve weighs nothing (the caller checks that).
     */
    function weight(uint256 amount, uint256 filled, uint256 rate, uint256 clearingRate)
        internal
        pure
        returns (uint256)
    {
        uint256 unfilled = amount > filled ? amount - filled : 0;
        uint256 extra = (rate * 2 <= clearingRate * 3) ? unfilled / 4 : 0;
        return filled + extra;
    }

    /// skill change = w * (B_baseline - B_own), scaled back from bps^2.
    function delta(uint256 w, uint256 bBaseline, uint256 bOwn) internal pure returns (int256) {
        return (int256(w) * (int256(bBaseline) - int256(bOwn))) / int256(B_MAX);
    }

    function _sortPairs(uint256[] memory v, uint256[] memory w, uint256 n) private pure {
        for (uint256 i = 1; i < n; i++) {
            uint256 kv = v[i];
            uint256 kw = w[i];
            uint256 j = i;
            while (j > 0 && v[j - 1] > kv) {
                v[j] = v[j - 1];
                w[j] = w[j - 1];
                j--;
            }
            v[j] = kv;
            w[j] = kw;
        }
    }
}
