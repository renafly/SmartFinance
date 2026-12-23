# Transaction intelligence & replenishment: architecture discovery and plan

Status: **implemented on branch `feat/replenishment-flow`; external provider operations remain to complete.**
Date: 2026-12-18 · Branch inspected: `feat/ui-design-pass-2` @ `f0d273a`

Legend: **[V]** verified in the repo (file:line). **[L]** verified against the live Supabase project. **[I]** inferred from code, not run. **[R]** recommendation.

**Live database check (2026-12-18) [L]**
- Project: `jzkgqutbzcgboxloltbr`, eu-central-1, Postgres 17.
- The applied migrations match the repo, plus one more: `20261218151341_account_valuations`. It comes from commit `b16d328` on `origin/main`, and local `main` has not pulled it yet.
- Extensions: pgcrypto, supabase_vault, pg_net, pg_cron.
- Data: 4 households, 8 confirmed replenishment runs, 54 re-pointed transactions, 116 transfer legs.

### Decisions taken (2026-12-18)

| # | Decision |
|---|---|
| Q1 | Supabase access is granted and the live schema has been checked. |
| Q2 | **(c)** The new transfer-link model replaces the re-point runs. You will reset existing replenishment history after the change, so no data migration or coexistence logic is needed. |
| Q3 | AI is **off until the user consents**. |
| Q4 | When a personal (BYOK) key fails, show an **error; never fall back** to the shared key. |
| Q5 / Q8 | **Groq**, model **`openai/gpt-oss-120b`**. A Groq account and key exist. Config: `AI_PROVIDER=groq`, `AI_MODEL=openai/gpt-oss-120b`, `GROQ_API_KEY` (Supabase Edge secret only; never in the repo or the app). Mistral and Anthropic stay possible later behind the same abstraction (§10). |
| Q6 | Provider data processing terms are acceptable, subject to the chosen provider's own terms (§10). |

---

## 0. Findings you should read first

1. **Security hole (fix it before anything else, whatever happens to this plan).** All three overloads of `public.create_transfer` are `SECURITY DEFINER`, granted to `authenticated`, and check neither `auth.uid()` nor household membership. `p_household_id`, the account ids and `p_created_by` all come from the caller **[V]** `supabase/migrations/20261001000002_baseline_functions.sql:2426,2472,2535`; grants at `20261001000007_baseline_grants.sql:344-364`. `transactions.account_id` has a single-column FK, not one scoped to the household **[V]** `20261001000004_baseline_constraints_indexes.sql`. Result: any signed-in user who knows (or guesses) a household id and an account id can insert transaction rows into another household, with a forged `created_by` **[I]**. **[L]** The live database confirms all three overloads are `SECURITY DEFINER`, executable by `authenticated`, and contain no membership or `auth.uid()` check. The exploit itself has not been executed. One small migration fixes it: add an `is_household_member` check, check that both accounts belong to the household, and force `created_by := auth.uid()`.
2. **Today's "replenishment" is a different concept from the one this spec describes.** Confirming a run **re-points the expense's own funding** (`transactions.account_id`, or `transaction_allocations`) from the account that paid it to the source account. It **creates no transfer and links no real transfer** **[V]** `20261007000100_replenishment_net_of_reimbursements.sql:332-548`. The spec wants real transfers (A→B→C) linked to the expenses they repay. That is a *link* model, not a *re-point* model. The two cannot apply to the same expense without counting the money twice (§4.4).
3. **Notifications and statements never create transfers today.** ActivoBank "Enviou / Recebeu transferência" become a plain expense or income. Statement `own_transfer` rows are imported as plain income with no counterpart leg **[V]** `src/features/transaction-import/statements/preview.ts:136`, `src/features/notification-capture/parsers/activobank.ts`. Replenishment detection needs transfers to exist first, so this gap blocks it.
4. **There is no AI code anywhere** (no LLM provider) **[V]**. Titles, notes and amounts are **plaintext** in Postgres today. The `*_enc` E2E columns are scaffolding only **[V]** `20261001000001_baseline_tables.sql:99-103`, `src/features/security/services/e2e-migration.service.ts`. Once E2E ships, server-side code can no longer read descriptions. The AI design below therefore sends data from the client and never reads `transactions` on the server.

---

## 1. Current architecture map

```
Android NotificationListener (Kotlin)            Statement PDF
 modules/kintally-notification-capture            src/app/(protected)/import-statement.tsx
   CaptureFilter → CaptureStore (JSONL, ≤2000)       │
   → WorkManager (30 s) → HeadlessJS                 ▼
        │                                         Edge Fn extract-pdf-text (JWT, unpdf, no storage)
        ▼                                            │
 src/features/notification-capture                   ▼
   parsers/{activobank,trade-republic,mbway}.ts   src/features/transaction-import/statements/trade-republic.ts
   sync.ts → upsert transaction_candidates          (balance-chain validated)
        │                                            │
        ▼                                            ▼
 candidates.ts buildInboxGroups ──────┐   statements/preview.ts buildStatementPreview
   (account mapping, rules, history   │      (history suggestion, own_transfer)
    suggestion)                        ▼
                    transaction-import/preview.ts classifyImportCandidates   ← shared dedupe
                    statements/repositions.ts (match replenishment runs)
                                       │
                                       ▼
                    transaction_import_batches + RPC import_statement_batch  ← single write path
                    RPC rollback_import_batch (undo)
                                       │
                                       ▼
                    transactions (income|expense; transfer = 2 legs sharing transfer_group_id)
                      ├─ transaction_allocations (split funding)
                      ├─ transaction_reimbursements (third-party payback)
                      └─ replenishment_runs / _sources / _transactions (re-point model)
                                       │
                                       ▼
          list_transaction_movements / summarize_transaction_movements / account_balances view
                                       │
                                       ▼
   UI: (tabs)/transactions.tsx (3107 lines: list + edit dialog), replenishments.tsx (wizard/history),
       notification-inbox.tsx, settings.tsx, dashboard (accounts-network-3d), insights (WageFlowChart)
```

Client layering **[V]**: `src/repositories/*.repository.ts` (`BaseRepository`, returns `{data,error}`) → feature service singleton (throws) → TanStack hooks in `features/*/hooks`. Cache invalidation is centralised in `src/lib/query-invalidation.ts:44` (`invalidateHouseholdData`, 37 key prefixes). Zustand stores: `privacyStore` (value masking), `preferencesStore`, `themeStore`.

### Key files

| Area | Files |
|---|---|
| Replenishment wizard | `src/features/replenishments/wizard/ReplenishmentWizard.tsx` (steps: accounts → transactions → sources → distribution), `algorithm/{settlement,manual-allocation,money,overrides}.ts`, `edit-sources.ts`, `history/` |
| Replenishment data | `src/repositories/replenishments.repository.ts` (`saveDraft` is **not atomic**: delete + reinsert of child rows) |
| Transfers | `src/features/transfers/services/transfer.service.ts`, `src/repositories/transactions.repository.ts:250-600` |
| Transactions UI | `src/app/(protected)/(tabs)/transactions.tsx`; `transactions/[id].tsx` only redirects to `?edit=id`; create sheet in `src/features/transactions/components/transaction-sheet/` |
| Rules / suggestions | `src/features/transactions/automation/rules.ts`, `category-suggestions/scoring.ts` (token Jaccard) |
| Notification capture | `src/features/notification-capture/{sync,candidates,background,registry,store}.ts`, `hooks/useNotificationInbox.ts`, `src/app/(protected)/notification-inbox.tsx` |
| Statement import | `src/features/transaction-import/{preview.ts,statements/*,hooks/useStatementImport.ts}`, `src/repositories/transaction-import.repository.ts` |
| Charts | `react-native-svg` 15.15; `src/features/financial-insights/components/insight-charts.tsx:144-334` (`WageFlowChart`, Sankey ribbons); `src/features/dashboard/components/accounts-network-3d.tsx` |
| Settings | `src/app/(protected)/settings.tsx` (`SettingsGroup`/`SettingsRow`, no Privacy/AI section) |
| DB tests | `supabase/tests/database/*.sql`: plain `do $$ … raise exception $$` scripts, **not pgTAP**, no runner. `npm run test:supabase` runs a JS RLS contract test |

---

## 2. Existing replenishment functionality: assessment

**What it does [V]**
- A run has a status (`draft | confirmed | cancelled`), a `total_amount`, and child rows in `replenishment_run_sources` (account or pot) and `replenishment_run_transactions` (covered units, `new_sources jsonb`).
- `confirm_replenishment_run` (SECURITY DEFINER, `20261007000100:111-587`):
  - checks membership, the preview snapshot and the total;
  - **refuses a transaction already covered by another confirmed run** (`:201-219`);
  - requires every unit to be covered by **exactly** its replenishable amount (amount − reimbursed share, via `replenishable_units`);
  - then rewrites `account_id`/`pot_id` or allocations, and snapshots `original_*`.
- `update_replenishment_run_sources` re-points a confirmed run. The total stays fixed, and the UI allows one account per unit.

**Scenarios A–I against today**

| Scenario | Supported? |
|---|---|
| A Direct | Yes, but as a re-point, not a linked transfer |
| B Multiple sources | Yes, within one run |
| C Intermediary routing | **No.** Only the original and new source are recorded |
| D Multiple routing paths | **No** |
| E Partial (€200 now, €300 later) | **No.** Exact-sum rule plus the one-run-per-transaction guard |
| F One transfer → many expenses | **No.** No transfer row is ever linked |
| G Many transfers → one expense | Only as several sources in one run |
| H Partial + combined | **No** |
| I Excess | Rejected (`sum_mismatch`). No guided handling |

**Technical debt found**
- No cancel or undo for runs (the `cancelled` status is unused).
- `saveDraft` is not atomic.
- Re-pointing rewrites historical balances retroactively **[I]**.
- If the user also records the real bank transfer, the source account is debited twice, and nothing links or prevents it **[I]**.
- `monthly_summary` / `monthly_category_spending` do not filter transfer legs **[V]** `20261001000003_baseline_views.sql:85-100`. The UI appears to use `summarize_transaction_movements` instead **[I]**.
- The import-batch RLS INSERT/UPDATE policies compare `a.household_id = a.household_id`, which is always true **[V]** `20261001000006_baseline_rls_policies.sql:187-189,391-393`. Low impact, because a composite FK covers it.
- The stale comment in `transactions.tsx:246-253` still describes the legacy transfer-leg model.

---

## 3. Lifecycles

### 3.1 Notification (current, verified)

1. **Receive.** `CaptureListenerService` gets the notification. `CaptureFilter.decide`: allowlisted package, not ongoing, not group summary. In-memory dedupe of the last 200 (`key|when|title|text`), lost on process restart.
2. **Store.** `CaptureStore` appends JSONL, deduped on `key|postedAt`.
3. **Sync.** WorkManager waits 30 s (so the MB WAY and bank notifications batch together), then starts HeadlessJS `runCaptureSync`. The same sync also runs in the foreground.
4. **Parse** on the client with per-bank regex. MB WAY is `enrichOnly`: it merges the merchant into the bank row when direction and cents match within 2 minutes. **Raw text never leaves the phone.**
5. **Upload.** Upsert into `transaction_candidates`, `ignoreDuplicates` on `(household, created_by, capture_id)`. The log entry is removed only after a successful upload.
6. **Account.** `notification_account_mappings` lookup `package#last4`, then `package` (private to each person).
7. **Classify** in `buildInboxGroups`:
   - category: reviewer override › `transaction_rules` › high-confidence history suggestion;
   - duplicates: `classifyImportCandidates` (fingerprint, exact, reposition, probable = same account, cents and type ±3 days);
   - **no transfer detection.**
8. **Confirm.** Batch row → `import_statement_batch` → client marks candidates `imported` (not atomic with the import) → tags applied afterwards. Undo calls `rollback_import_batch`.

**Proposed insertion points [R]**
- **(a) Transfer pairing** runs after step 7, deterministically (§7).
- **(b) AI enrichment** runs only for rows that are still generic or uncategorised after step 7 (§5), and is asynchronous: the inbox renders at once and suggestions appear when they arrive.
- **(c) Replenishment suggestion** runs after a row becomes an inbound transfer leg, at confirm time or later (§7).

### 3.2 Statement import (current, verified)

1. `extract-pdf-text` (Edge Function) extracts positioned text.
2. The Trade Republic parser runs with a balance-chain check (`balance_mismatch` aborts the import).
3. Preview: history-based categories only (**rules not applied**, an inconsistency), fingerprint v1, `own_transfer` when the title contains the account holder's name.
4. `import_statement_batch` is idempotent, rejects fingerprints already present, and imports `Comércio` rows as transfer pairs to the chosen investment account.
5. `rollback_import_batch` refuses when any imported row was edited or is referenced by a replenishment, allocation, reimbursement, split, tag, attachment or match.

**Reuse [R]**
- The new link tables join `rollback_import_batch`'s "referenced" list, so undo stays safe.
- `own_transfer` rows get the same "pair as transfer" action as notifications.
- `repositions.ts` (cents ±7 days against runs) becomes the deterministic seed for replenishment suggestions.

---

## 4. Proposed replenishment data model

### 4.1 Principle

**Links, not money.** The real money movement is already recorded by the transfer legs, which are ordinary `transactions` rows. Replenishment becomes a set of **annotations** that state which inbound transfer leg repays which expense, and how much. Annotations never change balances, never create income, and never touch the original expense. This satisfies the financial rules in §4 of the spec by construction. The only new invariants are on the amounts of the links.

### 4.2 Why the existing schema cannot hold this

- `replenishment_run_*` links an expense to **accounts**, not to transfer rows, and its exact-sum and one-run-only rules forbid partial replenishment and multiple runs.
- Relaxing those rules would break the re-point semantics that `confirm_replenishment_run` relies on.
- `transaction_allocations` describes **who paid** for an expense; reusing it would change balances.
- `transaction_reimbursements` models a third party and auto-creates *income*, which is exactly what the spec forbids for transfers.
- Nothing links one transfer to another (routing).

### 4.3 New tables (3 for money, 4 for intelligence)

```mermaid
erDiagram
    accounts ||--o{ transactions : "account_id"
    transactions ||--o| transactions : "transfer_group_id (2 legs)"
    transactions ||--o{ replenishment_allocations : "inbound_leg_id (transfer income leg)"
    transactions ||--o{ replenishment_allocations : "expense_id"
    transactions ||--o{ transfer_routings : "inbound_leg_id (money arrives at hub)"
    transactions ||--o{ transfer_routings : "outbound_leg_id (money leaves hub)"
    transactions ||--o{ transaction_suggestions : "transaction_id"
    transaction_candidates ||--o{ transaction_suggestions : "candidate_id"
    households ||--o{ replenishment_allocations : ""
    households ||--o{ transfer_routings : ""
    profiles ||--|| user_ai_settings : "user_id"
    user_ai_settings ||--o| user_ai_credentials : "user_id (service-role only)"
    profiles ||--o{ ai_usage_daily : "user_id"

    replenishment_allocations {
        uuid id PK
        uuid household_id FK
        uuid inbound_leg_id FK "income leg of a transfer"
        uuid expense_id FK "type=expense, not a transfer leg"
        uuid expense_account_id "the funding account of the expense unit"
        numeric amount "numeric(14,2) > 0"
        text origin "manual|rule|suggestion_accepted"
        uuid created_by
        timestamptz created_at
    }
    transfer_routings {
        uuid id PK
        uuid household_id FK
        uuid inbound_leg_id FK "income leg into hub account H"
        uuid outbound_leg_id FK "expense leg out of H, same account"
        numeric amount
        text origin
        uuid created_by
    }
    transaction_suggestions {
        uuid id PK
        uuid household_id FK
        uuid transaction_id FK "nullable, XOR candidate_id"
        uuid candidate_id FK
        text kind "category|merchant|description|transfer_pair|replenishment|type"
        jsonb payload "validated by kind"
        text confidence "high|possible|unrelated"
        text origin "rule|history|deterministic|ai"
        text model "nullable"
        int prompt_version
        text status "pending|accepted|rejected|superseded"
        uuid decided_by
        timestamptz decided_at
    }
    user_ai_settings {
        uuid user_id PK
        bool ai_enabled
        text mode "shared|byok"
        text key_last4
        text key_status "none|valid|invalid|revoked"
        timestamptz consent_at
        int consent_version
    }
    user_ai_credentials {
        uuid user_id PK
        uuid vault_secret_id "vault.secrets id"
    }
    ai_usage_daily {
        uuid user_id PK
        date day PK
        int requests
        int input_tokens
        int output_tokens
    }
```

Plus one column: `transactions.bank_description text null` holds the immutable original bank text once a description is changed by an accepted suggestion. Until then, `title` *is* the bank text, as it is today. `transaction_candidates` already stores the parsed title, so it needs no column.

| Table | Purpose | Why existing tables can't |
|---|---|---|
| `replenishment_allocations` | "€200 of transfer leg T repays expense E (on account X)". Covers scenarios A, B, E, F, G, H | See §4.2 |
| `transfer_routings` | "€300 of the money that arrived in hub H via leg T1 left again via leg T2". Covers C and D | No transfer-to-transfer link exists |
| `transaction_suggestions` | One store for every rule, history, deterministic and AI suggestion, with provenance and the user's decision | Candidates hold only the current category override. Nothing stores provenance, rejections or confidence |
| `user_ai_settings` | Per-user AI mode and consent. RLS `user_id = auth.uid()` (copy of `user_keypairs`) | `profiles` is readable by every household member **[V]** `rls_policies.sql:484` |
| `user_ai_credentials` | Pointer to the Vault secret. **RLS on, no policies** → service role only | Keeps the secret off any client-readable row |
| `ai_usage_daily` | Quotas and observability for the shared key (counts only, no content) | None exists |

**Source, intermediary and destination accounts are derived, not stored.** They are the `account_id` of the legs. Storing them again would create a second source of truth.

### 4.4 Invariants (enforced in SQL, authoritative)

Let `out(T)` be the sum of allocations and routings drawing on inbound leg T, `in(E)` the sum of allocations into expense unit E, and `R(E)` its replenishable amount (existing `replenishable_units`: amount minus reimbursed share).

1. `out(T) ≤ T.amount`: a transfer is never over-allocated, so the same euro is never used twice.
2. `in(E) ≤ R(E)`: an expense is never over-replenished. Excess (scenario I) stays **unallocated on the transfer**, and the UI asks what to do with it (§8). Nothing is created silently.
3. For routing, `out(T_hub_out) ≤ T_hub_out.amount` and the allocation-and-routing total drawn from the inbound hub leg ≤ its amount. Inbound and outbound legs must sit on the same account.
4. An allocation's `inbound_leg.account_id` must equal `expense_account_id`. The money has to arrive where the expense was paid. This is checked against the expense's `account_id` or its `transaction_allocations` row.
5. Legs must be real transfer legs (`transfer_group_id` not null, correct `type`). Expenses must not be transfer legs. Everything must be in one household (composite FKs on `(id, household_id)`, which already exist as unique indexes).
6. **Re-point runs retired (Q2 = c).** New runs can no longer be confirmed: `confirm_replenishment_run` and `update_replenishment_run_sources` raise `replenishment_runs_retired`, and the wizard UI is removed. That makes it impossible for a run and links to cover the same expense, so no mutual-exclusion logic is needed. `R(E)` is simply `replenishable_units`.
7. Graph cycles are impossible: each routing goes from an earlier inbound leg to an outbound leg on the same account, and the walk is bounded by time and depth.

**Enforcement**
- Writes go only through a `save_replenishment_links(p_inbound_leg_id, p_allocations jsonb, p_routings jsonb)` RPC. It is SECURITY INVOKER, `search_path=''`, and replaces the full set for that leg. It locks the leg and the affected expense rows `FOR UPDATE`, validates 1–6, and writes.
- A DEFERRABLE constraint trigger re-checks 1–3 as a backstop, using the same pattern as `enforce_transaction_allocations_integrity`.
- RLS uses `is_household_member(household_id, auth.uid())`, the standard pattern.

**Lifecycle edges**
- **Delete a transfer or expense:** FK `ON DELETE CASCADE` removes its links, and the audit trigger records it. `delete_completed_transfer` should return the count of links it removed, so the UI can warn before deleting.
- **Edit amounts:** `update_completed_transfer` and the expense edit path refuse an amount below the linked total (error `replenishment_links_exceed_amount`). The user unlinks first.
- **Reversal:** a reversal is a new opposite transaction. The links on the original stay as they were, the user unlinks them manually, and a suggestion "this looks like a reversal of X" is offered.
- **Import undo:** add both link tables to the "referenced" list in `rollback_import_batch`. It refuses, as it already does for runs.

### 4.5 Scenario walkthrough

| | Rows |
|---|---|
| A | T(Savings→Exp) income leg → 1 allocation to E |
| B | T1(SavA→Exp), T2(SavB→Exp) → 2 allocations to E |
| C | T1(Sav→Cur) in-leg → routing → T2(Cur→Exp) out-leg; T2 in-leg → allocation to E |
| D | B + C combined; several routings into one hub out-leg |
| E | Allocation €200 now, a second allocation from a later transfer €300; `in(E)` progresses 40% → 100% |
| F | One leg T → 3 allocations (200/150/150); `out(T)=500` |
| G | Several legs → one E |
| H | Mix of the above; invariants are per leg and per expense, so combinations need no special case |
| I | T €600 → E outstanding €500: the allocation is capped at 500 and €100 stays unallocated. The UI offers: leave it unallocated / allocate it to another expense |

---

## 5. Transaction enrichment (AI) design

**Shared, not per feature.** One Edge Function, `transaction-intelligence`, takes a batch of minimal items and a list of tasks, and returns suggestions validated against a schema. Every feature (inbox, statement preview, edit dialog, replenishment suggestions) goes through it.

**Deterministic first.** The order is:
1. user override;
2. `transaction_rules`, which statement import should also start applying, fixing the inconsistency in §3.2;
3. `merchant_aliases`;
4. history scoring.

AI is called only for items still generic (`genericTitle`), uncategorised, or of ambiguous type after those. **A manual correction writes a `transaction_rules`/`merchant_aliases` row (after the user opts in with "Always do this") or a `rejected` suggestion. The cache key includes the user's rejections, so the same suggestion is not offered again.**

**Payload (minimal), as built since prompt version 2 (2026-12-22; version 3 adds the marks for frequent categories).** The app sends the function, for each row: id, masked description, direction and the tasks wanted. Groq gets less than that:
- one line per transaction, `number|direction|tasks|description`. No ids, amounts, dates or account types;
- before them, the categories as `number|name`, each parent once with its sub-categories below it as `number|- name`, only for the directions in the batch. The function reads them from the database; the app no longer sends them. They come first because Groq only caches an identical prefix;
- a category ends in ` *` when the user filed at least 5 transactions in it in the last 12 months. Only visible transactions count, and transfers do not. Past transactions themselves are never sent;
- the reply is `{n, category, description, confidence}` with the short numbers, mapped back to ids in the function.

Never sent: account names, numbers or IBANs, phone numbers, emails, notes, attachments, user identity, and transfers to or from people. A transfer is recognised by bank wording (`isPrivateTransfer`): a name without any transfer wording is not caught. Generic titles ("Pagamento") are not asked for a category.

**Asking again.** A stored suggestion is returned without a new request until the user rejects it; a rejected kind is never asked again for that transaction. An empty answer is cached for 1 day, a real one for 30.

**Structured output.** The JSON Schema is enforced by the provider (Groq strict `json_schema` on `openai/gpt-oss-120b`; see §10). Whatever the provider guarantees, the response is then **re-validated with zod in the function**:
- the category id must exist in the household's list and match the direction;
- `transfer` cannot carry an income or expense category;
- the description is at most 60 characters with no new numbers.

Anything invalid is dropped, not repaired. Outputs are stored as `transaction_suggestions` rows with `origin='ai'`, the model and the prompt version.

**Description enrichment.** `MB WAY PAG* 48392 LISBOA` becomes a suggestion `{description:"Restaurant payment", merchant:null, merchant_certainty:"low"}`. The UI shows it as a suggestion labelled "AI". On accept, `bank_description := title` (only if null), then `title := suggestion`. The original is always kept, and the "Original bank text" row appears in the detail view.

**Categories.** The AI only picks an existing id and never creates one. Transfers are never categorised as income or expense. The `account` category type stays with transfers, as today.

---

## 6. AI provider and privacy architecture

```
App (client)                         Edge Fn transaction-intelligence               Provider (AI_PROVIDER)
 builds minimal payload  ─JWT─▶  1 getUser() (pattern of extract-pdf-text)
                                 2 load user_ai_settings (RLS client)
                                     disabled/no consent → 403 ai_disabled
                                 3 key: byok → service-role read of vault secret
                                        shared → Deno.env GROQ_API_KEY
                                 4 quota: ai_usage_daily (service role, shared only)
                                 5 cache lookup (household-scoped hash)
                                 6 provider.complete(schema, messages) ─────────▶  Groq /openai/v1/chat/completions
                                 7 zod validate → suggestions[]           ◀───────
                                 8 usage += counts; log {fn, model, n, latency, status} only
```

- **Provider abstraction.** `supabase/functions/_shared/ai/provider.ts` defines `interface AiProvider { complete({schema, system, user, model}) → {json, usage} }`, with `groq.ts` as the only adapter for now (plain `fetch`, no dependency), selected by `AI_PROVIDER` and `AI_MODEL`. Another provider later means adding one file. Business logic depends only on the task schemas. **[R]** This is the only new abstraction; it is justified by the BYOK and other-provider requirement. A local or on-device model can come later as a client-side provider, with the same schemas in `src/features/transaction-intelligence/schemas.ts`, shared by copying into `_shared` as is already done for other code.
- **Mode A, shared.** The key is the Supabase Edge secret `GROQ_API_KEY`. It is set only with `supabase secrets set` (or in the dashboard), is never in the repo, an `.env` that ships with the app, or an `EXPO_PUBLIC_*` variable, and never reaches the client. **[V]** The repo's `.env` is tracked by git (`.gitignore` only covers `.env*.local`) and today holds only public `EXPO_PUBLIC_*` client values. A server key put there would be committed, so it must never go in that file. Per-user daily caps come from env (`AI_SHARED_DAILY_REQUESTS`, `AI_SHARED_DAILY_TOKENS`), plus a global circuit breaker after N consecutive 429/5xx responses.
- **Mode B, BYOK.** Edge Fn `ai-credentials` (POST set / DELETE):
  1. validates the key with `GET https://api.groq.com/openai/v1/models`. A BYOK key is a Groq key;
  2. stores it with `vault.create_secret` (or `vault.update_secret`) through a SECURITY DEFINER SQL function **revoked from `authenticated`** and executable only by `service_role`;
  3. saves `key_last4` and `key_status`.

  The key is never returned. Delete removes the Vault secret and sets `mode='shared'`. A 401 from the provider at call time sets `key_status='invalid'` and the call returns `byok_invalid`; **it does not silently fall back to the shared key** (Q4). Vault is already used for server secrets **[V]** `baseline_functions.sql:2894-2956`. A household member cannot read the key: `user_ai_credentials` has no RLS policies, `vault.decrypted_secrets` is not exposed, and the function checks `auth.uid()`.
- **Mode C, disabled.** The function refuses, and the client never calls it (the hook checks settings first). Every deterministic path keeps working, because AI only ever adds `transaction_suggestions` rows.
- **Auth.** API key only, for both candidate providers. There is no third-party OAuth for end users.

### Settings → Privacy & AI (new section in `settings.tsx`)
- Toggle "Smart suggestions (AI)". **Off until the user has consented** (Q3, decided).
- Segmented control: "Kintally AI" / "My own API key" (labelled with the configured provider's name).
- Key row: status (none / connected ••••1234 / invalid), Replace, Disconnect.
- Usage today (requests, from `ai_usage_daily`).
- "What is sent": a short list plus a link to the privacy page (`docs/privacy`).

**Consent sheet (shown when AI is first turned on, and again when `consent_version` changes):**
- what is sent (the masked description, amount, date, direction, category names);
- why (descriptions, categories, transfer hints);
- whose key is used;
- that Groq processes it in the US, under its terms;
- that nothing is sent automatically while AI is off.

Store `consent_at` and `consent_version`.

---

## 7. Notification intelligence and detection algorithm

The whole algorithm is deterministic. AI can only add evidence or a description, it never decides.

1. **Dedupe.** Unchanged: the existing fingerprints and `classifyImportCandidates`. Out-of-order and delayed notifications are already handled by the ±3-day probable match plus `capture_id` uniqueness.
2. **Own-account transfer pairing (new, client-side, in `transaction-import/preview.ts`, so both import paths share it).** A candidate C on own account A (direction d) pairs with an existing or batch row X on a different own account B when all of these hold:
   - X has the opposite direction;
   - same cents;
   - |Δdate| ≤ 3 days;
   - X is not already a transfer leg.

   Outcomes:
   - **High:** exactly one such X, and (a title keyword such as "transferência", MB WAY "para/de" plus the holder's name, or an `own_transfer` flag) or a matching `transaction_rules` row. Pre-ticked as "Transfer A→B".
   - **Possible:** several X, or no keyword.
   - **No counterpart:** offer "Transfer to/from…" with an account picker, which creates the missing leg. When the counterpart's notification arrives later, it hits the existing probable-duplicate path against that leg, so no duplicate is created.

   Confirming uses a new RPC, `pair_transactions_as_transfer(expense_id, income_id)` (sets a shared `transfer_group_id`, clears categories, validates the household and accounts), or `import_statement_batch` extended with an optional `counterpart_account_id` per row. Both reuse the existing two-leg model; **no second transfer system.**
3. **Replenishment candidates** for an inbound leg T on account X. Open expenses on X with `outstanding = R(E) − in(E) > 0`, within a configurable window (default 60 days before T). Scoring, deterministic:

   | Signal | Points |
   |---|---|
   | T.amount equals one expense's outstanding | +3 |
   | equals the sum of a small subset (≤4) of outstanding expenses (bounded subset-sum, in cents) | +2 |
   | source account type is savings / the user's usual replenishment source (seen in past links or runs) | +1 |
   | title references the expense or its category (rule, alias, or AI hint) | +1 |
   | another candidate has the same score | −2 |

   Classes:
   - **High:** score ≥ 4 and unique.
   - **Possible:** score 2–3, or ties.
   - **Unrelated:** score ≤ 1, or the sender is not an own account (incoming from an external person is income, never a replenishment).

   The AI can add at most +1 (a semantic hint) and **can never lift a suggestion to High on its own.**
4. **Allocation proposal.** Greedy over the selected expenses, oldest first, each capped at its outstanding. Reuses the integer-cents helpers in `replenishments/algorithm/money.ts`. Any remainder becomes "unallocated", which is the excess prompt for scenario I.
5. **Nothing is confirmed automatically.** High is pre-selected but still needs a tap. Every confirmed link is written by `save_replenishment_links`.

| Difficult case | Handling |
|---|---|
| Duplicate notification | `capture_id` unique, native and fingerprint dedupe (existing) |
| Out of order / delayed | Pairing and matching run against persisted rows, not arrival order. ±3-day pairing and 60-day window |
| Missing counterpart | Create the counterpart leg with the pick-account action. The later notification becomes a probable duplicate |
| Similar amounts | Ties lower the score to Possible, so the user picks |
| Reversal | Opposite-direction, same-amount row on the same account within 7 days is flagged "possible reversal". The user unlinks |

---

## 8. Replenishment flow UI ("spider")

**Rendering.** `react-native-svg`, extending the Sankey ribbon code of `WageFlowChart` (`insight-charts.tsx:144-334`) into a layered DAG. No new dependency. Columns from left to right:

```
Sources            Hubs                 Destination        Expense(s)
[Savings A] ─€300─▶┐
                   ├▶ [Current] ─€500─▶ [Expense acct] ─€500─▶ (Holiday €500 ✓ 100%)
[Savings B] ─€200─▶┘
```

- Ribbon width is proportional to the amount.
- Unallocated transfer money is drawn as a grey stub labelled "€100 unallocated".
- Outstanding expense money is drawn as a dashed stub "€200 outstanding".
- Built by walking `transfer_routings` back from the allocations, with depth ≤ 6.

**Data.** One read RPC, `get_replenishment_graph(p_expense_id | p_inbound_leg_id)`, SECURITY INVOKER. It returns nodes (accounts, legs, expenses) and edges with amounts, so the client never reconstructs the graph from many queries.

**Entry points (no duplicated rows in lists)**
- Expense row: a small progress chip "Replenished 60%", which replaces today's "originally from X" text when links exist.
- Transfer row: a chip "Repays 3 expenses · €50 left".
- Edit dialog: a "Replenishment" section with a progress bar, the list of links, "View flow", "Link transfer…" and "Edit".
- Route `src/app/(protected)/replenishment-flow.tsx?expense=…|transfer=…` shows the flow, with the link editor in a modal using the existing `dialog-backdrop`.

**Interactions.**
- Tap an account node to open the filtered Activity list.
- Tap a ribbon to open the transfer details.
- Tap an expense to see all its sources.
- Long-press or edit to change an amount (validated live with the §4.4 rules on the client, authoritative on the server).
- "Add link" and "Remove link".

**Flows**

```
Inbox/Import confirm → [Transfer detected?] → "Looks like it repays: Holiday €500 (High)" → [Confirm] → links saved
Expense detail → Replenishment section → [Link transfer…] → pick inbound transfer → amount (capped) → save
Transfer detail → "€600 received, €500 can repay Holiday" → [Allocate] → €100 left → [Leave unallocated | Allocate to…]
```

**The existing wizard is removed (Q2 = c).** The "Replenishments" menu entry (`src/app/(protected)/replenishments.tsx`) is repointed to a list of open replenishments: expenses with outstanding > 0 and transfers with unallocated money, each opening the flow screen. `src/features/replenishments/wizard/*`, `edit-sources.ts` and the run history UI are deleted once the reset (§11, step R) has run. `algorithm/money.ts` (integer-cents helpers) is kept and reused.

---

## 9. Security and RLS assessment

- **New tables:**
  - household-scoped ones use the standard `is_household_member` policy, with composite FKs `(id, household_id)`;
  - `user_ai_settings` uses `user_id = auth.uid()`;
  - `user_ai_credentials` has RLS enabled and no policy;
  - `ai_usage_daily` is select-own and written only by the service role.
- **Edge Functions:**
  - `getUser()` on every call (as in `extract-pdf-text`), origin allowlist, and a payload size cap (e.g. 50 items, 200 characters each).
  - The service-role client is used only for the Vault read and the usage upsert.
  - Logs carry `{user_hash, model, items, latency_ms, status, error_code}`. No descriptions, amounts or keys. Provider error bodies are not logged verbatim.
- **Prompt injection.** A bank description is data. The system prompt says so, the output is schema-constrained, ids are re-validated, and the AI result is never acted on without the user. The impact is therefore bounded to a bad suggestion.
- **Not weakened:** no existing policy changes. **Fix separately:**
  - `create_transfer` (§0.1);
  - the tautological import-batch policies.
- **E2E compatibility.** The server never reads `transactions` for AI; the client sends the payload, so this keeps working once descriptions are encrypted. Residual risk: the shared key is spent by whatever the client sends. That is bounded by per-user caps and size limits.

---

## 10. Cost and performance

### Provider choice (Groq dropped, Q5)

Sources were fetched on 2026-12-18. **Disclosure: this plan was written by Claude, an Anthropic model, and Anthropic is one of the options below. Weigh the recommendation with that in mind.**

| | **Claude Haiku 5.5** (Anthropic) | **Mistral Small 4** (Mistral AI, France) | Groq gpt-oss-20b (reference only) |
|---|---|---|---|
| Model id | `claude-haiku-5-5` | `mistral-small-2603` / `mistral-small-latest` | `openai/gpt-oss-20b` |
| Price in / out per 1M tokens | **$0.10 / $0.50** (prompts ≤100K) | $0.15 / $0.60 | $0.17 / $0.36 |
| Schema-constrained output | **Yes, guaranteed** (`output_config.format` JSON schema; `client.messages.parse()` in the SDK) | "Structured Outputs" is listed. Whether a strict schema is enforced was **not confirmed** in the fetched pages | Yes (strict) |
| Where inference runs | `global` (default) or `us` (1.1x price). **No EU option** | Not stated in the fetched pages. Mistral is an EU company | US |
| Retention / training | Zero Data Retention is available for eligible orgs (by arrangement). API data is not used for training by default **[I, not re-checked on this fetch]** | Free Studio plan **may train on your data** (opt-out available). Pay-as-you-go can opt out | Not retained by default; ZDR toggle |
| Account | Claude Console (separate from claude.ai) | Mistral Studio | (no account available) |
| SDK in a Deno Edge Function | Official `@anthropic-ai/sdk` (via `npm:`) | HTTP `fetch` or `@mistralai/mistralai` | n/a |

**Decided: Groq, `openai/gpt-oss-120b`** (Q5/Q8). The table above is kept for reference if the provider ever changes.
- `gpt-oss-120b` supports strict JSON-schema output on Groq (`response_format: {type: "json_schema", json_schema: {strict: true, ...}}`). Strict mode needs every property in `required` and `additionalProperties: false` on every object. Streaming and tool use are not available together with it. Price: $0.33 in / $0.71 out per 1M tokens.
- **[R]** Keep `AI_MODEL` configurable. `openai/gpt-oss-20b` (about half the price, also strict) is a fallback to test if limits or cost bite.
- Adapter: `supabase/functions/_shared/ai/groq.ts`, plain `fetch` to `https://api.groq.com/openai/v1/chat/completions` with `Authorization: Bearer ${GROQ_API_KEY}`. No new dependency.
- **Estimate (gpt-oss-120b):** a batch of 20 items, about 300 tokens of categories, about 40 tokens per item in and about 40 out (plus reasoning tokens), comes to roughly 1.1k in + 1.2k out. That is about **$0.0012 per batch, or about $0.00006 per transaction**. A heavy user with 300 AI-eligible transactions a month costs about 2 cents. Cost is not the constraint.
- **Rate limits are.** Groq's docs page lists 10 RPM / 100 RPD / 8K TPM / 200K TPD for gpt-oss on the base plan, while the models page shows much higher numbers. **Before Phase 4, read the actual limits for your org in the Groq console (Settings → Limits).** At 100 requests a day, batching (20 items per call) and the cache are mandatory, not optional.
- **Controls:**
  - only AI-eligible rows are sent;
  - batches are sent from the inbox or import preview;
  - household-scoped cache keyed on `sha256(prompt version | model | normalised description | direction | tasks | hash of that direction's categories)`: no amount or date, so a repeated merchant is a hit;
  - an in-flight dedupe key;
  - per-user daily caps on the shared key;
  - 20 rows per request, one request at a time; on a 429 the app waits for Groq's `retry-after` (up to 60 s, twice), then keeps what it has and shows "suggestions unavailable";
  - `reasoning_effort: low`, a 30 s timeout, and a log line with counts, tokens and error codes only.
- **Latency.** Calls are asynchronous and never block confirmation.
- **Data retention (Groq "Your data" page).**
  - Inputs and outputs are not retained by default, but may be logged for up to 30 days for reliability or abuse investigation.
  - **Turn on Zero Data Retention in Groq → Settings → Data Controls** for the shared org. This disables batch processing, which this feature doesn't use.
  - Data is stored in US GCP.
  - Groq's pages don't say whether API data is used for training. You accepted Groq's terms (Q6), but name Groq and US processing in the privacy page and the consent text.

---

## 11. Migration strategy (smallest safe path)

All changes are additive, with a migration per phase and no data backfill. The tests use the repo's existing style: `supabase/tests/database/*.sql` scripts plus Jest unit tests for the client algorithms.

1. `M0` `create_transfer` authorisation fix (independent and urgent).
2. `R` **Reset of re-point history (Q2 = c). This is a one-off, destructive data operation on production and needs your explicit go-ahead before it runs.** Deleting `replenishment_runs` alone is **not** enough: today **[L]** 54 expenses have `account_id`/`pot_id` (or `transaction_allocations`) pointing at the *source* account, not the account that paid. Deleting only the runs would leave those balances wrong forever. The reset must therefore, in one transaction, per affected expense:
   - restore `account_id`/`pot_id` from `original_*`;
   - delete the `transaction_allocations` rows that a run created (`replenishment_run_id` not null), and set `is_split=false` where only the reverted original remains;
   - clear `original_*` and `replenishment_run_id`;
   - delete `replenishment_run_transactions`, `replenishment_run_sources` and `replenishment_runs`.

   Before running it: take a `pg_dump` of the affected tables, run the script on a Supabase branch first, and check that `account_balances` before and after differ only by the re-pointed amounts moving back. Legacy runs that created transfer legs keep their legs (they are real transfers); only their run rows are removed.
3. `M1` `replenishment_allocations`, `transfer_routings`, constraint trigger, `save_replenishment_links`, `get_replenishment_graph`. It also extends `rollback_import_batch` and `update_completed_transfer` with the link guards, and turns `confirm_replenishment_run` / `update_replenishment_run_sources` into refusals (`replenishment_runs_retired`). **This is the smallest step that delivers scenarios A–I, manually, with no AI.**
4. `M5` (cleanup, after R and once the app no longer calls them): drop the run tables, the run RPCs, and the `transactions.replenishment_run_id` / `transaction_allocations.replenishment_run_id` columns. `original_*` stays, because statement dedupe (`import_statement_batch:99-107`) and `getOriginalSourceLabel` read it.
3. `M2` `pair_transactions_as_transfer` (+ optional `counterpart_account_id` on `import_statement_batch`).
4. `M3` `transaction_suggestions` + `transactions.bank_description`.
5. `M4` `user_ai_settings`, `user_ai_credentials`, `ai_usage_daily`, Vault helper functions.

Rollback: every new table can be dropped without touching existing data, and the guards added to existing RPCs are pure refusals. `R` can only be rolled back from the dump taken before it.

Statement-import knock-on: `repositions.ts` matches income to runs (±7 days). With runs gone, that matching returns nothing; it is replaced by the deterministic replenishment suggestion in §7.3 (Phase 3). `listRepositionRuns` is deleted in M5.

---

## 12. Testing strategy

| Area | Cases | Where |
|---|---|---|
| Replenishment | A–I; over-allocating a leg; over-replenishing an expense; the same leg allocated twice in concurrent calls (lock); allocation to the wrong account; transfer-leg-as-expense rejected; delete transfer/expense cascades; edit transfer amount below linked amount refused; import undo refused with links; retired run RPCs refuse; reset script restores balances (before and after diff on a branch); routing on a different account rejected | `supabase/tests/database/replenishment_links.sql`; Jest for the proposal and graph builders |
| Notifications | duplicate, out of order, delayed, missing counterpart then later arrival (becomes a probable duplicate, not a new row), similar amounts (ties → Possible), external incoming → Unrelated, reversal flag | Jest on `preview.ts`/`candidates.ts` pairing and scoring |
| AI | valid enrichment; invalid JSON; unknown category id; transfer given an income category; provider 5xx/timeout/429/refusal; shared key missing; BYOK invalid/revoked → `byok_invalid` with no fallback; AI disabled → 403 and no fetch; reject → not re-suggested; manual correction becomes a rule | Deno tests for the Edge Fn with a mocked provider; Jest for hooks |
| Security | member B cannot select `user_ai_settings`/`user_ai_credentials` of A; key never present in any response; RLS on new tables; Edge Fn rejects a missing or other user's JWT; log lines have no description or key; `create_transfer` cross-household call refused | SQL scripts + `test/supabase` RLS contract list |
| Regression | transaction create/edit, transfers, balances (`account_balances` unchanged by links), statement import, dedupe, import undo, dashboard totals, Replenishments menu entry opens the new list | existing Jest, SQL and Playwright suites |

---

## 13. Phased implementation plan

Status as of 2026-12-21.

| Phase | Content | Complexity | Status |
|---|---|---|---|
| 0 | `create_transfer` fix + test | S | ✅ Done (#39, in production) |
| 1 | Reset `R` (with your approval, branch first) + link model (M1), RPCs, SQL tests; manual "Link transfer" UI in the edit dialog; list chips; wizard removed, menu entry repointed | L | ✅ Done (#40, in production) |
| 2 | Transfer pairing for notifications and statements (M2) + counterpart creation; rules applied in statement preview | M | ✅ Done (#40, in production) |
| 3 | Deterministic replenishment suggestions + `transaction_suggestions` (M3) + suggestion UI in inbox and import | M | ✅ Done (#40, in production) |
| 4 | AI settings, consent, BYOK, Edge Fns `transaction-intelligence` and `ai-credentials`, provider adapter (M4) | L | ✅ Implemented (provider key setup remains external) |
| 5 | AI enrichment and categorisation wired into inbox, import and edit dialog | M | ✅ Implemented |
| 6 | Spider flow screen (built client-side from the household links; no graph RPC was needed) | M–L | ✅ Done (#41). An expense's picture starts at the salary since 2026-12-23 |
| 6b | Salary-to-spending traceability (§16): routing suggestions (one-to-many), Monthly Budget creates routings, income as a routing source (M6), month view, budget check for categorised transfers | M–L | ✅ Implemented; branch validation remaining |
| 7 | Hardening: performance, security review, full regression; cleanup migration M5 | M | ✅ M5 and SQL fixtures implemented; production review remains |

Phases 0–3 deliver every financial requirement **without AI.**

---

## 14. Answers to the final review questions

1. **Can the existing model represent multiple sources and routing accounts?** Multiple sources, yes, inside a re-point run. Routing accounts, no: nothing links one transfer to another. Hence `transfer_routings`.
2. **Can one transfer replenish multiple expenses?** Not today, because no transfer is ever linked. With `replenishment_allocations`, yes, with `out(T) ≤ amount`.
3. **Can one expense receive multiple partial replenishments?** Not today (exact-sum rule plus the one-run guard). With the new tables, yes, with `in(E) ≤ R(E)`.
4. **How do allocations prevent double counting?** Links never move money: balances come only from the legs. The SQL invariants (§4.4) are enforced under row locks plus a deferred trigger. Re-point runs are reverted by the reset (`R`) and retired, so no expense is both re-pointed and linked.
5. **How does notification matching avoid duplicate transactions?** It reuses the existing fingerprints, `capture_id` uniqueness and probable-duplicate matching. Pairing *links* existing rows instead of creating new ones, and a later counterpart notification matches the leg already created.
6. **How do statement imports interact with replenishment?** Same pairing and suggestion step at preview. Import undo refuses while links exist, the same as it does for runs today.
7. **How do manual corrections override AI?** User override › rules/aliases › history › AI. Rejections are stored and suppress the suggestion. "Always do this" creates a rule. AI never writes to `transactions`.
8. **How are personal API keys stored and isolated?** Supabase Vault secret, with a pointer row in `user_ai_credentials` (RLS on, no policies). Written and read only through service-role functions after `getUser()`. Only `key_last4` and status are client-visible, and only to the owner.
9. **How is shared AI usage controlled?** Server-only key, per-user daily caps in `ai_usage_daily`, batching, cache, eligibility filter, circuit breaker, and ZDR on the org.
10. **What happens when the AI provider is unavailable?** The call returns a typed error, the UI shows "suggestions unavailable", and deterministic suggestions and all financial flows carry on unchanged.
11. **Can the system operate fully without AI?** Yes. Phases 0–3 contain no AI, and AI only adds suggestion rows.
12. **What is the smallest safe migration path?** M0, then the reset `R` (branch first, with a dump), then M1 (two additive tables, one write RPC, guards on existing RPCs, run RPCs retired). That alone delivers A–I manually.

---

## 15. Risks, assumptions, open questions

**Risks**
- `transactions.tsx` is 3,107 lines; adding the replenishment section there raises regression risk. **[R]** Put it in a new component under `src/features/replenishments/components/`.
- The reset `R` is a destructive change to production data. If it reverts the 54 re-pointed expenses incompletely, balances are corrupted. Mitigations: dump first, run on a branch, compare balances before and after.
- The Groq rate limits for your org are unknown, and the docs pages disagree (§10).
- Data is processed in the US (Groq).
- A Groq key was pasted into a chat transcript on 2026-12-18. It must be rotated before it is used anywhere.
- Prompt injection, limited to the quality of suggestions.
- Subset-sum must stay bounded (≤ 4 items, ≤ 30 candidates).

**Assumptions**
- The live database matches the migrations plus `account_valuations` (verified [L]). Work branches from an up-to-date `origin/main`.
- Transfers stay as two legs.
- EUR only (a different currency is already `invalid` in the inbox).
- Android-only notification capture.

**Decided:** Q1–Q6 (see the table at the top).

**Still open**
- **Q7** Should a fix for `create_transfer` (§0.1) ship now, independently of this plan? (Recommended: yes. The hole is confirmed in the live database.)
- **Q9** You do this yourself: rotate the Groq key, then run `supabase secrets set GROQ_API_KEY=<new key>` (plus `AI_PROVIDER=groq`, `AI_MODEL=openai/gpt-oss-120b`), turn on ZDR, and read the org's rate limits. It's only needed before Phase 4.
- **Q10** Go-ahead for the reset `R` against production, after it has been run on a Supabase branch first.

---

## 16. Salary-to-spending traceability (added 2026-12-21)

**Scenario.** Salary arrives in ActivoBank. It is distributed: ActivoBank → Revolut (hub) → Revolut Pots, Trade Republic, Trading 212. During the month an expense is paid with the Trade Republic card, and it is repaid with ActivoBank → Revolut → Trade Republic. Goal: follow the money from the salary until it is spent, saved or invested, without distorting balances, expenses or budgets. A variant: one larger transfer (ActivoBank → Revolut €2,000) is split by the Monthly Budget into several Pots (€500 + €1,000 + €200 + €300); those four are shares of the €2,000, not four sources.

**What already works** (Phases 0–3 and 6):
- **Internal transfers** are two legs sharing `transfer_group_id`, not income or expense, once both sides are paired. Pairing happens at import and in the inbox (Phase 2), or via "Make this a transfer". An unpaired "Enviou transferência" still counts as an expense.
- **Categories** live on the expense, so category budgets work whichever account or card paid.
- **Multi-hop repayment:**
  - an allocation from the Revolut → Trade Republic arrival to the expense;
  - plus a routing from the ActivoBank → Revolut arrival to the Revolut → Trade Republic departure;
  - the Money flow screen then shows ActivoBank → Revolut → Trade Republic → expense, up to 6 hops.
- **Partial and multiple repayments**, capped by the §4.4 invariants. Links never move money, so nothing is counted twice.
- **Pots** appear in the chain only if each Revolut Pot exists as its own account. This is user setup, not code.

**Gaps and changes**

| # | Gap | Change | Size |
|---|---|---|---|
| G1 | Routings are manual: suggestions (§7, Phase 3) only propose allocations. | Suggest routings deterministically: an incoming leg on an account, followed within N days (default 3) by an outgoing transfer from the same account. Same `transaction_suggestions` table, `kind = 'routing'`, same high/possible scoring (exact amount, subset, usual chain, date proximity). **One-to-many:** reuse the Phase 3 subset search (2–4 legs) so €2,000 in, then €500 + €1,000 + €200 + €300 out to pots within N days, is proposed as one suggestion. It runs from inbound legs that still have money left, so statement import order doesn't matter. Never saved without the user. | M |
| G2 | A chain stops at an account (ActivoBank), not at the salary. `transfer_routings.inbound_leg_id` must be the income leg of a transfer. | **M6**: allow the routing's inbound side to be any non-transfer income (salary) on the same account as the outbound leg. `save_replenishment_links` keeps every cap: the money routed out of an income can't exceed its amount, and the guard trigger also covers that income row. Database tests: over-routing, wrong account, wrong household, income that is a reimbursement. | M |
| G3 | There is no single picture of the month: salary → hub → Pots, investments and spending. Wage Flow shows category buckets, not the account chain. | A "month view": pick an income (default: the latest salary), reuse `buildTransferFlow` and `FlowChart` starting from it (needs G2), and draw what is not yet routed as the grey stub. Entry: the salary's edit dialog and the Replenishments screen. | M |
| G4 | Unverified: the app lets a transfer carry a category. A repayment transfer given "Groceries" might be counted by the budget as well as the expense. | Check `category-budget-view-model.ts` and Wage Flow. If it is counted twice, warn when categorising a transfer that has replenishment links, or exclude linked transfers from budgets. Add a unit test either way. | S |
| G5 | The Monthly Budget creates the month's transfers in one batch (`confirm_planned_item_month`, tagged with `monthly_budget_batch_id` and `planned_item_occurrence_id`) but links none of them. So ActivoBank → Revolut €2,000 and Revolut → four pots look like five independent transfers. | After a month is confirmed, for each account that is both a destination and a source in the batch, route its outgoing legs to its incoming legs, up to their amounts. With a single incoming leg that covers them, save directly through `save_replenishment_links` (the user authored the budget); with several, create G1 suggestions. Also verify that statement import matches transfers the budget already created (planned-item matching) instead of importing duplicates; fix it if not. For G4: budget-created transfers carry the planned item's category. | M |


**Known limitation kept:** when a transfer fed several expenses, the expense flow shows everything routed into it, not only this expense's share (see the `shortcut:` comment in `flow.ts`). Revisit only if G3 makes it confusing.

**AI:** detection stays deterministic: amounts, dates and accounts decide, so rules are cheaper and more reliable than a model. Once Phase 4–5 exist, the AI may only add a hint to "possible" suggestions. It never creates a link.

### 16.1 G5 design: Monthly Budget automatic routing (checked against the code, 2026-12-21)

**AI is not involved.** No AI code exists yet (no AI edge function; Phases 4–5 are not built), and by design the AI never creates routing or replenishment links. The Monthly Budget does this itself, because the user already defined where the money goes.

**When it runs.** `confirm_planned_item_month` inserts a batch (`monthly_budget_batches`), inserts every leg tagged with `monthly_budget_batch_id` and `planned_item_transaction_role` (`transfer_source` / `transfer_destination`), then writes the batch's `transfer_count` once. An `AFTER UPDATE OF transfer_count` trigger on `monthly_budget_batches` (when the status is `active` and the count goes from 0 to more than 0) calls a new `route_monthly_budget_batch(p_batch_id)`. This needs no copy of the large confirm function. The trigger catches errors and logs a warning: links are optional and can be made later, so a routing failure never undoes the user's confirmation.

**What it does, per account that sends budget transfers in the batch:**
- **One incoming budget leg on the account:** route its outgoing legs to it, in creation order, each up to what is still open on both sides. Save through `save_replenishment_links`, keeping the leg's existing allocations and routings (that call replaces the whole set). Example: ActivoBank → Revolut €2,000 gets routings €500 + €1,000 + €200 + €300 to the four Pots.
- **Several incomes that together cover the account's transfers (changed 2026-12-23):** link them, using the largest income first and splitting a transfer over two incomes where one runs out. With two salaries on one account this is every normal month. Links the user rejected are left out. Migration `20261223100000`.
- **Several incomes that do not cover them:** create pending suggestions only (`transaction_suggestions.kind = 'routing'`, new value for the kind check, `origin = 'deterministic'`, `confidence = 'possible'`, key = the incoming leg id, payload `{inbound_leg_id, outbound_leg_id, amount}`). Pick an incoming leg with exactly the open amount first, else the one with the most left. A rejected suggestion keeps its row, so it is not offered again.
- **No income in the batch on that account:** nothing.
- **Months confirmed before this existed** are not linked by the trigger: call `route_monthly_budget_batch` once per batch as a household member.
- **Limits:** every link goes through `save_replenishment_links`, so `outbound_over_routed` and `inbound_over_allocated` still apply. Outgoing more than incoming is capped (€100 in, €60 + €60 out → €60 + €40).
- **Idempotent:** it only routes what is still open. It is also exposed as an RPC (members only, `not_authorized` otherwise) so it can be re-run.
- **Revert:** `revert_monthly_budget_month` deletes the month's legs, and their links cascade with them.

**Suggestions UI.** A "Routing suggestions" list on the Replenishments screen: "Revolut → Holiday Pot €500, from <incoming transfer>". Accept adds the routing to that incoming leg's set and records the decision; Reject records it.

**Statement import duplicates (verified gap).**
- Budget legs are dated the 1st of the budget month (`p_month`).
- Import flags `probable_duplicate` only for the same account, type and amount within 3 days, so a bank transfer done on the 5th would be imported again.
- Fix: `listDuplicateCandidates` also returns whether a row came from the Monthly Budget (`monthly_budget_batch_id is not null`), and its fetch window starts 31 days earlier. `classifyImportCandidates` matches budget legs from 7 days before their month to the end of the month.
- The matched row shows as "probably already recorded", so the user keeps the budget transfer instead of importing a second one.

**Money flow.** Nothing new: the routings show up in the existing flow screen. The €2,000 transfer's flow fans out to the four Pots, and an expense paid from a Pot walks back to ActivoBank.

**Tests.**
- Database: the four-Pot split; re-run changes nothing; cap at the incoming amount; several incomes that cover the transfers are linked largest first, and otherwise give exact-amount suggestions and no links; a rejected suggestion is not re-offered; another household gets `not_authorized`; a routing failure leaves the confirmation intact.
- Unit: import matching of a budget leg on day 5, and no match outside the month window.

A draft of the migration and the database test exists outside the repo; nothing is applied anywhere.

**Order:** G4 first (it is a check), then G1, then G5 (it reuses G1's matching for ambiguous cases), then M6 (G2) on a Supabase branch before production, then G3.
