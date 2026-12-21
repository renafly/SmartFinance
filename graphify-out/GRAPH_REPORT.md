# Graph Report - SmartFinance  (2026-12-21)

## Corpus Check
- 796 files · ~678,487 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 3963 nodes · 10955 edges · 225 communities (171 shown, 54 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 76 edges (avg confidence: 0.61)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `1416264e`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- tag-view-model.ts
- category-budget-view-model.ts
- AuthProvider.tsx
- spacing.ts
- RepoResult
- household-backup.service.ts
- category-suggestions/index.ts
- public-overview-screen.web.tsx
- redirects.ts
- theme.ts
- ThemeProvider.tsx
- expo
- saving-pot-forecast.service.ts
- useCategories
- planned-items-resolver.ts
- NoteAutosave
- useTheme
- run-local-contract-tests.mjs
- useCookieConsent
- reimbursement-section.tsx
- HouseholdsService
- budget.tsx
- useDialog
- transaction.service.ts
- useStatementImport.ts
- execute-recurring.js
- Data-subject export and deletion workflow design
- RootProvider.tsx
- scripts
- Kintally Release Checklist
- date-picker-field.web.tsx
- repositories/index.ts
- reset-project.js
- NotificationsProvider.tsx
- protected-navigation.tsx
- balance-forecast.service.ts
- exclude
- catalog.ts
- feedback/index.ts
- .importHouseholdBackup
- TransfersContent
- candidates.ts
- Kintally command helper
- automation/types.ts
- useAuth
- notification-capture/types.ts
- useResponsiveMetrics
- e2e-migration.service.ts
- app/_layout.tsx
- Kintally Testing
- account.schema.ts
- BaseRepository
- HouseholdBackupService
- extract-pdf-text.ts
- FlowChart.tsx
- dependencies
- vercel.json
- metro.config.js
- CaptureStore
- mocks/supabase.ts
- eslint.config.js
- destination-totals.ts
- monthly-plan.ts
- devDependencies
- planned-items.service.ts
- query-client.tsx
- nativewind-env.d.ts
- NotificationCaptureModule
- transfers-content.tsx
- core/index.ts
- planned-items/types.ts
- planned-items-confirm.service.ts
- Button
- useDashboardData.ts
- category-browser-data.ts
- CategoryBudgetsSection
- SavingsScreen
- migrated-page.tsx
- planned-items/utils.ts
- session.types.ts
- web-smoke.spec.ts
- tsconfig.test.json
- serve-dist.mjs
- Expo HAS CHANGED
- buildCleanBackup
- transactions.tsx
- spacing
- expo-router
- global.d.ts
- Transaction intelligence & replenishment: architecture discovery and plan
- dispatch-notification/index.ts
- Phase 2 — Importing, reconciliation, and recurring money
- query-invalidation.ts
- transaction-import.repository.ts
- Kintally product roadmap
- Phase 8 — Smart assistance and data ownership
- replenishments.repository.ts
- expo-application
- notification-inbox.tsx
- Findings
- Phase 3 — Advanced budgeting
- expo-localization
- Phase 1 — Transaction automation and reporting
- Privacy readiness implementation backlog
- TransactionReimbursementsService
- statements/trade-republic.ts
- 2. Phases
- Split transactions — analysis and proposed design
- useNotificationInbox.unit.test.tsx
- expo-device
- split-allocations-editor.tsx
- ReplenishmentLinksSection.tsx
- useNotificationInbox.ts
- recurring-transactions.service.ts
- expo-image
- landing-screen.web.tsx
- useReplenishmentLinks.ts
- CaptureAccessPrompt.unit.test.tsx
- fromCents
- savings.tsx
- Category Budget / Limit Proposal — Analysis & Suggestions
- expo
- category-budget-view-model.unit.test.ts
- use-transaction-create-form.ts
- @expo/ui
- suggestions.ts
- Recurring end-conditions, expense reimbursements, and a bug-report FAB
- Phase 4 — Net worth and debt management
- transaction-amount.ts
- grouped-account-filter-select.unit.test.tsx
- ReplenishmentService
- movement-card.tsx
- react
- formatCurrency
- TransactionAllocationsRepository
- Phase 5 — Household collaboration
- AccountsScreen
- expo-notifications
- transaction-automation.repository.ts
- react-native-gesture-handler
- useReplenishmentSuggestions.ts
- react-native-mmkv
- react-native-reanimated
- transaction.schema.ts
- profiles.repository.ts
- Phase 6 — Multi-currency and European bank connectivity
- transfer-pairing.repository.ts
- react-native-web
- balance-after.tsx
- Decision
- transaction-suggestions.repository.ts
- recurring-expenses-card.tsx
- i18n.ts
- Phase 4 Implementation Plan: Full End-to-End (Zero-Knowledge) Encryption
- storage.web.ts
- SavingPotsRepository
- zod
- apple-sign-in-button.unit.test.tsx
- Kintally privacy and data inventory
- Privacy legal and business inputs
- Phase 7 — Investments and long-term planning
- package.json
- account-valuations.repository.ts
- accounts.tsx
- run-security-check.mjs
- Kintally processor and recipient register
- login-callback-screen.tsx
- public-overview-screen.tsx
- typography.ts
- throwIfError
- send-household-invitation/index.ts
- extract-pdf-text/index.ts
- QA review — recurring end-conditions, reimbursements, bug-report FAB
- entry-screen.tsx
- CaptureFilterTest
- grouped-account-select.unit.test.tsx
- SmartFinance Codebase Cleanup — Phases 3-5 Completion Report
- client.ts
- parseAmountInput
- expo-dev-client
- migrations_archive/README.md
- eslint-config-expo
- nativewind
- AccountsRepository
- account-ordering.ts
- @expo-google-fonts/geist
- Kintally Public Pages — UX Audit
- @expo-google-fonts/geist-mono
- expo-haptics
- expo-linear-gradient
- Data Encryption & Security Hardening Plan
- SavingPotsService
- transactions.repository.ts
- iOS EAS Build Failure — Fix Plan
- i18next
- expo-asset
- expo-constants
- expo-font
- @react-native-async-storage/async-storage
- expo-linking
- react-native-safe-area-context
- expo-document-picker
- expo-status-bar
- expo-web-browser
- react-i18next
- react-native-get-random-values
- @vercel/speed-insights
- react-native-screens
- @tanstack/react-query
- zustand

## God Nodes (most connected - your core abstractions)
1. `useTheme()` - 312 edges
2. `spacing()` - 232 edges
3. `RepoResult` - 185 edges
4. `useAuth()` - 156 edges
5. `formatCurrency()` - 92 edges
6. `displayCurrency()` - 92 edges
7. `typography` - 87 edges
8. `invalidateHouseholdData()` - 86 edges
9. `usePrivacyStore` - 84 edges
10. `radius` - 74 edges

## Surprising Connections (you probably didn't know these)
- `pairPendingTransfers()` --indirect_call--> `expense()`  [INFERRED]
  src/features/notification-capture/candidates.ts → src/features/replenishments/suggestions.unit.test.ts
- `CaptureAccessPrompt()` --references--> `NotificationCapture`  [EXTRACTED]
  src/features/notification-capture/components/CaptureAccessPrompt.tsx → modules/kintally-notification-capture/src/index.ts
- `useNotificationInbox()` --references--> `NotificationCapture`  [EXTRACTED]
  src/features/notification-capture/hooks/useNotificationInbox.ts → modules/kintally-notification-capture/src/index.ts
- `AuthLayout()` --calls--> `useTheme()`  [EXTRACTED]
  src/app/(auth)/_layout.tsx → src/theme/ThemeProvider.tsx
- `DiagnosticRow()` --calls--> `useTheme()`  [EXTRACTED]
  src/app/(protected)/diagnostics.tsx → src/theme/ThemeProvider.tsx

## Import Cycles
- None detected.

## Communities (225 total, 54 thin omitted)

### Community 0 - "tag-view-model.ts"
Cohesion: 0.07
Nodes (44): TagsScreen(), invalidateTagQueries(), TAG_QUERY_KEYS, tagTransactionsQuery(), useCreateTag(), useDeleteTag(), useRenameTag(), useTagSummaries() (+36 more)

### Community 1 - "category-budget-view-model.ts"
Cohesion: 0.11
Nodes (26): groupCategoriesByParent(), entry, own, AccountType, buildCategoryBudgetViewModel(), CategoryBudgetEntry, CategoryBudgetOwnTotals, CategoryBudgetPlannedLine (+18 more)

### Community 2 - "AuthProvider.tsx"
Cohesion: 0.11
Nodes (21): AmountTone, shouldRefreshClaimsForAuthEvent(), ShouldRefreshClaimsInput, isPreferenceStorageAllowed(), LanguageMenu(), options, styles, AuthContext (+13 more)

### Community 3 - "spacing.ts"
Cohesion: 0.13
Nodes (15): styles, AuthLoadingTransition(), FigureColors, styles, AllocationDonut(), AllocationDonutProps, styles, AllocationLegend() (+7 more)

### Community 4 - "RepoResult"
Cohesion: 0.04
Nodes (9): AttachmentsRepository, RepoResult, CategoriesRepository, HouseholdsRepository, PlannedItemsRepository, RecurringExpensesRepository, RecurringTransactionsRepository, TransactionReimbursementsRepository (+1 more)

### Community 5 - "household-backup.service.ts"
Cohesion: 0.03
Nodes (59): Account, Attachment, BackupKey, backupSchema, BudgetConfig, BudgetRule, BudgetRuleAllocation, Category (+51 more)

### Community 6 - "category-suggestions/index.ts"
Cohesion: 0.16
Nodes (18): normalizeTransactionTitle(), transactionTitleTokens(), rankCategorySuggestion(), RankedCandidate, titleSimilarity(), ResolveCategorySelectionInput, suggestion, suggestTransactionCategory() (+10 more)

### Community 7 - "public-overview-screen.web.tsx"
Cohesion: 0.12
Nodes (26): PublicCtaBand(), styles, PublicFooter(), styles, HeaderCta(), navItems, PublicBrand(), PublicHeader() (+18 more)

### Community 8 - "redirects.ts"
Cohesion: 0.18
Nodes (12): AuthLayout(), buildCurrentRedirectTo(), canUseSessionStorage(), consumePendingRedirectTo(), normalizeRedirectTo(), peekPendingRedirectTo(), storePendingRedirectTo(), Guest() (+4 more)

### Community 9 - "theme.ts"
Cohesion: 0.40
Nodes (4): Colors, Fonts, Spacing, ThemeColor

### Community 10 - "ThemeProvider.tsx"
Cohesion: 0.09
Nodes (16): DiagnosticItem, DiagnosticRow(), DiagnosticStatus, styles, CaptureDebugSection(), Snapshot, styles, toIso() (+8 more)

### Community 11 - "expo"
Cohesion: 0.05
Nodes (42): backgroundColor, backgroundImage, foregroundImage, monochromeImage, adaptiveIcon, package, predictiveBackGestureEnabled, versionCode (+34 more)

### Community 12 - "saving-pot-forecast.service.ts"
Cohesion: 0.09
Nodes (35): addMonths(), addOccurrence(), buildForecastTimeline(), buildSavingPotForecasts(), findCompletionDate(), flattenRuleAllocations(), ForecastContribution, ForecastFrequency (+27 more)

### Community 13 - "useCategories"
Cohesion: 0.17
Nodes (14): CategoryBudgetsScreen(), monthKey(), getDefaultCategoryKey(), getNameToKey(), localizeCategory(), LocalizedCategory, normalizeCategoryName(), Translate (+6 more)

### Community 14 - "planned-items-resolver.ts"
Cohesion: 0.18
Nodes (17): destinationAmounts(), buildFreshLegs(), buildLegsFromExistingDestinations(), isPlannedItemDueInMonth(), LegBuildResult, resolvePlannedMonth(), roundMoney(), splitEqualRemainderLast() (+9 more)

### Community 15 - "NoteAutosave"
Cohesion: 0.09
Nodes (24): NotesScreen(), useCacheSavedNote(), useDeleteNote(), useGetCachedNote(), useNotes(), NoteAutosave, NoteAutosaveOptions, NotePersistence (+16 more)

### Community 16 - "useTheme"
Cohesion: 0.05
Nodes (52): AdminEmpty(), AdminFeedbackItem, AdminFeedbackScreen(), AssignmentFilter, DetailBlock(), FeedbackKind, FeedbackPriority, FeedbackStatus (+44 more)

### Community 17 - "run-local-contract-tests.mjs"
Cohesion: 0.15
Nodes (6): hasCrossHouseholdSeed, householdScopedTables, localUrls, privateTables, reachabilityChecks, supabase

### Community 18 - "useCookieConsent"
Cohesion: 0.18
Nodes (11): CookiePolicyPage(), PolicyFact(), PolicySection(), styles, mockUseCookieConsent, VercelSpeedInsights(), ConsentButton(), CookieConsentBanner() (+3 more)

### Community 19 - "reimbursement-section.tsx"
Cohesion: 0.08
Nodes (38): DraftReimbursementSection(), hasReceivingPicker(), IntoAccountNote(), ReimbursementSection(), ReimbursementSectionProps, ReimbursementSectionSharedProps, resolveReceivingAccountId(), styles (+30 more)

### Community 20 - "HouseholdsService"
Cohesion: 0.10
Nodes (6): CreateInvitationInput, createInviteLinks(), HouseholdRole, HouseholdsService, InvitationDetails, normalizeInviteWebBase()

### Community 21 - "budget.tsx"
Cohesion: 0.15
Nodes (26): BudgetScreen(), CategoryLike, monthKey(), pickCategory(), useAccounts(), UnpaidPlannedLineRow(), useUnmarkAsPaid(), buildSavePlan() (+18 more)

### Community 22 - "useDialog"
Cohesion: 0.10
Nodes (21): getToken(), InviteScreen(), getInitials(), MembersScreen(), HouseholdSetupCard(), mockAccept, mockCreate, mockDecline (+13 more)

### Community 23 - "transaction.service.ts"
Cohesion: 0.09
Nodes (17): useBulkUpdateTransactionCategories(), useDeleteCompletedTransfer(), useUpdateCompletedTransfer(), ALLOWED_TRANSACTION_ATTACHMENT_EXTENSIONS, buildTransactionAttachmentPath(), CreateTransactionInput, getFileExtension(), sanitizeFileName() (+9 more)

### Community 24 - "useStatementImport.ts"
Cohesion: 0.11
Nodes (32): CsvDocument, detectDelimiter(), parseCsv(), Analysis, importErrorCode(), shiftDays(), analyzed(), { extractPdfText } (+24 more)

### Community 25 - "execute-recurring.js"
Cohesion: 0.67
Nodes (3): { Buffer }, hasValidCronSecret(), { timingSafeEqual }

### Community 26 - "Data-subject export and deletion workflow design"
Cohesion: 0.10
Nodes (20): Data-subject export and deletion workflow design, Definition of done, Deletion workflow, Design principles, Erasure matrix requiring product/legal decisions, Export manifest, Export workflow, Failure and recovery (+12 more)

### Community 27 - "RootProvider.tsx"
Cohesion: 0.21
Nodes (7): FeatureFlagContext, FeatureFlagContextValue, FeatureFlagProvider(), UNLEASH_CONFIGURED, QueryProvider(), DEFAULT_FLAGS, FeatureFlagKey

### Community 28 - "scripts"
Cohesion: 0.13
Nodes (15): scripts, android, ios, lint, reset-project, security:check, start, test (+7 more)

### Community 30 - "Kintally Release Checklist"
Cohesion: 0.20
Nodes (9): Auth And Routing, Background Notifications, Build Gates, Environment, Finance Semantics, Kintally Release Checklist, Recurring Automation, Responsive UI (+1 more)

### Community 31 - "date-picker-field.web.tsx"
Cohesion: 0.29
Nodes (8): addMonths(), DateGranularity, DatePickerField(), DatePickerFieldProps, ensureStyles(), formatDisplayValue(), isSameDay(), parseDateValue()

### Community 32 - "repositories/index.ts"
Cohesion: 0.06
Nodes (25): mockConfirmOccurrence, mockGetMonthlyBudgetPeriod, mockMatchOccurrence, mockRevertOccurrence, mockUnlinkOccurrenceTransaction, mockUnmatchOccurrence, Attachment, isImageAttachment() (+17 more)

### Community 33 - "reset-project.js"
Cohesion: 0.22
Nodes (7): exampleDirPath, fs, oldDirs, path, readline, rl, root

### Community 34 - "NotificationsProvider.tsx"
Cohesion: 0.15
Nodes (8): useNotifications(), AppNotification, NotificationsService, registerWebPushDevice(), mockRegisterWebPushSubscription, urlBase64ToUint8Array(), WebPushRegistrationResult, NotificationsProvider()

### Community 35 - "protected-navigation.tsx"
Cohesion: 0.08
Nodes (37): getGuideKeyForPathname(), IconName, MenuAvatarButton(), MenuItem, ProtectedMenu(), ProtectedStackLayout(), ProtectedTabsLayout(), SectionGuideButton() (+29 more)

### Community 36 - "balance-forecast.service.ts"
Cohesion: 0.14
Nodes (28): addMonths(), addOccurrence(), averageMonthlyMovement(), BalanceForecastAccount, BalanceForecastFrequency, BalanceForecastPlannedItemContribution, BalanceForecastRecurringRule, BalanceForecastSource (+20 more)

### Community 37 - "exclude"
Cohesion: 0.09
Nodes (22): ./assets/*, expo-env.d.ts, expo/tsconfig.base, .expo/types/**/*.ts, nativewind-env.d.ts, test, **/*.ts, **/*.tsx (+14 more)

### Community 38 - "catalog.ts"
Cohesion: 0.11
Nodes (31): DiagnosticsScreen(), maskSecret(), CatalogRow, firstString(), highlightText(), isPublished(), listPublishedReleases(), normalizePublishedRelease() (+23 more)

### Community 39 - "feedback/index.ts"
Cohesion: 0.18
Nodes (18): FeedbackScreen(), key, useAddFeedbackReply(), useCreateFeedback(), useMyFeedback(), useUpdateAdminFeedback(), useWithdrawFeedback(), addFeedbackReply() (+10 more)

### Community 40 - ".importHouseholdBackup"
Cohesion: 0.18
Nodes (31): buildAccountInserts(), buildBudgetConfigInserts(), buildBudgetRuleAllocationInserts(), buildBudgetRuleInserts(), buildBudgetRunInserts(), buildCategoryInserts(), buildIncomeInputInserts(), buildMonthlyBudgetPeriodInserts() (+23 more)

### Community 41 - "TransfersContent"
Cohesion: 0.14
Nodes (23): useCreateRecurringTransaction(), useDeleteRecurringTransaction(), useRecurringExecutionHistory(), useRecurringTransactionsInfinite(), useToggleRecurringTransaction(), useUpdateRecurringTransaction(), RecurringTransferCreateForm(), TransfersContent() (+15 more)

### Community 42 - "candidates.ts"
Cohesion: 0.13
Nodes (26): accountKey(), buildInboxGroups(), captureId(), InboxGroup, localDate(), notificationFingerprint(), pad(), pairPendingTransfers() (+18 more)

### Community 43 - "Kintally command helper"
Cohesion: 0.10
Nodes (19): Builds, Common troubleshooting, Daily development, Database migrations, Deploy migrations to hosted Supabase, First-time setup, Graphify and Git checks, Kintally command helper (+11 more)

### Community 44 - "automation/types.ts"
Cohesion: 0.23
Nodes (12): baseRule, canonicalizeMerchant(), normalizeMerchantText(), matchTransactionRule(), titleMatches(), TransactionAutomationService, validateTransactionSplits(), BulkTransactionChanges (+4 more)

### Community 45 - "useAuth"
Cohesion: 0.12
Nodes (28): currencyOptions, getInitials(), languageOptions, SettingsScreen(), themeOptions, backup, mockedBackupService, mockedUseAuth (+20 more)

### Community 46 - "notification-capture/types.ts"
Cohesion: 0.11
Nodes (17): CapturedNotification, parser, activoBankParser, OUTGOING, hasAmount(), parseAmount(), mbWayParser, all (+9 more)

### Community 47 - "useResponsiveMetrics"
Cohesion: 0.06
Nodes (51): DeleteState, EditingState, ALL_TIME, NameDialogState, BadgeProps, BadgeTone, EmptyState(), EmptyStateProps (+43 more)

### Community 48 - "e2e-migration.service.ts"
Cohesion: 0.11
Nodes (17): E2ECrypto, EnableEncryptionParams, loadProgress(), MigratableTable, migrateHouseholdToE2EEncryption(), migrateTable(), MIGRATION_TABLE_ORDER, MigrationProgress (+9 more)

### Community 49 - "app/_layout.tsx"
Cohesion: 0.18
Nodes (8): NOTE: Provider composition (Theme, Query, Auth, Localization, Feature, RootStack(), VercelSpeedInsights(), ActionButton(), CookieConsentBanner(), PreferenceRow(), styles, RootProvider()

### Community 50 - "Kintally Testing"
Cohesion: 0.33
Nodes (5): Fast Local Checks, Kintally Testing, Local Supabase Contract Check, Production Release Checklist, Release-Only Web Smoke

### Community 51 - "account.schema.ts"
Cohesion: 0.50
Nodes (3): AccountFormInput, AccountFormValues, accountSchema

### Community 52 - "BaseRepository"
Cohesion: 0.04
Nodes (38): Account, AccountBalance, Attachment, BaseRepository, Insert, ListOptions, Row, TableName (+30 more)

### Community 53 - "HouseholdBackupService"
Cohesion: 0.17
Nodes (6): base, mockInserts, mockTables, asBackupFile(), HouseholdBackupService, safeNamePart()

### Community 54 - "extract-pdf-text.ts"
Cohesion: 0.47
Nodes (4): errorCode(), extractPdfText(), file, mockInvoke

### Community 55 - "FlowChart.tsx"
Cohesion: 0.36
Nodes (7): buildRibbonPath(), buildSubSlices(), svgPressProps(), useChartWidth(), WageFlowChart(), FlowChart(), truncate()

### Community 56 - "dependencies"
Cohesion: 0.06
Nodes (35): eslint, expo-apple-authentication, expo-crypto, expo-router, expo-splash-screen, expo-symbols, @expo/vector-icons, dependencies (+27 more)

### Community 57 - "vercel.json"
Cohesion: 0.18
Nodes (10): maxDuration, buildCommand, cleanUrls, crons, functions, api/cron/execute-recurring.js, headers, outputDirectory (+2 more)

### Community 58 - "metro.config.js"
Cohesion: 0.50
Nodes (3): config, { getDefaultConfig }, { withNativeWind }

### Community 59 - "CaptureStore"
Cohesion: 0.06
Nodes (17): HeadlessJsTaskConfig, HeadlessJsTaskService, Intent, Module, CaptureListenerService, CaptureStore, CaptureSync, CaptureSyncTaskService (+9 more)

### Community 60 - "mocks/supabase.ts"
Cohesion: 0.67
Nodes (3): createSupabaseMock(), createSupabaseQuery(), QueryResult

### Community 62 - "destination-totals.ts"
Cohesion: 0.29
Nodes (5): CoveredTransaction, DestinationTotal, destinationTotals(), NewSource, label()

### Community 63 - "monthly-plan.ts"
Cohesion: 0.12
Nodes (31): destinationAmount(), fingerprint(), makeRow(), newDestinationDraft(), newIncomeRow(), newMovementRow(), nextKey(), parseAmount() (+23 more)

### Community 64 - "devDependencies"
Cohesion: 0.07
Nodes (29): @expo/ngrok, jest, jest-expo, devDependencies, @expo/ngrok, jest, jest-expo, @playwright/test (+21 more)

### Community 65 - "planned-items.service.ts"
Cohesion: 0.13
Nodes (23): buildDestinationInserts(), PlannedItemsService, resolveRecurrenceColumns(), roundMoney(), rowToPlannedItem(), rowToPlannedItemDestination(), rowToPlannedItemWithDestinations(), toMonthColumn() (+15 more)

### Community 69 - "transfers-content.tsx"
Cohesion: 0.07
Nodes (36): BugReportFab(), FULL_WIDTH_BOTTOM_BAR_ROUTES, HIDDEN_ROUTES, shouldShowBugReportFab(), styles, TAB_ROUTES, DialogBackdrop(), DialogBackdropProps (+28 more)

### Community 70 - "core/index.ts"
Cohesion: 0.26
Nodes (13): COOKIE_CONSENT_VERSION, CookieConsent, CookieConsentChoices, createCookieConsent(), isRecord(), isValidIsoDate(), parseCookieConsent(), parseStoredCookieConsent() (+5 more)

### Community 71 - "planned-items/types.ts"
Cohesion: 0.11
Nodes (19): buildHorizonMonthKeys(), buildPlannedItemForecastContributions(), PlannedItemForecastContribution, roundMoney(), SETTLED_OCCURRENCE_STATUSES, asOf, destination(), item() (+11 more)

### Community 72 - "planned-items-confirm.service.ts"
Cohesion: 0.17
Nodes (13): isMonthlyBudgetOccurrence(), PlannedItemsConfirmService, toMaterializePayload(), toMonthDate(), toTransferPlanPayload(), rowToMonthlyBudgetPeriod(), rowToPlannedItemMatch(), rowToPlannedItemOccurrence() (+5 more)

### Community 73 - "Button"
Cohesion: 0.11
Nodes (22): addMonths(), DateGranularity, DatePickerField(), DatePickerFieldProps, formatDateValue(), formatDisplayValue(), isSameDay(), MonthPickerField() (+14 more)

### Community 74 - "useDashboardData.ts"
Cohesion: 0.05
Nodes (65): AccountsNetworkSection(), AccountsNetworkSectionProps, DashboardNetworkCard(), DashboardNetworkConfigGroupDef, useDashboardData(), useDashboardNetworkConfigQuery(), useDashboardNetworkConfigQueryKey(), useSaveDashboardNetworkConfig() (+57 more)

### Community 75 - "category-browser-data.ts"
Cohesion: 0.12
Nodes (19): BrowserTransactionLike, CATEGORY_BROWSER_PERIOD_OPTIONS, CategoryBrowserBreakdownEntry, CategoryBrowserChildStat, categoryBrowserPeriodRange(), CategoryBrowserRecentTransaction, CategoryBrowserStats, computeCategoryBrowserStats() (+11 more)

### Community 76 - "CategoryBudgetsSection"
Cohesion: 0.17
Nodes (14): CategoryBudgetsSection(), monthDateRange(), useCategoryBudgets(), useDeleteCategoryBudget(), CategoryBudgetsService, roundMoney(), rowToCategoryBudget(), toMonthColumn() (+6 more)

### Community 77 - "SavingsScreen"
Cohesion: 0.21
Nodes (19): buildAccountGroups(), buildSelectionMap(), SavingsScreen(), PotBalanceForecast, useAccountBalanceForecasts(), usePotBalanceForecasts(), AccountBalanceForecast, PotDestinationBrowser() (+11 more)

### Community 82 - "migrated-page.tsx"
Cohesion: 0.06
Nodes (44): samples, Amount(), AmountProps, AmountSize, SIZES, styles, ButtonProps, CardProps (+36 more)

### Community 83 - "planned-items/utils.ts"
Cohesion: 0.14
Nodes (18): groupMovedByOwnerAndType(), PlannedItemAllocationMode, PlannedItemDestinationDraft, destinationToDraft(), distributeEqualSplitPreview(), PlannedItemRecurrenceLike, plannedItemToDraft(), roundMoney() (+10 more)

### Community 84 - "session.types.ts"
Cohesion: 0.17
Nodes (9): SessionRepository, SessionService, Claims, HouseholdMember, SessionState, UserProfile, InternalState, mockLoadProfileAndHousehold (+1 more)

### Community 86 - "tsconfig.test.json"
Cohesion: 0.13
Nodes (14): jest, node, ./tsconfig.json, compilerOptions, types, exclude, extends, include (+6 more)

### Community 87 - "serve-dist.mjs"
Cohesion: 0.40
Nodes (3): contentTypes, port, root

### Community 88 - "Expo HAS CHANGED"
Cohesion: 0.50
Nodes (3): Expo HAS CHANGED, Graphify, Multi-Agent Workflow

### Community 89 - "buildCleanBackup"
Cohesion: 0.25
Nodes (9): buildCleanBackup(), buildKeyMap(), buildTransferGroupKeyMap(), getMemberFallbackMap(), groupByTransactionId(), keyFor(), makeKey(), normalizeEmail() (+1 more)

### Community 91 - "transactions.tsx"
Cohesion: 0.09
Nodes (38): TransactionEditDraft, TransactionsScreen(), TransferEditDraft, accountLabels(), LabelledAccount, getAccountShadeTone(), useAccountsWithBalances(), useTransactionTagIds() (+30 more)

### Community 92 - "spacing"
Cohesion: 0.05
Nodes (60): CategoryEditDraft, categoryIconSuggestions, CategoryLike, types, SettingsGroup(), SettingsRow(), StorybookPreviewScreen(), CategoryPicker() (+52 more)

### Community 93 - "expo-router"
Cohesion: 0.12
Nodes (4): expo-router, AccountLink(), TransactionLink(), NewsArticleScreen()

### Community 95 - "Transaction intelligence & replenishment: architecture discovery and plan"
Cohesion: 0.07
Nodes (28): 0. Findings you should read first, 10. Cost and performance, 11. Migration strategy (smallest safe path), 12. Testing strategy, 13. Phased implementation plan, 14. Answers to the final review questions, 15. Risks, assumptions, open questions, 1. Current architecture map (+20 more)

### Community 100 - "Phase 2 — Importing, reconciliation, and recurring money"
Cohesion: 0.25
Nodes (8): Additional file formats, CSV import wizard, Duplicate detection and reconciliation, Phase 2 completion criteria, Phase 2 — Importing, reconciliation, and recurring money, Projected balances, Recurring detection and calendar, Subscription dashboard

### Community 101 - "query-invalidation.ts"
Cohesion: 0.12
Nodes (13): CategoriesScreen(), getTypeColor(), getTypeIcon(), useArchiveCategory(), useCreateCategory(), useDeleteCategory(), useRestoreCategory(), useRestoreDefaultCategories() (+5 more)

### Community 102 - "transaction-import.repository.ts"
Cohesion: 0.17
Nodes (10): ExistingTransactionMatch, Client, ImportBatchRow, nextDay(), rpc(), table(), TransactionImportRepository, candidate (+2 more)

### Community 103 - "Kintally product roadmap"
Cohesion: 0.29
Nodes (6): Deferred or country-dependent services, Kintally product roadmap, Product principles, Research references, Status legend, Suggested next implementation sequence

### Community 105 - "Phase 8 — Smart assistance and data ownership"
Cohesion: 0.29
Nodes (7): Anomaly detection, Data portability and integrations, Explainable financial assistant, Phase 8 completion criteria, Phase 8 — Smart assistance and data ownership, Platform improvements, Receipt OCR

### Community 106 - "replenishments.repository.ts"
Cohesion: 0.16
Nodes (11): Client, inList(), ReplenishableUnit, ReplenishmentAllocation, ReplenishmentsRepository, rpc(), table(), toAllocation() (+3 more)

### Community 108 - "notification-inbox.tsx"
Cohesion: 0.09
Nodes (33): defaultSelection(), ImportStatementScreen(), INVESTMENT_TYPES, Stat(), styles, Inbox(), LOCKED, RowReview() (+25 more)

### Community 109 - "Findings"
Cohesion: 0.13
Nodes (14): Executive assessment, Findings, Official Supabase references reviewed, Positive controls, Required remote verification, SR-01 — No authenticated account-deletion workflow, SR-02 — Household backup is not a complete personal-data export, SR-03 — Auth/session settings are not evidenced as production-hardened (+6 more)

### Community 110 - "Phase 3 — Advanced budgeting"
Cohesion: 0.29
Nodes (7): Budget rollover, Category targets, Flexible planning periods, Phase 3 — Advanced budgeting, Phase 3 completion criteria, Safe-to-spend, Zero-based and envelope budgeting

### Community 112 - "Phase 1 — Transaction automation and reporting"
Cohesion: 0.29
Nodes (7): Merchant normalization, Phase 1 completion criteria, Phase 1 — Transaction automation and reporting, Reports, Split transactions, Tags, flags, and bulk editing, Transaction rules

### Community 113 - "Privacy readiness implementation backlog"
Cohesion: 0.18
Nodes (10): Account deletion and erasure, Next engineering tranche, P0 — release and compliance-claim blockers, P1 — authentication and application security, P1 — data-subject rights, P1 — retention and minimization, P2 — governance and operations, Personal-data export (+2 more)

### Community 115 - "statements/trade-republic.ts"
Cohesion: 0.08
Nodes (37): activoBankParser, Amount, amountsOn(), byX(), fail(), onLine(), parse(), detectStatementParser() (+29 more)

### Community 116 - "2. Phases"
Cohesion: 0.12
Nodes (15): 0. Ground rules, 1. What exists today (verified in code, 2026-12-17), 2. Phases, 3. Order and PR plan, 4. Risks, 5. Open questions, Kintally UI redesign — implementation plan, Phase 1 — Foundations (tokens, type, primitives) (+7 more)

### Community 117 - "Split transactions — analysis and proposed design"
Cohesion: 0.10
Nodes (20): 1. Current model (as of 2026-08-19), 2.1 New table name: `transaction_allocations`, 2.2 Additive, not a full renormalization, 2.3 One row = one source, account XOR pot, 2.4 Value is the source of truth; percentage is never stored, 2.5 Money arithmetic: cents client-side, `numeric(14,2)` server-side, 2.6 Pot allocations are a genuine behavior change — flagged, not hidden, 2.7 Transfers are out of scope for v1 (+12 more)

### Community 118 - "useNotificationInbox.unit.test.tsx"
Cohesion: 0.15
Nodes (8): mockAutomation, mockCapture, mockMappings, mockRepo, MockRow, mockRows, mockStorage, mockUpsertMapping

### Community 120 - "split-allocations-editor.tsx"
Cohesion: 0.09
Nodes (42): MemberLike, PotLike, SplitAllocationsEditor(), SplitAllocationsEditorProps, SplitInputMode, ACCOUNTS, complete, usedTargetKeys() (+34 more)

### Community 121 - "ReplenishmentLinksSection.tsx"
Cohesion: 0.21
Nodes (18): toCents(), addAllocation(), addRouting(), Apply, CandidatePicker(), ExpenseLinks(), LegEdit, LinkRow() (+10 more)

### Community 122 - "useNotificationInbox.ts"
Cohesion: 0.11
Nodes (33): CaptureStatus, NotificationCapture, SeenApp, CaptureAccessPrompt(), installMarker(), styles, AccountLike, shiftDays() (+25 more)

### Community 123 - "recurring-transactions.service.ts"
Cohesion: 0.14
Nodes (9): CreateRecurringTransactionInput, EndCondition, ExpenseKind, Frequency, RecurringEndConditionInput, RecurringTransactionsService, resolveEndConditionColumns(), RuleKind (+1 more)

### Community 125 - "landing-screen.web.tsx"
Cohesion: 0.20
Nodes (8): MaterialIconName, NewsPost, NewsPostKey, newsPosts, Cta(), featureIcons, LandingScreen(), styles

### Community 126 - "useReplenishmentLinks.ts"
Cohesion: 0.19
Nodes (13): ReplenishmentLinksSection(), ExpenseLinksData, LegLinksData, LinkCandidate, useHouseholdLinks(), useLinkSummaries(), useSaveReplenishmentLinks(), Amount (+5 more)

### Community 127 - "CaptureAccessPrompt.unit.test.tsx"
Cohesion: 0.20
Nodes (5): mockApp, mockCapture, mockPush, mockSave, mockStorage

### Community 128 - "fromCents"
Cohesion: 0.21
Nodes (11): fromCents(), buildExpenseFlow(), buildTransferFlow(), createBuilder(), Flow, FlowEdge, FlowNode, Input (+3 more)

### Community 129 - "savings.tsx"
Cohesion: 0.21
Nodes (12): AccountGroup, AccountGroupView, AccountOption, createStyles(), PotDraft, SelectionMode, createStyles(), ForecastViewMode (+4 more)

### Community 130 - "Category Budget / Limit Proposal — Analysis & Suggestions"
Cohesion: 0.14
Nodes (13): 1. What already exists (and changes the shape of sections 2 & 3), 2. Where the proposal's assumptions need adjusting for this schema, 3. Minimum database changes, 4. Suggested scope for a first version, 5. Open questions worth answering before implementation starts, A second, older recurring system still lives in the app, Bottom line up front, Categories (+5 more)

### Community 132 - "category-budget-view-model.unit.test.ts"
Cohesion: 0.21
Nodes (11): CategoryBudgetAccountLike, CategoryBudgetCategoryLike, CategoryBudgetTransactionLike, resolveActiveCategoryBudgets(), account(), budget(), build(), entryFor() (+3 more)

### Community 133 - "use-transaction-create-form.ts"
Cohesion: 0.07
Nodes (30): computeDateRange(), useSetTransactionTags(), resolveCategorySelection(), AttachmentDraft, TransactionCreateForm, mockCreateTransaction, mockCreateTransfer, mockDelete (+22 more)

### Community 135 - "suggestions.ts"
Cohesion: 0.26
Nodes (10): day(), ReplenishmentSuggestion, SuggestionExpense, SuggestionLeg, SuggestionReason, suggestReplenishment(), expense(), leg() (+2 more)

### Community 136 - "Recurring end-conditions, expense reimbursements, and a bug-report FAB"
Cohesion: 0.14
Nodes (13): 0. How this differs from the generic multi-agent prompt it was built from, 1.1 Data model (extends `recurring_transactions`), 1.2 Generation model: already just-in-time, unchanged, 1.3 Edit / delete semantics: already "future-only" by construction, 1.4 Known pre-existing edge case (not introduced by this change, flagged for visibility), 1. Recurring expenses: end conditions, 2.1 Data model, 2.2 Effective amount (+5 more)

### Community 137 - "Phase 4 — Net worth and debt management"
Cohesion: 0.33
Nodes (6): Debt payoff planner, Liability accounts, Manual assets, Net-worth history, Phase 4 completion criteria, Phase 4 — Net worth and debt management

### Community 138 - "transaction-amount.ts"
Cohesion: 0.24
Nodes (10): TransactionIdentity(), movementAmountColor(), movementAmountSign(), MovementColorPalette, movementIconBackground(), MovementIconPalette, MovementKind, MovementLike (+2 more)

### Community 139 - "grouped-account-filter-select.unit.test.tsx"
Cohesion: 0.33
Nodes (3): ACCOUNTS, latest, MEMBERS

### Community 140 - "ReplenishmentService"
Cohesion: 0.26
Nodes (3): ReplenishmentService, LinkTransaction, ReplenishmentLinks

### Community 141 - "movement-card.tsx"
Cohesion: 0.20
Nodes (19): CategoryPickerCategory, MovementCard(), MovementCardProps, MovementEditor(), MovementEditorProps, Shared, cleanAmountInput(), ScheduleFields() (+11 more)

### Community 143 - "formatCurrency"
Cohesion: 0.11
Nodes (42): ReplenishmentFlowScreen(), ReplenishmentsScreen(), DashboardScreen(), formatSignedCurrency(), AccountLike, buildGroupedAccounts(), getAccountLabel(), getAccountSubtitle() (+34 more)

### Community 145 - "Phase 5 — Household collaboration"
Cohesion: 0.40
Nodes (5): Collaboration, Expense splitting and settlements, Phase 5 completion criteria, Phase 5 — Household collaboration, Privacy and permissions

### Community 146 - "AccountsScreen"
Cohesion: 0.09
Nodes (16): AccountsScreen(), useArchiveAccount(), useCreateAccount(), useDeleteAccount(), useUnarchiveAccount(), useUpdateAccount(), AccountIdInput, AccountsService (+8 more)

### Community 148 - "transaction-automation.repository.ts"
Cohesion: 0.12
Nodes (7): MerchantAliasInsert, Rule, RuleInsert, SplitInsert, TagInsert, TransactionAutomationRepository, TransactionUpdate

### Community 150 - "useReplenishmentSuggestions.ts"
Cohesion: 0.36
Nodes (9): loadOpenExpenses(), useLinkCandidates(), daysBefore(), LegSuggestion, loadUsualSources(), suggestForLegs(), useHouseholdSuggestions(), useTransferSuggestion() (+1 more)

### Community 153 - "transaction.schema.ts"
Cohesion: 0.22
Nodes (8): NOTE: "transfer" is intentionally excluded here. Transfers are created via, splitAllocationSchema, TransactionFormInput, TransactionFormValues, transactionSchema, TransactionSplitFormValues, transactionSplitSchema, validateSplitAgainstTotal()

### Community 154 - "profiles.repository.ts"
Cohesion: 0.31
Nodes (3): normalizeOnboardingGuides(), Profile, ProfilesRepository

### Community 155 - "Phase 6 — Multi-currency and European bank connectivity"
Cohesion: 0.40
Nodes (5): Multi-currency ledger, Phase 6 completion criteria, Phase 6 — Multi-currency and European bank connectivity, Portugal-specific improvements, PSD2/Open Banking

### Community 156 - "transfer-pairing.repository.ts"
Cohesion: 0.24
Nodes (4): Client, PairCounterpart, rpc(), TransferPairingRepository

### Community 158 - "balance-after.tsx"
Cohesion: 0.28
Nodes (6): MonthlyPlanSummary, PlanAccountImpact, groupImpactsByOwner(), MONTH_OPTIONS, OwnedAccountLike, OwnerImpactGroup

### Community 159 - "Decision"
Cohesion: 0.22
Nodes (6): CaptureFilter, Decision, CAPTURE, IGNORE, RECORD_PACKAGE_ONLY, T

### Community 160 - "transaction-suggestions.repository.ts"
Cohesion: 0.28
Nodes (5): Client, SuggestionDecision, SuggestionKind, table(), TransactionSuggestionsRepository

### Community 161 - "recurring-expenses-card.tsx"
Cohesion: 0.11
Nodes (20): RecurringExpensesCard(), RecurringExpensesCardProps, categories, mockItems, groupRecurringExpensesByCategory(), RecurringExpenseGroup, RecurringExpenseGroupCategory, RecurringExpenseGroupItem (+12 more)

### Community 162 - "i18n.ts"
Cohesion: 0.12
Nodes (18): ProfileOnboardingProvider(), toProgress(), onboardingGuidesKey(), useCompleteOnboardingGuide(), useOnboardingGuides(), getCompletedGuideVersion(), OnboardingGuideDefinition, ProfilesService (+10 more)

### Community 163 - "Phase 4 Implementation Plan: Full End-to-End (Zero-Knowledge) Encryption"
Cohesion: 0.15
Nodes (12): 1. Why this is hard here specifically, 2.1 Key hierarchy, 2.2 New tables (additive, see accompanying migration), 2.3 Recovery model (must be decided before building, not after), 2. Cryptographic design, 3. Encryption scope, 4. What breaks and how each piece gets redesigned, 5. Migration approach for existing data (+4 more)

### Community 164 - "storage.web.ts"
Cohesion: 0.25
Nodes (6): CookieConsentState, CookieConsentStorage, clearOptionalPreferenceStorage(), cookieConsentStorage, getBrowserStorage(), OPTIONAL_PREFERENCE_KEYS

### Community 167 - "apple-sign-in-button.unit.test.tsx"
Cohesion: 0.33
Nodes (5): AppleSignInButton(), mockReplace, mockSignInAsync, mockSignInWithIdToken, mockUpdateUser

### Community 169 - "Kintally privacy and data inventory"
Cohesion: 0.20
Nodes (9): Browser and device storage, Data flows, Data subjects, Evidence convention, Highest-risk gaps, Kintally privacy and data inventory, Personal-data inventory, Required legal/business and production inputs (+1 more)

### Community 170 - "Privacy legal and business inputs"
Cohesion: 0.20
Nodes (9): Controller identity, Data-subject rights, Privacy legal and business inputs, Processors, regions, and transfers, Product and users, Purposes and legal bases, Required approvals before publication, Retention and deletion (+1 more)

### Community 171 - "Phase 7 — Investments and long-term planning"
Cohesion: 0.40
Nodes (5): Investment tracking, Phase 7 completion criteria, Phase 7 — Investments and long-term planning, Read-only broker integrations, Retirement and FIRE planning

### Community 172 - "package.json"
Cohesion: 0.29
Nodes (6): main, name, overrides, lightningcss, private, version

### Community 173 - "account-valuations.repository.ts"
Cohesion: 0.18
Nodes (10): InvestmentsCard(), useAccountValuations(), useSaveAccountValuation(), cents(), INVESTMENT_ACCOUNT_TYPES, investmentPerformance, AccountValuationRow, AccountValuationsRepository (+2 more)

### Community 174 - "accounts.tsx"
Cohesion: 0.05
Nodes (84): AccountHistoryMode, createStyles(), currencyOptions, EditMode, MultiSelectShell(), BalanceForecastPanel(), BalanceForecastPanelProps, createStyles() (+76 more)

### Community 176 - "Kintally processor and recipient register"
Cohesion: 0.33
Nodes (5): External services, Immediate decisions, Internal recipients, Kintally processor and recipient register, Vendor diligence checklist

### Community 177 - "login-callback-screen.tsx"
Cohesion: 0.31
Nodes (4): LoginCallbackScreen(), styles, mockAlert, mockReplace

### Community 179 - "typography.ts"
Cohesion: 0.07
Nodes (30): AttachmentPreview(), AttachmentPreviewProps, styles, NotificationCenter(), styles, SegmentedControl(), SegmentedControlProps, styles (+22 more)

### Community 180 - "throwIfError"
Cohesion: 0.33
Nodes (5): fetchPaged(), getCurrentProfile(), insertAllocationGroups(), insertMany(), throwIfError()

### Community 181 - "send-household-invitation/index.ts"
Cohesion: 0.23
Nodes (10): baseCorsHeaders, EmailLogInsert, extractInviteTokenFromLink(), getAllowedOrigins(), getCorsHeaders(), HouseholdRole, InvitePayload, normalizeHttpOrigin() (+2 more)

### Community 182 - "extract-pdf-text/index.ts"
Cohesion: 0.29
Nodes (4): baseCorsHeaders, getCorsHeaders(), normalizeHttpOrigin(), PdfTextItem

### Community 183 - "QA review — recurring end-conditions, reimbursements, bug-report FAB"
Cohesion: 0.29
Nodes (6): 1. Recurring end-conditions, 2. Reimbursements, 3. Floating bug-report button, 4. Bug found and fixed during this review, 5. What could not be verified in this session, QA review — recurring end-conditions, reimbursements, bug-report FAB

### Community 188 - "SmartFinance Codebase Cleanup — Phases 3-5 Completion Report"
Cohesion: 0.33
Nodes (5): Phase 3 — duplicate-code consolidation, Phase 4 — legacy architecture cleanup, Phase 5 — config and database, SmartFinance Codebase Cleanup — Phases 3-5 Completion Report, What's left for you

### Community 190 - "client.ts"
Cohesion: 0.08
Nodes (18): SignOutButton(), runCaptureSync(), mockAccounts, mockCapture, mockGetSession, mockLoad, mockRepo, mockSchedule (+10 more)

### Community 191 - "parseAmountInput"
Cohesion: 0.43
Nodes (6): DecimalDraft(), parseAmountInput(), TransactionEssentialsError, TransferEditError, validateTransactionEssentials(), validateTransferEdit()

### Community 206 - "account-ordering.ts"
Cohesion: 0.10
Nodes (26): ACCOUNT_TYPE_ORDER, compareAccountsByOwnerThenType(), compareAccountsByTypeThenName(), getAccountOwnerKey(), getAccountOwnerToneIndex(), getAccountTypeRank(), groupAccountsByOwner(), OrderedAccount (+18 more)

### Community 209 - "Kintally Public Pages — UX Audit"
Cohesion: 0.22
Nodes (8): 1. Structure & content, 2. Navigation, 3. Consistency issues between Home and the other four pages, 4. Responsiveness, 5. Visual hierarchy, 6. Language dropdown, Kintally Public Pages — UX Audit, Priority suggestions

### Community 213 - "Data Encryption & Security Hardening Plan"
Cohesion: 0.25
Nodes (7): Context, Data Encryption & Security Hardening Plan, Phase 1 — Hardening (no schema changes, do first), Phase 2 — Encrypt free-text fields, Phase 3 — Encrypt amounts & balances, Phase 4 — Full end-to-end / zero-knowledge encryption, Suggested sequencing

### Community 218 - "transactions.repository.ts"
Cohesion: 0.05
Nodes (21): CreateTransactionDTO, Transaction, TransactionInsert, TransactionUpdate, UpdateTransactionDTO, AccountLedgerEntry, CategorySuggestionHistoryRow, CreateTransferInput (+13 more)

### Community 219 - "iOS EAS Build Failure — Fix Plan"
Cohesion: 0.33
Nodes (5): Cleanup for the warnings (non-blocking, but worth doing while you're in here), Fix steps, in order, iOS EAS Build Failure — Fix Plan, Root cause, Suggested order to actually run this

## Knowledge Gaps
- **1160 isolated node(s):** `{ timingSafeEqual }`, `name`, `slug`, `scheme`, `version` (+1155 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **54 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `useTheme()` connect `useTheme` to `tag-view-model.ts`, `savings.tsx`, `AuthProvider.tsx`, `spacing.ts`, `use-transaction-create-form.ts`, `public-overview-screen.web.tsx`, `redirects.ts`, `ThemeProvider.tsx`, `transaction-amount.ts`, `movement-card.tsx`, `NoteAutosave`, `formatCurrency`, `AccountsScreen`, `useCookieConsent`, `reimbursement-section.tsx`, `budget.tsx`, `useDialog`, `balance-after.tsx`, `date-picker-field.web.tsx`, `recurring-expenses-card.tsx`, `protected-navigation.tsx`, `catalog.ts`, `feedback/index.ts`, `TransfersContent`, `useAuth`, `accounts.tsx`, `useResponsiveMetrics`, `account-valuations.repository.ts`, `app/_layout.tsx`, `login-callback-screen.tsx`, `typography.ts`, `FlowChart.tsx`, `transfers-content.tsx`, `Button`, `useDashboardData.ts`, `CategoryBudgetsSection`, `SavingsScreen`, `migrated-page.tsx`, `transactions.tsx`, `spacing`, `query-invalidation.ts`, `notification-inbox.tsx`, `split-allocations-editor.tsx`, `ReplenishmentLinksSection.tsx`, `useNotificationInbox.ts`, `landing-screen.web.tsx`?**
  _High betweenness centrality (0.099) - this node is a cross-community bridge._
- **Why does `spacing()` connect `spacing` to `tag-view-model.ts`, `savings.tsx`, `spacing.ts`, `redirects.ts`, `ThemeProvider.tsx`, `movement-card.tsx`, `NoteAutosave`, `useTheme`, `formatCurrency`, `AccountsScreen`, `reimbursement-section.tsx`, `budget.tsx`, `useDialog`, `balance-after.tsx`, `recurring-expenses-card.tsx`, `protected-navigation.tsx`, `TransfersContent`, `useAuth`, `accounts.tsx`, `useResponsiveMetrics`, `login-callback-screen.tsx`, `typography.ts`, `FlowChart.tsx`, `transfers-content.tsx`, `Button`, `useDashboardData.ts`, `CategoryBudgetsSection`, `SavingsScreen`, `migrated-page.tsx`, `transactions.tsx`, `query-invalidation.ts`, `notification-inbox.tsx`, `split-allocations-editor.tsx`, `ReplenishmentLinksSection.tsx`, `useNotificationInbox.ts`?**
  _High betweenness centrality (0.054) - this node is a cross-community bridge._
- **Why does `useAuth()` connect `useAuth` to `tag-view-model.ts`, `savings.tsx`, `AuthProvider.tsx`, `spacing.ts`, `use-transaction-create-form.ts`, `category-suggestions/index.ts`, `redirects.ts`, `ThemeProvider.tsx`, `useCategories`, `formatCurrency`, `useTheme`, `NoteAutosave`, `AccountsScreen`, `budget.tsx`, `useDialog`, `recurring-expenses-card.tsx`, `NotificationsProvider.tsx`, `protected-navigation.tsx`, `i18n.ts`, `catalog.ts`, `TransfersContent`, `account-valuations.repository.ts`, `accounts.tsx`, `useResponsiveMetrics`, `login-callback-screen.tsx`, `typography.ts`, `transfers-content.tsx`, `Button`, `useDashboardData.ts`, `CategoryBudgetsSection`, `SavingsScreen`, `migrated-page.tsx`, `SavingPotsService`, `transactions.tsx`, `spacing`, `query-invalidation.ts`, `notification-inbox.tsx`, `ReplenishmentLinksSection.tsx`, `useNotificationInbox.ts`?**
  _High betweenness centrality (0.050) - this node is a cross-community bridge._
- **What connects `{ timingSafeEqual }`, `name`, `slug` to the rest of the system?**
  _1160 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `tag-view-model.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.06944444444444445 - nodes in this community are weakly interconnected._
- **Should `category-budget-view-model.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.11397849462365592 - nodes in this community are weakly interconnected._
- **Should `AuthProvider.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.1053763440860215 - nodes in this community are weakly interconnected._