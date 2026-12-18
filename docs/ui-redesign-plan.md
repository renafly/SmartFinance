# Kintally UI redesign — implementation plan

Status: proposal, not yet implemented. Design source: the "Kintally redesign" canvas (overview, audit, design system, 8 screens): https://claude.ai/artifact/KQ57P3tDN5EMPMJHtRvHTn

Goal: move from a 13-item side drawer and a few very large screens to five places (Home · Activity · ＋ · Wealth · Plan) on one token set, **without changing any business rule, RPC or balance calculation**. This is a presentation-layer change; the only possible schema work is the optional investment-valuation table in Phase 5.

## 0. Ground rules

- Read the Expo v57 docs (https://docs.expo.dev/versions/v57.0.0/) for every Expo API used here before writing code (`expo-router` Tabs / Stack / modal presentation, `expo-font`, `expo-haptics`), per `AGENTS.md`. Nothing below assumes an API signature; each phase names the doc to check.
- Business logic stays where it is. In particular:
  - Dashboard totals keep `excludePotAssignedAccounts` (accounts backing a pot count only under Pots — `src/app/(protected)/index.tsx`).
  - Transfers keep `create_transfer` / `update_completed_transfer` / `delete_completed_transfer` and the `list_transaction_movements` collapse.
  - Statement import keeps `import_statement_batch`, `rollback_import_batch` and the preview statuses in `src/features/transaction-import/preview.ts`.
  - Captures keep `transaction_candidates` and its guards.
- Every user-facing string goes through i18n in **both** `src/locales/en` and `src/locales/pt`.
- No route is deleted in the same PR that replaces it: old paths become `<Redirect>`s for one release so links, notifications and bookmarks keep working.
- Each phase is one or more PRs off `main`, each green on `npm run lint`, type check and unit tests (`docs/testing.md`).

## 1. What exists today (verified in code, 2026-12-17)

| Area | Today | Notes for the redesign |
|---|---|---|
| Navigation | `components/protected-drawer.tsx`, `expo-router/drawer`, 20 protected routes | Becomes a Tabs layout + avatar menu |
| Theme | `theme/colors.ts`: light, dark, blue, ultra; `ThemeProvider` resolves stored choice incl. `system` | Collapse to light + dark |
| Type | `typography.fontFamily = 'System'`, numeric size scale | Add Geist / Geist Mono, tabular figures |
| Transactions | `app/(protected)/transactions.tsx`, 4,179 lines: list, filters, bulk edit, form, transfers, attachments | Split into Activity, detail route, add sheet |
| Dashboard | `app/(protected)/index.tsx`, 1,076 lines: net worth, 3D network, metric cards, wage flow | Home keeps the totals; network + wage flow move to Wealth |
| Import | `import-statement.tsx` + `useStatementImport` (preview, duplicate candidates, `undo` via `rollback_import_batch`) | Re-skin; undo already exists |
| Captures | `notification-inbox.tsx`, `features/notification-capture`, `transaction_candidates` | Becomes Activity's "To review" filter |
| Investments | `investment`/`ppr` account types; Trade Republic statement parser with repositions | **No valuation history** (see Phase 5) |
| Loading | `components/skeleton.tsx` exists; states written per screen | Shared `StateView` |
| Installed | expo 57, expo-router, expo-font, reanimated 4, gesture-handler, react-native-svg, NativeWind 5 preview, React Query, Zustand | **Not installed:** expo-haptics, a font package, a bottom-sheet library |

## 2. Phases

### Phase 1 — Foundations (tokens, type, primitives)

No screen changes yet; everything is used by later phases.

1. **Colors** — `src/theme/colors.ts`: replace the four palettes with `lightColors` / `darkColors` holding the canvas tokens (graphite / paper surfaces, `ink`, and five money signals: income, expense, transfer, invested, saved, each with a `Soft` background). Keep the existing key names where the meaning is unchanged (`background`, `surface`, `text`, `textSecondary`, `border`, `financialPositive`, …) so screens keep compiling; add `financialTransfer`, `financialInvested`, `financialSaved`.
2. **Theme migration** — `ThemeProvider` + theme store: map a stored `'blue'` or `'ultra'` choice to `'dark'` on read; remove those options from Settings. Unit-test the mapping.
3. **Fonts** — load Geist + Geist Mono with `expo-font`. Either add the `@expo-google-fonts/*` packages (verify the families are published) or bundle the OFL `.ttf` files under `assets/fonts`. Add `fontFamily.mono` to `typography.ts`.
4. **`<Amount>`** — one component for every money figure: Geist Mono, `fontVariant: ['tabular-nums']`, sign glyph (＋ / −) plus signal colour, sizes `hero | title | row | meta`, and the existing hide-values / `mask-currency` behaviour. This replaces ad-hoc `formatCurrency` + `Text` pairs.
5. **`<StateView>`** — `loading` (skeleton shaped like its content, built on `skeleton.tsx`), `empty` (title + one action), `error` (message + retry), plus a toast helper for success and Undo.
6. **Haptics** — add `expo-haptics` (new dependency: confirm before installing). Wrap it in `lib/haptics.ts` (`tick`, `success`, `warning`) that respects the platform setting and no-ops on web.
7. **Sheet** — decide between Expo Router modal presentation (`presentation: 'formSheet'`, check v57 docs for detents) and `@gorhom/bottom-sheet`. Prefer the router so the sheet is a real route; only add the library if detents/keyboard handling fall short.

Tests: theme-mapping unit test; `<Amount>` render tests (sign, colour token, masked value); `<StateView>` snapshot per state.

### Phase 2 — Navigation shell

1. New layout `src/app/(protected)/(tabs)/_layout.tsx` with `Tabs` (check v57 `expo-router` Tabs docs): `index` (Home), `activity`, `wealth`, `plan`, plus a centre ＋ button that pushes the add route instead of being a tab.
2. Header avatar opens `(protected)/menu` (a stack screen): household switcher (only when the user has 2+ households), Members & invites, Categories, Tags, Settings, Feedback, and Admin feedback / Diagnostics behind the existing `admin-access` check.
3. Remove the drawer from `(protected)/_layout.tsx`; keep `<Protected>`.
4. Old routes (`/accounts`, `/transactions`, `/transfers`, `/budget`, `/category-budgets`, `/savings`, `/notes`, `/notification-inbox`, `/import-statement`, `/replenishments`) become `<Redirect href=…>` to their new home for one release.
5. Update the ~15 `router.push('/…')` call sites to the new paths.
6. `bug-report-fab.tsx`: render only in internal builds; the menu gets a "Report a problem" entry.

Exit check: every old URL lands on the right screen (web and native), Android back closes the sheet before leaving the tab, and the deep link from an invite (`invite/[token]`) still works.

### Phase 3 — Add sheet (expense · income · transfer · import)

Route: `(protected)/add` presented as a sheet.

1. Extract the create form out of `transactions.tsx` into `features/transactions/components/transaction-sheet/` with no behaviour change first (one PR), then redesign it (second PR).
2. Amount-first keypad; integer-cent state (no float parsing). Type segment changes sign colour and the fields shown.
3. Defaults: last-used account (persist per user in Zustand), today's date, and the category from `useTransactionCategorySuggestion` shown as a "suggested" chip the user can accept or change.
4. "More" reveals the existing advanced pieces unchanged: split (`transaction_splits`), funding allocations, reimbursement, tags, attachment, notes.
5. Transfer tab: from/to account chips with swap; saves through `create_transfer`. Validation stays in `transaction.schema.ts` (from ≠ to, amount > 0).
6. Keep "Create and add another" (`transactions.createAndNew`) as a secondary button.
7. Success: success haptic, toast, sheet closes; React Query invalidations as today. This PR adds the toast's Undo action to `useToast().show` and the success/warning haptics, the first callers of both (PR 2 shipped only the selection tick).

Tests: keypad reducer unit tests (decimal limits, delete, leading zero); schema tests already exist; component test that the transfer tab calls the transfer service.

### Phase 4 — Activity + transaction detail

1. `(tabs)/activity.tsx`: the feed from `list_transaction_movements`, grouped by day with a day total, always-visible search, chip filters (All · To review · Expenses · Income · Transfers) and a filter button with an applied-count badge that opens the existing account/category/date/member filters as a sheet.
2. "To review": pending rows from `transaction_candidates`, shown inline with their suggested category; confirm/dismiss use the existing candidate actions. `notification-inbox.tsx` redirects here with the filter preset.
3. Bulk edit: "Select" button → multi-select mode reusing the existing bulk-categorise logic.
4. `(protected)/activity/[id].tsx` detail route: amount, payee, account, added by, tags, balance after, split breakdown, attachments, then Edit / Duplicate / Delete. Transfers show both legs.
5. Once Activity, detail and the sheet cover every feature, delete the old `transactions.tsx` and `transfers.tsx` bodies (keep the redirects).

Tests: filter-state reducer; day grouping and totals; a feature-parity checklist (every i18n key used by the old screen is used or deliberately dropped).

### Phase 5 — Home and Wealth

**Home** (`(tabs)/index.tsx`): one hero net-position `<Amount>` with month change, a split bar (everyday · savings · pots · invested) built from the **same** `dashboardEligibleAccounts` / pot totals the dashboard computes today (move that logic into `features/dashboard/hooks/useHouseholdPosition.ts` first, unchanged, with unit tests pinning today's numbers), a month card (in / out / left + budget progress from `monthly-budget`), a "N to review" banner, and the 3 latest movements.

**Wealth** (`(tabs)/wealth.tsx`): segments All · Invested · Saved · Everyday; account rows grouped by type and owner (`account-ordering.ts`); `(protected)/accounts/[id].tsx` detail route with balance, a forecast to month end from the existing `useAccountBalanceForecasts`, recent activity, import history (with Undo) and Add / Transfer / Import actions; the 3D network (`accounts-network-3d.tsx`) and wage flow as optional sections.

**Investment performance — open question.** No table stores investment values over time, so "value vs contributed" and period returns can't be drawn from existing data. Options:
- (a) v1 shows balance + net contributions (sum of transfers/repositions into the account) and no chart;
- (b) add an `account_valuations (account_id, as_of, value)` table filled by statement imports (Trade Republic already parses positions) and manual entry, following the `*_enc` column pattern from `docs/e2e-encryption-plan.md`.

Recommendation: ship (a) in this phase and plan (b) separately.

### Phase 6 — Plan

`(tabs)/plan.tsx`: month switcher (`month-switcher.tsx`), "left to spend" card from `monthly-budget`, category budgets with over-limit state (expense colour **and** "over by €X" text), pots/goals grid from `saving-pots`, Notes entry. The `budget`, `category-budgets`, `savings` and `notes` routes become sub-screens or redirects. Replenishments stays reachable from the pot detail.

### Phase 7 — Statement import

Entry from the add sheet ("Import") and from account detail. Keep `useStatementImport`; redesign the review only:
- Summary tiles from the preview `counts`.
- Groups in this order: **Probable duplicate** (unchecked, shows the matched transaction), **Ready** (pre-checked), **Own transfer** / **Reposition** (pre-checked, labelled), and **Exact duplicate** and **Invalid** (collapsed, not importable, reason shown).
- A sticky footer with the net balance effect and "Import N".
- After import, a toast with **Undo** (existing `undo` → `rollback_import_batch`); history stays visible on the account detail.

`ImportPreviewRowItem.tsx` is re-skinned, not rewritten; its unit tests must stay green.

### Phase 8 — Secondary screens and polish

Sign-in and onboarding:
- Add Sign in with Apple on iOS next to Google. Check App Store guideline 4.8, since Google is currently the only option.
- Replace the `GuideModal` screen tours (`features/onboarding/guides.ts`, whose copy still describes the drawer-era UI) with a 3-step first-run setup: household, the account used most or a statement import, and bank notifications. Empty states then do the teaching.

Re-skin with the new primitives: auth (welcome, login, Google callback, invite accept), Settings (theme now Light / Dark / System only), Members, Categories, Tags, Feedback, Admin feedback, Diagnostics. Then a cross-app pass:
- Motion: 160 ms state changes, spring sheets, all off under Reduce Motion (`AccessibilityInfo` / reanimated `useReducedMotion`).
- 44 pt targets, labels on icon buttons, Dynamic Type up to XL without clipping.
- Each screen has loading / empty / error through `StateView`.

The public site (`(public)/`) is out of scope; it already has its own audit (`public-pages-ux-audit.md`).

## 3. Order and PR plan

| # | PR | Depends on | Size |
|---|---|---|---|
| 1 | Tokens + theme migration | — | S |
| 2 | Fonts + `<Amount>` + haptics on `SegmentedControl` (done; no `StateView`: `SkeletonRows` + `EmptyState` already cover loading/empty/error) | 1 | M |
| 3 | Tabs shell and avatar menu (done: the existing dashboard, transactions, accounts and budget screens moved into `(tabs)`, so URLs and links are unchanged and no redirects were needed yet; the ＋ button arrives with the add sheet in PR 5) | 1 | M |
| 4 | Extract transaction form (done, no visual change: `useTransactionCreateForm` + `TransactionCreateDialog` in `features/transactions/components/transaction-sheet/`, pinned by hook tests) | — | M |
| 5 | Add sheet redesign + transfer tab (done: `/add` modal route opened by the centre ＋ tab and every Add button; amount first using the platform number keyboard rather than a custom keypad; last-used account per user; success haptic; Undo on income/expense toasts; the old create dialog is gone) | 2, 3, 4 | L |
| 6 | Activity feed + To review + bulk select (done, smaller than planned: the screen already had day grouping, search, filter chips and Select. Added: type chips above the list, day net totals, a filter count, and a "To review · N" chip that opens the notification inbox rather than confirming captures inline; the duplicate Add buttons are gone) | 2, 3 | M |
| 7 | Transaction detail route; retire old transactions/transfers screens (done, as a deep link: `/transactions/[id]` opens that transaction's existing edit dialog, no separate read-only page; the Transfers components moved to `features/transfers`, `/transfers` stays a redirect. Also fixed links PR 3 broke: hrefs to screens moved into `(tabs)`, including the post-login default, now use `/(protected)/(tabs)/…`) | 5, 6 | M |
| 8 | Extract `useHouseholdPosition` (pinned by tests) (done later as `useDashboardData`, when the network and wage flow moved: Home, the network card and wage flow share it; the pot-exclusion rule stays in one place and is covered by network-config tests) | — | S |
| 9 | Home (done, on the existing dashboard: allocation donut in the money-type colours; a This month card (income, expense, net; transfers excluded); a To review banner; the 3 latest movements linking to their records. The split bar stays investments + savings only, matching the net-worth rule. The 3D network and wage flow later moved to Accounts as `DashboardNetworkCard` and `WageFlowCard`) | 2, 3, 8 | M |
| 10 | Wealth + account detail (done as a deep link: `/accounts/[id]` opens the Accounts screen's existing history + forecast dialog. Not built: the Invested/Saved/Everyday segments and investment contributions, which wait on the valuation decision) | 2, 3 | M |
| 11 | Plan (done, minimal: the budget screen links to category budgets, savings & pots, and notes; no merged Plan screen) | 2, 3 | S |
| 12 | Import review re-skin (done: rows grouped by status, possible duplicates first; the inline Undo after import is kept) | 5, 10 | S |
| 13 | Secondary screens + a11y/motion pass (motion: already met, every animation respects Reduce Motion; the new tokens already restyle the secondary screens. Not built: Sign in with Apple (needs Apple Developer + Supabase provider setup) and the first-run setup replacing the guide tours) | all | L |

PRs 1, 4 and 8 can start in parallel. After PR 3, PRs 6, 9, 10 and 11 touch separate files and can run in parallel.

## 4. Risks

- **Silent money regressions** when moving dashboard math: mitigated by PR 8 (extract first, pin current outputs with tests, then redesign).
- **Feature loss while splitting `transactions.tsx`** (attachments, reimbursements, allocations, bulk edit, "create and new"): mitigated by the extract-first PR and the parity checklist.
- **Web vs native sheet behaviour** (`date-picker-field.web.tsx` shows web already diverges): test the add sheet on web, iOS and Android before PR 5 merges.
- **Theme removal** may surprise users of blue/ultra: show a one-time note in Settings.
- **NativeWind 5 is a preview release**: keep new primitives on `StyleSheet` + theme tokens like the current screens, don't spread NativeWind further.

## 5. Open questions

1. Investment history: option (a) or (b) in Phase 5?
2. OK to add `expo-haptics` and a font package (or bundled font files)?
3. Should the 3D accounts network stay at all, or be retired once Wealth ships?
4. Is the bug-report FAB needed in production builds?
5. Is Sign in with Apple in scope for the next iOS release? It needs an Apple Developer capability and Supabase auth provider setup.
