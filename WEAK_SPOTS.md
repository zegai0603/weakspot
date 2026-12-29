# Weak spots (ranked)

**This is sample data** to go with the 2 sample papers. Replace the rows with your own.

Ranking = how often it comes back × how much it costs. Status: **open** (still going wrong), **improving** (right at least once since it was corrected), **fixed** (right twice in a row on new questions).

Last updated: 28 Dec 2026 (sample data).

## Coding (sample)

| # | Weak spot | Status | Evidence | A retest should cover |
|---|---|---|---|---|
| 1 | **Rules left untested once the samples pass**: a sentence in the question that no test of your own checks | open | sample-1 Q1 (a day logged twice counted as two days, 10/18 tests); sample-1 Q2 (sold-out items were still listed, 9/15 tests) | A question with four small rules where the samples show only two; write one test per rule before coding |
| 2 | **Naming the full cost**: hidden loops such as `in` on a list, and space as well as time | open | sample-2 Q2: said O(n), but `name in seen` scans a list, so it is O(n^2); space left out | Three short functions: time and space in one line each |
| 3 | **Clocks in queue problems**: the clock jumps forward when nobody is waiting | improving | sample-2 Q1: first draft added the repair time to the last finish even after an idle gap; right after one `max` | Two desks sharing one queue, with idle gaps |
| 4 | **Sliding windows**: move the left edge until the window is valid again | fixed | sample-1 Q1 (the window was right first time) | Only drill this again if it comes back |

## Reasoning (sample)

| # | Weak spot | Status | Evidence | A retest should cover |
|---|---|---|---|---|
| 1 | **Chances after something is known**: P(A \| B) is not P(A) | open | sample-2 Q3 part 2: answered 6/10, but one black sock is already out, so it is 5/9 | Two draws with a condition, then the same question with the order swapped |
| 2 | **Answers without a check** | improving | sample-2 Q3 part 1: right (7/15), and checked by adding the chance of no match | Every written answer ends with a check that would catch a wrong value |
