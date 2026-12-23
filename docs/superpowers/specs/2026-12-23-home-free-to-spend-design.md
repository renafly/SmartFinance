# Home: the new dashboard

Status: approved 2026-12-23. Phase 1 plan: `docs/superpowers/plans/2026-12-23-home-phase-1.md`. Phase 1 is built (2026-12-23); its migration `20261224090000_dashboard_home_configs.sql` must be applied before release. Later phases are not built.
Mockup: https://claude.ai/artifact/7vcxwfXwSk5JWtbYiAwEKG

## Why

Home says what the household has, not what it can still spend. The new Home leads with "free to spend" and shows where the balance is heading.

Decided by the owner:

- Home leads with free to spend, not total wealth.
- The look is modern: see Look below.
- The free-to-spend number (1) and the balance timeline (2) are configurable, and the choices are saved in the database.
- The 80-point list of 2026-12-23 sets the scope. Each point is placed in a phase below.

Everything marked **my call** below is a proposal that can still change.

## Goals

- One number that answers "what can I still spend this month?", with the sums that lead to it.
- A timeline of the month: real balance up to today, expected balance after it.
- Each person chooses what Home shows, and finds the same choices on every device.

## Not included

- Changing how accounts, transfers, budgets or recurring rules work.
- Estimating everyday spending from past habits in free to spend. Only known items count.
- Live connections to banks or brokers. Data still arrives by notification, statement or hand.

## Phases

Each phase gets its own build plan and can ship alone. Sections not yet rebuilt keep working as they do today.

| Phase | Contents | Points |
|---|---|---|
| 1 | Saved settings, spending card, page frame | 1-10, 71-80 |
| 2 | Needs you, budgets, latest | 21-48 |
| 3 | Net worth, investments, goals, transfers | 11, 12, 14-20, 49-51, 53, 55-59, 61, 62, 64-70 |
| 4 | Points that need data the app does not store | 13 (loans), 52, 54, 60, 63 |

**Already in the app, to be shown on Home:** budget limits, status and projected overspend; transactions waiting for confirmation; category and replenishment suggestions; transfer pairing and chains through an intermediary account (`transfer_routings`); one expense repaid by several transfers (`replenishment_allocations`); pots backed by several accounts; pot completion forecasts; money put in against recorded value; loading placeholders and number animation; Trade Republic statement import.

**New calculations on existing data:** comparison with last month, budget pace, unusually high days, projected month end per budget, duplicates among saved transactions (today only checked during import), net worth by month and by person, savings rate.

**Missing data (phase 4):**

| Point | What is missing |
|---|---|
| 13 Liabilities | Only card balances exist. Loans need a balance entered by hand |
| 52 Realised and unrealised returns | No trades are stored, and the Trading 212 import refuses them |
| 54 Asset allocation | No holdings are stored |
| 60 Target dates | Pots have a target amount, no target date. The forecast date can be shown before that |
| 63 Emergency fund months | Nothing marks which pot is the emergency fund |

**Limits to state on screen:** XTB and Trading 212 values are the last ones entered by hand, shown with their date (50). Performance over time starts at the first recorded value (53). "Pending" means waiting for the person to confirm; banks' own pending state is not known (47). "Updated" is when Home last loaded its data, because there is no bank sync (79).

## What can be configured

One "Customize" button in the page header opens one panel. It stays available when every section is hidden.

| Setting | Default |
|---|---|
| Show and order the eight sections | All on, in the mockup's order |
| Spending card: main number (1) | On |
| Spending card: safe to spend a day (1) | On |
| Spending card: daily chart and upcoming items (2) | On |
| Accounts to count | All everyday accounts |
| Count upcoming bills | On |
| Count planned moves to savings | On |
| Count expected income | Off |

Sections move with up and down buttons, which work the same with touch, keyboard and screen readers. Dragging can come later.

**My call:** the "what counts" settings are shared, so the end of the timeline always equals the free-to-spend number. Separate settings would let the number and the chart contradict each other.

**My call:** settings are personal, not shared by the household, like the accounts network settings today.

**My call:** each change saves at once, as in the accounts network panel.

## Rules

**Accounts.** Everyday accounts are `bank`, `cash` and `credit_card`, minus any account that backs a pot (`excludePotAssignedAccounts`) and any archived account. The saved list holds the accounts a person *excluded*, so a new account counts automatically. A card balance below zero reduces the number.

**Balance today.** `account_balances.current_balance` includes transactions dated in the future. Balance today = current balance minus transactions dated after today. Those transactions then appear as upcoming items on their own dates.

**Free to spend** = balance today of the counted accounts, plus or minus each counted upcoming item, until the last day of the month.

**Upcoming items**, from today to the end of the month:

| Kind | Source |
|---|---|
| Bills | Active recurring expenses; planned expenses not yet settled; future-dated expenses |
| Planned moves | Recurring transfers and planned items that move money out of, or into, a counted account |
| Expected income | Active recurring income; planned income not yet settled; future-dated income |

- A transfer between two counted accounts changes nothing and is not shown.
- A planned item is settled when its occurrence is `confirmed`, `matched`, `skipped` or `cancelled`, the same rule the forecast uses.
- Occurrence dates follow `next_recurring_occurrence`, including excluded months. Rules past their end date or occurrence limit produce nothing. The current forecast ignores end conditions, so this must be handled here.
- An active rule whose `next_run` has passed is counted today: the money has not moved yet.
- Planned expenses have no destination account and are skipped by `buildPlannedItemForecastContributions`. They must be read separately, or unpaid planned bills would be missed.
- Planned items have a month but no day. **My call:** they are placed on the last day of the month and labelled "sometime this month". Free to spend is the same whichever day they fall on.

**Per day** = free to spend divided by the days left, counting today, rounded down to the euro. Hidden when free to spend is zero or less; the card then says "Over by €X".

**Timeline, past.** Work back from balance today, removing each day's transactions on counted accounts. Split transactions go through `expandTransactionAllocationLegs`. Transactions dated today are part of today's balance.

**The four numbers.** Free to spend (default), left in budgets (limits minus spending in budgeted categories), spent, and daily average (spent divided by days so far). Week covers the last seven days and changes spent, daily average and the chart; the other two are monthly by nature. Which number, week or chart is open is not saved.

**Budget pace** = spending in budgeted categories dated up to today minus the month's limits times the share of the month gone. "Left in budgets" also counts transactions dated later this month, as the Category Budgets screen does. Hidden with no budgets.

**Last month** compares spending up to the same day number, or its last day if shorter.

**Unusually high day (my call):** more than twice the daily average, once the month has seven days.

**Spending** never includes transfers between own accounts, and subtracts reimbursements, the same rules as the budgets.

**Net worth** = bank and cash, savings, goals and investments, minus what is owed on cards. Each account counts once: an account backing a goal counts under Goals only. Investments use the latest recorded value, or money put in when there is none. The monthly change is split into money added and returns. "You" and "Partner" use the account owner; accounts without an owner are "Shared". Accounts hidden from the viewer by today's access rules stay hidden.

**Needs you** is a set of fixed rules, not generated text, so it works with AI switched off. Order: possible duplicates and budgets over their limit; then payments to confirm, missing categories and transfers to link; then ideas, such as moving spare money to savings. Home shows five. Each has one button that opens the existing screen or dialog. It never moves money.

**Dates** use the local calendar day (`getLocalCalendarDate`). **Money** is summed in cents.

**Known limit.** If someone enters the same bill both as a recurring rule and as a planned item, it counts twice, as it does in today's forecast. The list of upcoming items makes this visible.

## Screen

**Look.** Bold blocks of solid colour on the graphite background, no borders, corners up to 36 px. Colours come from the existing theme, plus one new light amber (`#FFE3AE`) for savings, so it can be told apart from pots. Large numbers use Geist semibold with tight spacing instead of Geist Mono. The light theme uses the same layout; its block colours need choosing and a contrast check before building. The new look applies to Home only.

Eight sections: monthly spending, net worth, needs you, budgets, transfers, latest, investments, goals. One column on phones. On web, spending, budgets and transfers take the full width, net worth and needs you share a row, and the last three share a row. Every section opens its full screen.

The spending card has the number, then the pills (safe to spend a day, budget pace, last month), then one bar per day. "Spending" shows days so far, with unusually high days in orange and a dashed average line. "Balance" shows the balance at the end of each day, lighter for the days ahead; a balance below zero draws below the zero line. White is the selected day. Pressing an upcoming item opens Balance on its day. Pressing or dragging the bars, or the arrow keys on web, selects a day. The day's amount appears as text, so nothing depends on colour alone.

Budgets scroll sideways, those over or near the limit first.

Transfers is a large section: the total moved between own accounts this month, then the latest repayment as a chain with the account, amount and date of each step, and how much of the expense is paid back. The chain runs across on web and down on phones. Below it are a suggested link, if any, and the two latest other transfers. Money passing through an intermediary account counts once in the total. With no repayment in progress, only the total and the latest transfers show.

States:

- **Hidden values:** amounts are masked and the bars are not drawn, because their shape would reveal the trend.
- **No everyday accounts, or all excluded:** a short message with a "Customize" button.
- **First load:** placeholders in the shape of each section. A refresh keeps the old numbers visible.
- **Nothing upcoming:** free to spend equals the balance, with "Nothing else counted this month".
- **Data fails to load:** each section with nothing loaded yet shows its own error with a retry, never a partial number. When a later refresh fails, the old numbers and their time stay.
- **Settings fail to load:** defaults are shown and the panel is disabled, so a save cannot overwrite unseen choices.
- **Save fails:** the previous choice returns, with an error message.

Light and dark themes, phone and web, English and Portuguese.

The donut and the five number cards go.

**The total will change.** Today it leaves out everyday accounts and counts investments at money put in. Existing users will see a different total, so the split is shown next to it.

## Storage

New table `dashboard_home_configs`, one row per person. No row means defaults.

| Column | Type | Default |
|---|---|---|
| `profile_id` | uuid, primary key, references `profiles`, delete cascade | |
| `section_order` | text[] not null | the eight section names |
| `hidden_sections` | text[] not null | `'{}'` |
| `show_main_number` | boolean not null | true |
| `show_daily_amount` | boolean not null | true |
| `show_timeline` | boolean not null | true |
| `excluded_account_ids` | uuid[] not null | `'{}'` |
| `count_bills` | boolean not null | true |
| `count_planned_moves` | boolean not null | true |
| `count_expected_income` | boolean not null | false |
| `created_at`, `updated_at` | timestamptz not null | now() |

- Row level security on, one policy: `(select auth.uid()) = profile_id` for reading and writing, role `authenticated`. No access for `anon`.
- `update_updated_at` trigger and explicit grants, as in `20261218151341_account_valuations.sql`.
- The app ignores section names it does not know and adds missing ones at the end, so a new section needs no migration.
- Excluded ids of deleted accounts are harmless: they match nothing.
- Additive migration. It must be applied before the app version that reads it.

## Approaches

**Where to save**

1. **New table with one column per setting (chosen).** Checked by the database, typed in the app, and follows the accounts network pattern.
2. Columns on `dashboard_network_configs`. Rejected: creating a row for Home would save empty lists for the network, which means "show nothing" there.
3. One JSON column. Rejected: easy to extend, but nothing checks its shape.

**Where to calculate**

1. **In the app, as one pure function (chosen).** The data is mostly loaded already, and it is easy to test.
2. Extend the monthly forecast. Rejected: it works in months, ignores end conditions and skips planned bills. Changing it would alter the Accounts and Savings screens.
3. In the database. Rejected: more to maintain, and it conflicts with the plan to encrypt amounts.

## Parts of phase 1

- `supabase/migrations/<timestamp>_dashboard_home_configs.sql` and the generated types.
- Repository, service and hook for the settings, mirroring the `dashboard-network-config` files.
- `src/features/dashboard/free-to-spend.ts`: the pure calculation, returning the number, its parts, the daily balances and the upcoming items. The number and the chart read this one result.
- A query for transactions from the start of the month with no end date. The current one stops at month end.
- The spending card, the page frame and the Customize panel, built from `SelectionShell` and `SelectionOptionRow`. The bars are plain views. No new dependency.

## Tests

- Calculation: future-dated transactions, card debt, splits, transfers inside and across the counted accounts, settled and unsettled planned items, planned expenses, end conditions, excluded months, overdue rules, month end, each "count" setting.
- The last timeline day equals free to spend for every combination of settings.
- Settings: defaults with no row, round trip, failed save.
- Database: a person cannot read or change another person's row.
- Screen: hidden values draw no bars; every section hidden still offers Customize; order and visibility survive a reload.
- Phases 2 to 4 list their own tests in their build plans.
