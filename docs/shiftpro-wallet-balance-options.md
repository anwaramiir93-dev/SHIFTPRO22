# Wallet: what the number called «الرصيد» should mean

A decision for the user. No code has been changed for it.

## The case measured on the live app (build 6.5.52-transfer1)

One wallet, allocated 1,000, one expense of 200 in the period 26 Nov – 25 Dec 2026.

| Moment | Wallet amount | What the app shows as the balance for that period |
| --- | --- | --- |
| Before any carry-forward | 1,000 | 800 (1,000 − 200) |
| After one carry-forward (old formula) | 1,800 | 1,600 |
| After one carry-forward (fixed formula) | 800 | 600 for the closed period, 800 for the new one |

The last row is the awkward one: the closed period's number moves from 800 to 600 the moment a carry-forward runs, even though nothing about that period changed. That happens because the wallet has a single amount, and the app subtracts the period's spending from it.

## Option 1 — the wallet holds cash, the period shows a movement

The wallet has one cash figure. A period shows what came in, what went out, and what was left at its end:

- Period 26 Nov – 25 Dec: opened with 1,000, spent 200, closed with 800.
- Period 26 Dec – 25 Jan: opened with 800, spent nothing yet, closes with 800.
- The closed period keeps 800 forever. A carry-forward is not an event the user sees; it is just the fact that 800 is still in the wallet.

Needs: store an opening figure per wallet, and treat the allocation as a deposit rather than a period budget.

## Option 2 — every period gets its own allocation

The allocation is a budget for the period, and the balance is what is left of that budget:

- Period 26 Nov – 25 Dec: allocated 1,000, spent 200, 800 left.
- Carry-forward decides what the next period gets: the 800, or a fresh 1,000, or 800 plus a new top-up.
- The closed period keeps 800 forever, because its allocation and its spending are both stored.

Needs: keep each period's allocation as its own record instead of one amount on the wallet. The carry-forward then writes the next period's allocation, which is what the fixed formula already does.

## What each option means for him

- If he thinks of a wallet as an envelope of cash he keeps refilling (جيب، محفظة كاش، حساب توفير), Option 1 matches how he thinks, and the question «كام معايا دلوقتي؟» has one answer at any date.
- If he thinks of it as a monthly budget he splits between envelopes (مصروف البيت، المواصلات), Option 2 matches, and the question «فضل كام من مخصص الشهر ده؟» is the one that gets answered.

Both options fix the moving number. Option 1 needs one extra stored field per wallet; Option 2 needs one record per wallet per period.

Until he chooses, the app keeps today's behaviour with the carry-forward formula fixed, and no labels change.
