# Demo Account Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A "Try the demo" button on the homepage opens one shared demo account, filled with sample data, where anything can be created and one "Reset demo" button restores the original data.

**Architecture:** The demo is a normal Supabase user in its own household, so every screen and RLS policy works unchanged. An edge function, `demo-session`, signs visitors in without any password reaching the app. A database function, `reset_demo_account()`, deletes and rebuilds the demo household in one transaction.

**Tech Stack:** Expo 57 / React Native Web, Supabase (Postgres 17, Auth, Deno edge functions), React Query, i18next, Jest + RNTL, Playwright.

**Spec:** The user's request: "i need a demo account that i can check, create stuff and with a easy reset button. The login button for this should exist in the homepage". No separate spec exists; the decisions below fill the gaps.

## Decisions to review

1. **One shared account.** Everyone who opens the demo sees and changes the same data, and a reset affects all of them. A private copy per visitor would need clean-up jobs and changes to the invite-only rule.
2. **The button is public.** Anyone who visits the homepage can use it. The demo user cannot see other households.
3. **Reset is manual only.** Sample dates are relative to the day of the reset, so data ages until someone presses the button.
4. **Blocked in the demo**, because these reach real people, cost money or store files: household invitations, feedback and bug reports, AI features, file uploads.
5. **Demo amounts start visible.** Normal accounts still start hidden.

## Global Constraints

- Start from `origin/main` (`9cb98a7` or later) in a new worktree, branch `feat/demo-account`. PRs 62 and 63 are already merged.
- Demo email: `demo@kintally.invalid`. `.invalid` can never receive mail, so nobody can take the account over by email.
- Demo household id: `de300000-0000-4000-8000-000000000001`, the same after every reset, so other open sessions keep working.
- The repository is public: no password, key or personal data in any file.
- Never create, edit or delete anything in the hosted Supabase project while developing. Use the local stack (`supabase_db_Kintally`) and intercepted data in the browser.
- Do not change balance or money calculations or any existing RLS policy. Never edit an existing migration.
- Texts go in both `src/locales/en/common.json` and `src/locales/pt/common.json`. Keep each file's line endings (many use CRLF).
- Read the Expo 57 docs before changing Expo-related code.
- Local commits are covered by approval of this plan. Pushing, opening a PR, `supabase db push`, deploying functions and merging each need the user's explicit yes. A merge to `main` also starts an Android production build.

## Review Focus

- Two visitors press the button at the same moment: both get in. Each new sign-in link cancels the previous one; in a local test, 5 parallel attempts gave 1 success and 4 `otp_expired`. (Task 2)
- One visitor signs out: the others stay signed in. The default sign-out ends every session of the user. (Task 3)
- A real user who is already signed in presses the demo button: they are asked first, not silently signed out. (Task 4)
- A visitor deletes the demo household or creates a second one: the next sign-in or reset still gives one clean household. (Tasks 1 and 2)
- A Portuguese visitor opens the demo: the interface stays in Portuguese and their theme is unchanged. (Task 3)

## File Structure

| File | Responsibility |
| --- | --- |
| `supabase/migrations/20261226100000_demo_account.sql` | Allowlist entry, `demo_user_id()`, `reset_demo_account()`, write blocks |
| `supabase/tests/database/demo_account.sql` | Database tests |
| `supabase/functions/demo-session/index.ts`, `supabase/config.toml` | Passwordless sign-in |
| `src/features/auth/access.ts`, `src/services/AuthService.ts`, `src/providers/AuthProvider.tsx` | Recognise the demo user, sign in and out |
| `src/features/demo/` (`use-open-demo.ts`, `use-reset-demo.ts`, `components/demo-button.tsx`, `components/demo-bar.tsx`) | Demo UI |
| `landing-screen.web.tsx`, `google-login-screen.tsx`, `protected-navigation.tsx`, `settings.tsx`, `members.tsx`, `bug-report-fab.tsx` | Places that show or hide demo UI |

---

### Task 1: Database reset and restrictions

**Files:** Create the migration and `supabase/tests/database/demo_account.sql`. Modify `src/types/database.types.ts` (add the two functions).

**Interfaces — Produces:**
- `public.demo_user_id() returns uuid`: `stable security definer`, looks up `auth.users` by the demo email (not `profiles.email`, which users can edit). Executable by `authenticated` and `service_role`.
- `public.reset_demo_account() returns uuid`: `security definer`, returns the household id. Executable by `authenticated` only. Raises `demo_only` (42501) unless `auth.uid() = demo_user_id()`.
- Blocked writes raise `demo_not_available` (42501).

- [ ] **Step 1: Write the failing test.** One `begin … rollback` block in the style of `dashboard_home_configs.sql`, creating the demo user and an ordinary user. Assert:
  - As the ordinary user, `reset_demo_account()` raises `demo_only`. As `anon`, permission is denied.
  - After a reset: exactly 1 visible household with the fixed id, 5 accounts, 1 pot; no transaction dated after today; every non-transfer transaction has a category.
  - After adding a second household via `create_household`, a transfer recurring rule, a transaction split, a planned item, a tag, a note and a reimbursement, then resetting again: same household id and the same account, transaction and pot counts as the first reset.
  - After `delete_household` on the demo household, reset still succeeds.
  - A household and transaction owned by the ordinary user are unchanged by the resets.
  - As the demo user, inserts into `household_invitations`, `user_ai_settings` and `storage.objects`, a `household_members` row for the other user, and `submit_app_feedback(...)` are all rejected. As the ordinary user, an invitation and a storage upload for their own transaction still succeed.

- [ ] **Step 2: Run it and see it fail.**
  `docker exec -i supabase_db_Kintally psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/database/demo_account.sql`
  Expected: `function public.reset_demo_account() does not exist`.

- [ ] **Step 3: Write the migration.**
  - Insert the demo email into `auth_access_allowlist`.
  - Write blocks: one trigger function `block_demo_account_write()`, `before insert or update` on `household_invitations`, `app_feedback`, `user_ai_settings` (compare `new.user_id`, since the edge function writes as service role) and `household_members` (only when `new.user_id` is not the demo user). Plus one **restrictive** insert policy on `storage.objects`: `auth.uid() is distinct from public.demo_user_id()`.
  - Reset, in this order. The order is required: a plain `delete from households` fails, because the category-delete trigger touches transactions whose account is already gone. Verified on the local database.

```sql
perform pg_advisory_xact_lock(hashtext('reset_demo_account'));
select coalesce(array_agg(id), '{}') into v_ids
  from public.households where owner_id = v_demo or id = c_household;
-- delete "where household_id = any(v_ids)" from, in order:
--   replenishment_allocations, transfer_routings, transaction_reimbursements,
--   transactions, transaction_import_batches, transaction_rules,
--   recurring_transactions, recurring_expenses, income_sources, planned_items,
--   monthly_budget_runs, budget_configs, saving_pots
delete from public.households where id = any(v_ids);
-- rows keyed by the user rather than the household:
--   household_members, dashboard_home_configs, dashboard_network_configs,
--   app_notifications, push_devices, web_push_subscriptions
delete from public.audit_logs where profile_id = v_demo or household_id = any(v_ids);
```

  - Then restore the profile (`email` = demo email, `full_name` 'Demo', `locale` 'en', `theme` 'system', `preferred_currency` 'EUR', `onboarding_guides` '{}'), create the household 'Demo household' with the demo user as accepted owner, and make it the default. The insert trigger creates the categories.
  - Then insert the sample data below. "Today" is the date in Europe/Lisbon. Monthly rows cover the current month and the 3 before it, skip any date after today, and are stored at midnight UTC.

| Sample data | Values |
| --- | --- |
| Accounts (type, opening balance) | Main account (bank, 1800), Cash (cash, 60), Emergency fund (savings, 4500), Holiday fund (savings, 400), Index fund (investment, 6200) |
| Pot | Summer holiday, target 2400, linked to Holiday fund (a pot's balance is its account's balance) |
| Income, day 1 | Salary 2450 → `Salary` |
| Fixed expenses | Rent 850 day 2 → `Rent & Mortgage`; Metro pass 40 day 3 → `Public Transport`; Electricity 64.20 day 5 → `Electricity`; Internet 34.99 day 6 → `Internet & TV`; Film streaming 12.99 day 8 → `Streaming & Subscriptions` |
| Everyday expenses | Supermarket 62.40, 71.15, 58.90, 80.25 on days 4, 11, 18, 25 → `Supermarket`; Dinner out 38.50 day 13 and 46.00 day 22 → `Restaurants`; Coffee 6.80 day 16, from Cash → `Coffee & Snacks` |
| Transfers, day 2, from Main account | 300 to Holiday fund, 150 to Index fund |
| Category budgets, from the first of the 4 months | Groceries 320, Food & Dining 120 |
| Monthly Budget plan, from the current month | Inflow Salary 2450 → Main account; outflow Rent 850 from Main account; outflow Holiday savings 300 from Main account → Holiday fund |
| Recurring, monthly, next run on the next such day after today | Internet 34.99 (day 6, `bill`), Film streaming 12.99 (day 8, `subscription`) |

  Call `create_transfer` with all 12 arguments by name; shorter calls are ambiguous between its three versions.

- [ ] **Step 4: Apply locally and pass.** `supabase migration up --local`, then the Step 2 command. Expected: ends with `ROLLBACK`, no error. Also run `npm run test:supabase` with the local URL and key.
- [ ] **Step 5: Commit** `feat(demo): add demo household reset and write restrictions`.

### Task 2: `demo-session` edge function

**Files:** Create `supabase/functions/demo-session/index.ts`. Modify `supabase/config.toml`: `[functions.demo-session] verify_jwt = false` (visitors have no session yet).

**Interfaces**
- Consumes: `reset_demo_account()`, `corsHeaders(req, methods)` from `_shared/cors.ts`.
- Produces: `POST demo-session`, no body → `200 { access_token, refresh_token }`; `405 method_not_allowed`; `503 demo_unavailable`.

- [ ] **Step 1: Implement.** With the service-role client: `auth.admin.createUser({ email, email_confirm: true })`, treating `email_exists` as success. Then up to 5 attempts, waiting a random 50–250 ms between them: `auth.admin.generateLink({ type: 'magiclink', email })` followed by `verifyOtp({ token_hash, type: 'email' })` on a fresh anon client (it sends no email). Retry only on `otp_expired`. With the new session, if `households` returns no active row, call `reset_demo_account()`. Log only the error code, never tokens.
- [ ] **Step 2: Check against the local stack.** `supabase functions serve demo-session`, then a throwaway script that sends 5 requests at once. Expected: 5 × 200; each token reads exactly one household; `GET` returns 405. Then sign in, call `delete_household`, and request again: one household is back.
- [ ] **Step 3: Remove the local demo user** through the local admin API and confirm none is left.
- [ ] **Step 4: Commit** `feat(demo): sign visitors in to the demo without a password`.

### Task 3: Demo user in the app's authentication

**Files:** Modify `access.ts`, `AuthService.ts`, `AuthProvider.tsx`. Tests: `src/features/auth/access.unit.test.ts`, `src/services/AuthService.unit.test.ts`, `src/providers/AuthProvider.unit.test.tsx` (all new).

**Interfaces — Produces:**
- `DEMO_EMAIL: 'demo@kintally.invalid'`, also added to `AUTH_ACCESS_ALLOWLIST`
- `isDemoEmail(email: string | null | undefined): boolean`
- `AuthService.signInAsDemo(): Promise<void>`: invokes `demo-session`, then `supabase.auth.setSession`; throws on any error
- `useAuth().isDemo: boolean`

- [ ] **Step 1: Write failing tests.**
  - `isDemoEmail(' Demo@Kintally.invalid ')` is true; for `null` and a real allowlisted address, false.
  - `signInAsDemo` passes both returned tokens to `setSession`, and rejects without calling it when the function fails.
  - Demo `logout()` calls `signOut({ scope: 'local' })`; a normal `logout()` calls `signOut()` as today.
  - With a demo profile of locale `en` and theme `system`, a stored `pt` / `dark` preference is unchanged; a normal profile still applies its own.
  - After `SIGNED_IN`, `hideValues` is false for the demo and true for others.
- [ ] **Step 2: Run** `npx jest src/features/auth src/services src/providers`. Expected: the new tests fail.
- [ ] **Step 3: Implement** in the three files.
- [ ] **Step 4: Run again.** Expected: all pass. `npx tsc --noEmit` exits 0.
- [ ] **Step 5: Commit** `feat(demo): recognise the demo user`.

### Task 4: Demo buttons on the homepage and login screen

**Files:** Create `use-open-demo.ts` and `components/demo-button.tsx` with `demo-button.unit.test.tsx`. Modify `landing-screen.web.tsx`, `google-login-screen.tsx`, both locale files, `test/e2e/web-smoke.spec.ts`.

**Interfaces**
- Consumes: `AuthService.signInAsDemo()`, `useAuth()`, `useDialog()`.
- Produces: `useOpenDemo(): { openDemo: () => Promise<void>; isOpening: boolean }`, `<DemoButton />`.

Texts under a new top-level `demo` key:

| Key | English | Portuguese |
| --- | --- | --- |
| `try` | Try the demo | Experimentar a demonstração |
| `opening` | Opening the demo… | A abrir a demonstração… |
| `errorTitle` | The demo didn't open | A demonstração não abriu |
| `errorMessage` | Check your connection and try again. | Verifique a ligação e tente novamente. |
| `switchTitle` | Leave your account? | Sair da sua conta? |
| `switchMessage` | Opening the demo signs you out on this device. Your data stays safe. | Abrir a demonstração termina a sua sessão neste dispositivo. Os seus dados ficam guardados. |

- [ ] **Step 1: Write failing tests.** Pressing signs in and then calls `router.replace('/(protected)/(tabs)')`. While opening, the button is disabled, reads `demo.opening`, and a second press does nothing. Failure shows the error dialog and does not navigate. With a real session, the switch dialog comes first and cancelling does nothing. With a demo session, it navigates without a new sign-in.
- [ ] **Step 2: Run** `npx jest src/features/demo`. Expected: fail.
- [ ] **Step 3: Implement.** Secondary button style, `minHeight: 44`. On the homepage it sits in `styles.heroActions` between "Start for free" and "Explore features"; on the login screen, under the Google and Apple buttons. The app version opens on the login screen, so this is its homepage button.
- [ ] **Step 4: Add the browser test.** On `/`, on both Playwright projects, `getByRole('button', { name: /try the demo|experimentar a demonstra/i })` is visible, and pressing it sends one `POST` to `/functions/v1/demo-session`.
- [ ] **Step 5: Run** Jest for the feature, then `npx expo export --platform web` and `npx playwright test --workers=1`. Expected: all pass.
- [ ] **Step 6: Commit** `feat(demo): open the demo from the homepage`.

### Task 5: Reset button and hidden features

**Files:** Create `use-reset-demo.ts` and `components/demo-bar.tsx` with `demo-bar.unit.test.tsx`. Modify `protected-navigation.tsx` (and its test), `settings.tsx`, `members.tsx`, `bug-report-fab.tsx`, both locale files.

**Interfaces**
- Consumes: `useAuth().isDemo`, `refreshSession()`, `reset_demo_account()`.
- Produces: `useResetDemo(): { resetDemo: () => Promise<void>; isResetting: boolean }`, `<DemoBar />` (renders `null` outside the demo).

| Key | English | Portuguese |
| --- | --- | --- |
| `bar` | Demo account, shared with other visitors | Conta de demonstração, partilhada com outros visitantes |
| `reset` | Reset demo | Repor demonstração |
| `resetting` | Resetting… | A repor… |
| `resetTitle` | Reset the demo? | Repor a demonstração? |
| `resetMessage` | Everything created in the demo is deleted, for all visitors, and the sample data comes back. | Tudo o que foi criado na demonstração é eliminado, para todos os visitantes, e os dados de exemplo voltam. |
| `resetDone` | Sample data restored | Dados de exemplo repostos |
| `resetError` | The demo wasn't reset. Try again. | A demonstração não foi reposta. Tente novamente. |

- [ ] **Step 1: Write failing tests.** The bar is absent for a normal user. Cancelling the dialog does not call the database. Confirming calls `reset_demo_account` once, then `refreshSession`, goes to `/(protected)/(tabs)` (an open detail page may no longer exist) and shows `demo.resetDone`. Failure shows `demo.resetError` and stays on the page. In the demo, these are hidden: the Settings AI group, the feedback rows in Settings and the menu, the bug-report button, and the Members invite section. All still show for a normal user.
- [ ] **Step 2: Run** the affected Jest files. Expected: the new tests fail.
- [ ] **Step 3: Implement.** Mount the bar once in `ProtectedStackLayout`, under the `Stack`, so it shows on every signed-in screen. It takes the bottom safe-area inset itself; wrap the `Stack` in a `SafeAreaInsetsContext.Provider` with `bottom: 0` only while in the demo, so the tab bar does not add the inset twice. The existing global mutation handler already refreshes every query after a successful mutation.
- [ ] **Step 4: Run** the affected Jest files. Expected: pass.
- [ ] **Step 5: Commit** `feat(demo): reset the demo from any screen`.

### Task 6: Full check and release

- [ ] **Step 1: Automated checks.** `npx tsc --noEmit`, `npm run typecheck:test`, `npm run lint`, full Jest in 3 shards, web export, Playwright. Expected: no failures and no new lint errors.
- [ ] **Step 2: Use it for real against the local stack**, at 1440 px and 390 px, English and Portuguese: open the demo from the homepage; check Home, Accounts, Transactions, Monthly Budget and Savings; confirm rent and salary are not counted twice between the plan and the transactions; create an account and a movement; reset; confirm both are gone. Save screenshots.
- [ ] **Step 3: Document** the deployment steps below in `docs/release-checklist.md`, and commit.
- [ ] **Step 4: Release, asking the user before each action**, in this order so the button never appears before it works:
  1. `npx supabase db push --dry-run`, show the list, then `npx supabase db push`.
  2. `npx supabase functions deploy demo-session --no-verify-jwt`; confirm `ALLOWED_APP_ORIGINS` or `SITE_URL` includes the website address, and that "Secure email change" is on in Supabase Auth.
  3. Push the branch and open the PR.
  4. Merge, which starts the Android production build.
  5. On the live site: open the demo, create a movement, reset.
