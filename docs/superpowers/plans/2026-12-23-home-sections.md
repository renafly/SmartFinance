# Home sections: Net worth, Needs you, Budgets, Transfers

**Goal:** the four approved cards the user is missing on Home.
**Spec:** `docs/superpowers/specs/2026-12-23-home-free-to-spend-design.md` ("Rules", "Screen").
**Method:** one agent per task, all four at once (no shared files), then Task 5 joins them.

## Global constraints

- No new dependency, migration or table. Read only: nothing here writes data.
- Money is summed in integer cents (`toCents`/`fromCents` from `@/features/transactions/utils/transaction-allocations`). Dates are `YYYY-MM-DD` strings compared as text; "today" comes from `getLocalCalendarDate()`.
- Shell: `HomeBlock`, `BlockButton`, `useHomeMoney`, `pressedState`, `TOUCH` from `src/features/dashboard/components/home-block.tsx`. No borders. Compact: the user found the first card far too big.
- Colours are the dark palette in both themes, as in `spending-card.tsx`. Exception: the Needs you block.
- Values hidden: amounts are masked, no bars or split shapes are drawn, and no word or colour gives the direction away.
- Texts exist already under `dashboard.home.{net,needs,budgets,transfers}` in both locale files. Do not edit the locale files; report a missing key.
- Hooks return `{ data: T | null; queries: UseQueryResult[] }`. `data` is null until every query it needs has data. `queries` leaves out queries that are not enabled.
- Files use the 2-space, single-quote style of `src/features/dashboard`. Comments only for a why.

## Task 1: Net worth

Create `src/features/dashboard/net-worth.ts` + `net-worth.unit.test.ts`, `hooks/useNetWorth.ts`, `components/net-worth-card.tsx` + test.

```ts
export type NetWorthPart = 'invested' | 'goals' | 'savings' | 'cash' | 'cards';
export type NetWorthAccount = { id: string; type: string; owner: string | null; balance: number }; // balance includes later-dated rows
export type NetWorthLeg = { accountId: string; amount: number /* signed */; date: string };
export type NetWorth = {
  total: number; change: number; added: number; returns: number;
  parts: { key: NetWorthPart; amount: number }[]; // fixed order as above, zero parts left out; cards is negative
  months: { month: string; total: number }[];     // 12, oldest first, the last one is today
};
export function buildNetWorth(input: { accounts: NetWorthAccount[]; goalAccountIds: ReadonlySet<string>; legs: NetWorthLeg[]; valuations: AccountValuationRow[]; today: string }): NetWorth;
```

- Balance on day d = balance minus legs dated after d. The current month ends today, so later-dated rows never count.
- `investment` and `ppr`: on day d, the latest valuation dated on or before d, plus legs dated after that valuation and up to d. No valuation yet: the balance on d. (A transfer into an investment must not look like a loss until the next valuation.)
- Part: account in `goalAccountIds` -> goals; else investment/ppr -> invested; savings -> savings; a credit card below zero -> cards; anything else -> cash. Every account lands in exactly one part.
- change = today minus the end of last month. returns = the investment accounts' change minus their legs this month. added = change - returns.
- Hook `useNetWorth()` returns `data: { owners: { id: string | null; label: string }[]; of(owner?: string | null): NetWorth } | null` (undefined = everyone). Sources: `useAccountsWithBalances`, `useAccounts` (active ids and owner; the balances list archived accounts without saying so), `useSavingPotAccountAssignments`, `useAccountValuations`, `useAllTransactions({ from: first day of the month ten months back })`, and allocations of split rows. A pot-funded slice moves no account: amount 0, as in `useHomeSpending`. Fetch allocations in chunks of 100 ids: a year of ids does not fit in one URL. Owners: the user first (`net.you`), other members by first name, then `net.shared` for no owner; only those who own an account.
- Card `NetWorthCard({ data })`: link `net.seeBreakdown` -> `/(protected)/(tabs)/accounts`; person buttons only with two or more owners; total at 44 px; change line; 12 month bars, 64 px high, last one light, others `#3A3F4B`, a negative month draws no bar; first and last month names; split bar 28 px high of the positive parts; legend with every part. Colours: invested financialInvested, goals financialGoal, savings `#FFE3AE`, cash financialNeutral, cards financialNegative.
- Tests: card debt lowers the total; a goal account counts once; later-dated rows are ignored; valuation plus later deposit; returns against added; month ends; archived and owner filters; hidden values draw no bars.

## Task 2: Budgets

Create `src/features/dashboard/home-budgets.ts` + test, `hooks/useHomeBudgets.ts`, `components/budgets-card.tsx` + test. Modify `src/app/(protected)/category-budgets.tsx`: `?adjust=<categoryId>&amount=<n>` opens the limit dialog filled in, once per request.

```ts
export type HomeBudget = { categoryId: string; name: string; limit: number; spent: number; percent: number /* whole */; left: number /* negative when over */; onCourse: number | null; lastMonth: number; state: 'over' | 'near' | 'ok' };
export function buildHomeBudgets(input: { entries: CategoryBudgetEntry[]; lastMonthEntries: CategoryBudgetEntry[]; ruleTransactionIds: ReadonlySet<string>; today: string }): HomeBudget[];
```

- `spent` = `entry.actualSpent`, so it matches the Category Budgets screen. over: spent above the limit. near: `entry.status` is anything else but ok. Order: over, near, ok; by percent within each. Zero limit: percent 0 when nothing is spent, else 100.
- onCourse = fixed + everyday so far / day of month x days in month + `entry.unpaidTotal`, where fixed = lines with `linkedOccurrenceId`, `isAutoCreatedTransaction`, an id in `ruleTransactionIds`, or a date after today. Null before day 7 of the month. Lines are `entry.own` and `entry.childBreakdown`.
- Hook `useHomeBudgets()`: `buildCategoryBudgetViewModel` for this month and last month with the same budgets, as `useHomeSpending` does, but this month with the real `resolved` month (`useResolvedPlannedMonth`, never the preview hook: it writes). `ruleTransactionIds` from `generated_by_rule_id`.
- Card `BudgetsCard({ budgets })`: link `budgets.seeAll` -> `/(protected)/category-budgets`; horizontal ScrollView of 208 px tiles; tile: name and percent, amount at 28 px with `leftOf`/`overBy`, 8 px bar, on course, last month, Adjust. Tile colours: over financialNegative, near financialAttention, both with dark ink; ok `#23262E` with light ink. No budgets: `budgets.none` with a button to the same screen. Hidden: masked, all tiles neutral, no percent, no bar, no on-course line, order by name.
- Tests: order and states, projection keeps a rule payment once, null before day 7, zero limit, hidden values give no state away.

## Task 3: Transfers

Create `src/features/dashboard/home-transfers.ts` + test, `hooks/useHomeTransfers.ts`, `components/transfers-card.tsx` + test.

```ts
export type RepaymentStep = { accountId: string; amount: number; date: string };
export type Repayment = { expenseId: string; title: string; steps: RepaymentStep[]; paid: number; total: number; outstanding: number; transfers: number };
export type HomeTransfer = { groupId: string; from: string | null; to: string | null; amount: number; date: string };
export function movedThisMonth(transfers: HomeTransfer[], routings: { from: string; to: string; amount: number }[], today: string): number; // routings by group id
export function buildRepayment(input: { links: ReplenishmentLinks; transactions: ReadonlyMap<string, LinkTransaction>; replenishable: ReadonlyMap<string, number> }): Repayment | null;
export function latestTransfers(transfers: HomeTransfer[], usedGroupIds: ReadonlySet<string>): HomeTransfer[]; // two, newest first
```

- moved = transfers dated this month up to today, minus routings whose two transfers are both among them. Never below zero.
- Repayment: of the expenses with something still to come, the one repaid most recently. Steps walk back from its newest incoming leg: that leg's account is To, its other leg's account is From, and each routing into the other leg adds a step before it (largest routing when several; stop at `MAX_FLOW_DEPTH`, at a repeated leg, or at income that is not a transfer). Amount per step: the allocation, capped by the routing. Nothing to come: null.
- Hook `useHomeTransfers()`: `useAllTransactions({ from: first day of last month })` grouped by `transfer_group_id` (a group with one visible leg keeps null for the other side), one query under `['replenishments', 'home', householdId]` that loads household links, their transactions, both legs of their groups and `getReplenishableUnits`, `useHouseholdSuggestions` for the suggested link (first one), and `useAccountLabels`. A failed or pending suggestion never blocks the section: leave it out of `queries`.
- Card `TransfersCard({ data })`: block `#1A2340`; link `transfers.seeAll` -> `/(protected)/transfers`; amount at 52 px; repayment heading, chain in a row with arrows from 700 px card width and in a column below, 10 px progress bar, `soFar`; then the suggestion (light tile, Link -> `/(protected)/replenishments`) and the two latest transfers (`#26325A`). No transfers at all: `transfers.none`.
- Tests: an intermediary counts once, across a month end too; chain of three; cycle guard; a repaid expense gives null; one-sided transfer; hidden values draw no progress.

## Task 4: Needs you

Create `src/features/dashboard/needs.ts` + test, `components/needs-card.tsx` + test. Modify `src/app/(protected)/(tabs)/transactions.tsx`: `?category=uncategorized` sets the category filter, once per request.

```ts
export type NeedsTransaction = { id: string; title: string; amount: number; type: 'income' | 'expense'; accountId: string; date: string; categoryId: string | null; transferGroupId: string | null; reimbursementId: string | null; ruleId: string | null };
export type Need =
  | { key: string; kind: 'duplicate'; transactionId: string; title: string; amount: number; date: string }
  | { key: string; kind: 'overBudget'; categoryId: string; name: string; over: number; limit: number }
  | { key: string; kind: 'confirm' | 'category' | 'link'; count: number }
  | { key: string; kind: 'spare'; amount: number };
export function buildNeeds(input: { today: string; transactions: NeedsTransaction[]; overBudgets: { categoryId: string; name: string; over: number; limit: number }[]; captures: number; links: number; freeToSpend: number | null; leftInBudgets: number | null; hasSavings: boolean }): Need[];
```

- Order: duplicates (newest first), overBudgets (as given), confirm, category, link, spare.
- Duplicate: two rows of the same account, type, cents and title (trimmed, any case), at most one day apart, dated in the last 14 days and not after today, neither a transfer, nor both made by a recurring rule. One need per group, pointing at the newest.
- category: rows up to today without category, transfer or reimbursement. A zero count gives no need.
- spare: `freeToSpend` minus `leftInBudgets` (not below zero), rounded down to 10; from 50 up, in the last seven days of the month, with `hasSavings`; needs both numbers.
- Card `NeedsCard({ needs })`: block `darkColors.foreground` in the dark theme and `lightColors.surfaceSelected` in the light one (white would vanish on the page), ink `darkColors.background`, muted `#545964`. First five; `needs.seeAll` shows the rest in place, `needs.seeLess` folds them. Row: dot, title, detail, button. Dots: duplicate and overBudget lightColors.financialNegative; confirm, category, link lightColors.financialNeutral; spare lightColors.financialPositive. Empty: `needs.none`.
- Buttons: duplicate -> `/(protected)/transactions/[id]`; overBudget -> `/(protected)/category-budgets` with `adjust` and `amount`; confirm -> `/(protected)/notification-inbox`; category -> `/(protected)/(tabs)/transactions` with `category: 'uncategorized'`; link -> `/(protected)/replenishments`; spare -> `/(protected)/savings`. Each has an accessible name with its title.
- Tests: each rule, order, near misses for duplicates (two days apart, other account, both from a rule), fold and unfold, routes.

## Task 5: Join (after 1-4)

`index.tsx`: `AVAILABLE` gains budgets and transfers; `WealthSection` and `NeedsSection` go; wealth and needs share a row on desktop when they are neighbours in the saved order. Hooks run only for visible sections. Update `home-screen.unit.test.tsx`, the colour contrast test and the e2e smoke text. All checks, then look at it in both themes, phone and web.

## Left out

Dismissing a wrong duplicate (there is nowhere to store it; it goes after 14 days), Investments, Goals and a new look for Latest.
