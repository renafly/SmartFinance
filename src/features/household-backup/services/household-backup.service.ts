import * as Crypto from "expo-crypto";
import { z } from "zod";

import { householdsService } from "@/features/households/services/households.service";
import { supabase } from "@/shared/lib/supabase/client";
import type { Database, Json } from "@/types/database.types";

type TableName = keyof Database["public"]["Tables"];
type TableRow<T extends TableName> = Database["public"]["Tables"][T]["Row"];
type InsertRow<T extends TableName> = Database["public"]["Tables"][T]["Insert"];

type Account = TableRow<"accounts">;
type Attachment = TableRow<"attachments">;
type BudgetConfig = TableRow<"budget_configs">;
type BudgetRule = TableRow<"budget_rules">;
type BudgetRuleAllocation = TableRow<"budget_rule_allocations">;
type Category = TableRow<"categories">;
type Household = TableRow<"households">;
type HouseholdMember = TableRow<"household_members">;
type MonthlyBudgetRun = TableRow<"monthly_budget_runs">;
type MonthlyIncomeInput = TableRow<"monthly_income_inputs">;
type RecurringTransaction = TableRow<"recurring_transactions">;
type RecurringRunExecution = TableRow<"recurring_run_executions">;
type SavingPot = TableRow<"saving_pots">;
type SavingPotAccount = TableRow<"saving_pot_accounts">;
type Transaction = TableRow<"transactions">;
type TransactionTag = TableRow<"transaction_tags">;
type TransactionReimbursement = TableRow<"transaction_reimbursements">;
type TransactionTagAssignment = TableRow<"transaction_tag_assignments">;
type TransactionAllocation = TableRow<"transaction_allocations">;
type TransactionSplit = TableRow<"transaction_splits">;
type PlannedItem = TableRow<"planned_items">;
type PlannedItemDestination = TableRow<"planned_item_destinations">;
type PlannedItemOccurrence = TableRow<"planned_item_occurrences">;
type PlannedItemOccurrenceDestination =
  TableRow<"planned_item_occurrence_destinations">;
type PlannedItemMatch = TableRow<"planned_item_matches">;
type MonthlyBudgetPeriod = TableRow<"monthly_budget_periods">;

type MemberWithProfile = HouseholdMember & {
  profile?: {
    email?: string | null;
    full_name?: string | null;
  } | null;
};

type BackupKey =
  | "account"
  | "budget_config"
  | "budget_rule"
  | "budget_run"
  | "category"
  | "member"
  | "monthly_budget_period"
  | "planned_item"
  | "planned_item_destination"
  | "planned_item_occurrence"
  | "planned_item_occurrence_destination"
  | "pot"
  | "recurring"
  | "recurring_execution"
  | "tag"
  | "transaction"
  | "transfer_group";

type CleanHousehold = {
  name: string;
  incomeMode: Database["public"]["Enums"]["household_income_mode"];
  remainingCashStrategy: Database["public"]["Enums"]["remaining_cash_strategy"];
  fixedRemainingCashAmount: number;
  excessCashDistributionMethod: Database["public"]["Enums"]["excess_cash_distribution_method"];
};

type CleanMember = {
  key: string;
  email: string | null;
  fullName: string | null;
  role: Database["public"]["Enums"]["household_role"];
  status: Database["public"]["Enums"]["household_member_status"];
  isOwner: boolean;
  joinedAt: string | null;
};

type CleanAccount = {
  key: string;
  ownerMemberKey: string | null;
  name: string;
  type: Database["public"]["Enums"]["account_type"];
  currency: Database["public"]["Enums"]["currency_code"];
  initialBalance: number;
  icon: string | null;
  color: string | null;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
};

/**
 * A repayment toward an expense (transaction_reimbursements). Additive:
 * older backups have none. Its linked income transaction (account
 * reimbursements) is NOT exported as a transaction -- the database
 * recreates it when the reimbursement is restored.
 */
type CleanReimbursement = {
  transactionKey: string;
  payerName: string;
  amount: number;
  note: string | null;
  sourceType: "account" | "pot" | null;
  accountKey: string | null;
  potKey: string | null;
  receivedOn: string | null;
  createdByMemberKey: string | null;
  createdAt: string;
  updatedAt: string;
};

/** Custom expense tag (transaction_tags). Additive: older backups have none. */
type CleanTransactionTag = {
  key: string;
  name: string;
  color: string | null;
  createdByMemberKey: string | null;
  createdAt: string;
  updatedAt: string;
};

type CleanCategory = {
  key: string;
  parentKey: string | null;
  name: string;
  type: Database["public"]["Enums"]["category_type"];
  icon: string | null;
  color: string | null;
  isDefault: boolean;
  isDiscretionary: boolean;
  sortOrder: number;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
};

type CleanSavingPot = {
  key: string;
  createdByMemberKey: string | null;
  name: string;
  targetAmount: number | null;
  color: string | null;
  icon: string | null;
  createdAt: string;
  updatedAt: string;
};

type CleanSavingPotAccount = {
  potKey: string;
  accountKey: string;
  createdAt: string;
};

type CleanBudgetConfig = {
  key: string;
  name: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

type CleanBudgetRuleAllocation = {
  destinationAccountKey: string;
  amount: number;
  /** Optional category tag for this allocation's generated transaction —
   * null/absent on older backups, which is exactly the "no category"
   * behavior that already existed before categories could be assigned. */
  categoryKey?: string | null;
  sortOrder: number;
};

type CleanBudgetRule = {
  key: string;
  budgetConfigKey: string;
  sourceAccountKey: string;
  ownerMemberKey: string | null;
  name: string;
  section: Database["public"]["Enums"]["monthly_budget_section"];
  /** The rule's total amount, distributed across `allocations`. */
  amount: number;
  allocationMode: Database["public"]["Enums"]["budget_rule_allocation_mode"];
  allocations: CleanBudgetRuleAllocation[];
  frequency: Database["public"]["Enums"]["recurring_frequency"];
  priority: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  /** Legacy v1 field: rules exported before multi-account allocations existed. Accepted during import (converted into a single allocation) but never written by new exports. */
  destinationAccountKey?: string;
  /** Legacy v1 field accepted during import but omitted from new exports. */
  destinationPotKey?: string | null;
  activeMonths: number[] | null;
  activeFromMonth: number | null;
  activeToMonth: number | null;
};

type CleanMonthlyBudgetRun = {
  key: string;
  budgetConfigKey: string;
  month: string;
  status: Database["public"]["Enums"]["monthly_budget_run_status"];
  incomeModeSnapshot: Database["public"]["Enums"]["household_income_mode"];
  remainingCashStrategySnapshot: Database["public"]["Enums"]["remaining_cash_strategy"];
  previewSnapshot: Json;
  createdAt: string;
  updatedAt: string;
};

type CleanMonthlyIncomeInput = {
  monthlyBudgetRunKey: string;
  memberKey: string | null;
  cashAccountKey: string;
  amount: number;
  availableMonth?: string;
  createdAt: string;
  updatedAt: string;
};

type CleanRecurringTransaction = {
  key: string;
  accountKey: string;
  categoryKey: string | null;
  potKey: string | null;
  ruleKind: Database["public"]["Enums"]["recurring_rule_kind"];
  expenseKind?: Database["public"]["Enums"]["recurring_expense_kind"] | null;
  destinationAccountKey: string | null;
  /** Legacy v1 field accepted during import but omitted from new exports. */
  destinationPotKey?: string | null;
  createdByMemberKey: string | null;
  title: string;
  notes: string | null;
  amount: number;
  type: Database["public"]["Enums"]["transaction_type"];
  frequency: Database["public"]["Enums"]["recurring_frequency"];
  excludedMonths: number[] | null;
  nextRun: string;
  lastRun: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

type CleanRecurringRunExecution = {
  key: string;
  recurringTransactionKey: string;
  scheduledFor: string;
  status: Database["public"]["Enums"]["recurring_execution_status"];
  skipReason: string | null;
  errorMessage: string | null;
  attemptedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

type CleanTransaction = {
  key: string;
  accountKey: string;
  categoryKey: string | null;
  potKey: string | null;
  transferGroupKey: string | null;
  monthlyBudgetRunKey: string | null;
  generatedByRuleKey: string | null;
  recurringExecutionKey: string | null;
  /** Monthly Budget rebuild (Phase 2) lineage -- the planned_item_occurrence / occurrence-destination leg this transaction was generated from, if any. Mirrors generatedByRuleKey/recurringExecutionKey's nullable-key convention above. */
  plannedItemOccurrenceKey: string | null;
  plannedItemOccurrenceDestinationKey: string | null;
  plannedItemTransactionRole:
    | Database['public']['Enums']['planned_item_transaction_role']
    | null;
  createdByMemberKey: string | null;
  budgetSection: Database["public"]["Enums"]["monthly_budget_section"] | null;
  title: string;
  merchantName: string | null;
  notes: string | null;
  amount: number;
  type: Database["public"]["Enums"]["transaction_type"];
  transactionDate: string;
  createdAt: string;
  updatedAt: string;
  /** transaction_tag_assignments for this transaction, by tag key. Absent in backups exported before tags. */
  tagKeys?: string[];
  /** transaction_allocations: funding sources of a split transaction (>= 2 rows summing to amount). Absent in older backups. */
  allocations?: CleanTransactionAllocation[];
  /** transaction_splits: per-category breakdown. Absent in older backups. */
  splits?: CleanTransactionSplit[];
};

type CleanTransactionAllocation = {
  sourceType: string;
  accountKey: string | null;
  potKey: string | null;
  amount: number;
  sortOrder: number;
};

type CleanTransactionSplit = {
  categoryKey: string | null;
  amount: number;
  notes: string | null;
  sortOrder: number;
};

type CleanAttachment = {
  transactionKey: string | null;
  uploadedByMemberKey: string | null;
  fileName: string;
  mimeType: string;
  fileSize: number;
  createdAt: string;
};

type CleanPlannedItemDestination = {
  key: string;
  destinationAccountKey: string;
  amount: number | null;
  percent: number | null;
  categoryKey: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

type CleanPlannedItem = {
  key: string;
  sourceAccountKey: string | null;
  categoryKey: string;
  ownerMemberKey: string | null;
  createdByMemberKey: string | null;
  name: string;
  direction: Database['public']['Enums']['planned_item_direction'];
  amount: number;
  isEstimate: boolean;
  allocationMode: Database['public']['Enums']['planned_item_allocation_mode'];
  recurrenceType: Database['public']['Enums']['planned_item_recurrence_type'];
  recurrenceMonths: number[] | null;
  recurrenceIntervalMonths: number | null;
  oneTimeMonth: string | null;
  startMonth: string | null;
  endMonth: string | null;
  isActive: boolean;
  definitionVersion: number;
  notes: string | null;
  deletedAt: string | null;
  destinations: CleanPlannedItemDestination[];
  createdAt: string;
  updatedAt: string;
};

type CleanPlannedItemOccurrenceDestination = {
  key: string;
  /** Null when the template destination it was resolved from has since been deleted -- the occurrence-destination itself still stands (on delete set null), same convention as generatedByRuleKey/recurringExecutionKey elsewhere in this file. */
  plannedItemDestinationKey: string | null;
  destinationAccountKey: string;
  amount: number;
  categoryKey: string | null;
  createdAt: string;
  updatedAt: string;
};

type CleanPlannedItemOccurrence = {
  key: string;
  plannedItemKey: string;
  month: string;
  status: Database['public']['Enums']['planned_item_occurrence_status'];
  expectedAmount: number;
  sourceAccountKey: string | null;
  categoryKey: string;
  isEstimate: boolean;
  sourceDefinitionVersion: number;
  isOverridden: boolean;
  confirmedAt: string | null;
  confirmedByMemberKey: string | null;
  destinations: CleanPlannedItemOccurrenceDestination[];
  /** Reconciliation link (planned_item_matches) inlined here, since it is a strict 1:1 with the occurrence -- null/absent whenever this occurrence has never been matched to a real transaction. */
  matchedTransactionKey: string | null;
  matchedByMemberKey: string | null;
  matchedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

type CleanMonthlyBudgetPeriod = {
  key: string;
  month: string;
  status: Database['public']['Enums']['monthly_budget_period_status'];
  confirmedAt: string | null;
  confirmedByMemberKey: string | null;
  createdAt: string;
  updatedAt: string;
};

type CleanMonthlyBudget = {
  configs: CleanBudgetConfig[];
  rules: CleanBudgetRule[];
  runs: CleanMonthlyBudgetRun[];
  incomeInputs: CleanMonthlyIncomeInput[];
};

export type HouseholdBackupFile = {
  schemaVersion: 1;
  exportedAt: string;
  sourceApp: "Kintally";
  household: CleanHousehold;
  members: CleanMember[];
  accounts: CleanAccount[];
  categories: CleanCategory[];
  transactionTags: CleanTransactionTag[];
  transactionReimbursements: CleanReimbursement[];
  savingPots: CleanSavingPot[];
  savingPotAccounts: CleanSavingPotAccount[];
  transactions: CleanTransaction[];
  recurringTransactions: CleanRecurringTransaction[];
  recurringRunExecutions: CleanRecurringRunExecution[];
  monthlyBudget: CleanMonthlyBudget;
  plannedItems: CleanPlannedItem[];
  plannedItemOccurrences: CleanPlannedItemOccurrence[];
  monthlyBudgetPeriods: CleanMonthlyBudgetPeriod[];
  attachments: CleanAttachment[];
};

export type HouseholdBackupImportSummary = {
  householdId: string;
  householdName: string;
  accounts: number;
  categories: number;
  transactions: number;
  savingPots: number;
  savingPotAccounts: number;
  recurringTransactions: number;
  recurringRunExecutions: number;
  budgetConfigs: number;
  budgetRules: number;
  budgetRuns: number;
  incomeInputs: number;
  plannedItems: number;
  plannedItemOccurrences: number;
  monthlyBudgetPeriods: number;
  skippedAttachments: number;
};

const rowSchema = z.record(z.string(), z.unknown());

const backupSchema = z.object({
  schemaVersion: z.literal(1),
  exportedAt: z.string(),
  // Accept backups exported before the app was renamed from SmartFinance to Kintally.
  sourceApp: z.union([z.literal("Kintally"), z.literal("SmartFinance")]),
  household: rowSchema,
  members: z.array(rowSchema),
  accounts: z.array(rowSchema),
  categories: z.array(rowSchema),
  // Additive (custom expense tags) -- defaulted so older backups still parse.
  transactionTags: z.array(rowSchema).default([]),
  transactionReimbursements: z.array(rowSchema).default([]),
  savingPots: z.array(rowSchema),
  savingPotAccounts: z.array(rowSchema),
  transactions: z.array(rowSchema),
  recurringTransactions: z.array(rowSchema),
  recurringRunExecutions: z.array(rowSchema).default([]),
  monthlyBudget: z.object({
    configs: z.array(rowSchema),
    rules: z.array(rowSchema),
    runs: z.array(rowSchema),
    incomeInputs: z.array(rowSchema),
  }),
  // Additive in the Phase 8 cleanup pass -- defaulted to [] so backups
  // exported before the planned-items rebuild still parse cleanly.
  plannedItems: z.array(rowSchema).default([]),
  plannedItemOccurrences: z.array(rowSchema).default([]),
  monthlyBudgetPeriods: z.array(rowSchema).default([]),
  attachments: z.array(rowSchema),
});

function newId() {
  return Crypto.randomUUID();
}

function normalizeEmail(value: string | null | undefined) {
  return value?.trim().toLowerCase() || null;
}

function isPresent<T>(value: T | null | undefined): value is T {
  return value != null;
}

function safeNamePart(value: string) {
  return (
    value
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "household"
  );
}

function makeKey(prefix: BackupKey, index: number) {
  return `${prefix}_${index + 1}`;
}

function buildKeyMap<T extends { id: string }>(rows: T[], prefix: BackupKey) {
  return new Map(rows.map((row, index) => [row.id, makeKey(prefix, index)]));
}

function buildTransferGroupKeyMap(rows: Transaction[]) {
  const ids = [
    ...new Set(
      rows
        .map((row) => row.transfer_group_id)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  return new Map(
    ids.map((id, index) => [id, makeKey("transfer_group", index)]),
  );
}

function keyFor(map: Map<string, string>, id: string | null | undefined) {
  if (!id) return null;
  return map.get(id) ?? null;
}

function newIdMap(rows: Array<{ key: string }>) {
  return new Map(rows.map((row) => [row.key, newId()]));
}

function idFor(map: Map<string, string>, key: string | null | undefined) {
  if (!key) return null;
  return map.get(key) ?? null;
}

function requireIdFor(map: Map<string, string>, key: string, label: string) {
  const id = map.get(key);
  if (!id) throw new Error(`Backup import could not map ${label}.`);
  return id;
}

function asBackupFile(input: unknown): HouseholdBackupFile {
  const parsed = backupSchema.parse(input);
  return parsed as unknown as HouseholdBackupFile;
}

function scrubJsonIds(value: Json, idToKey: Map<string, string>): Json {
  if (typeof value === "string") return idToKey.get(value) ?? value;
  if (Array.isArray(value))
    return value.map((item) => scrubJsonIds(item, idToKey));
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        item === undefined ? item : scrubJsonIds(item, idToKey),
      ]),
    ) as Json;
  }
  return value;
}

async function throwIfError<T>(
  promise: PromiseLike<{ data: T | null; error: unknown }>,
) {
  const result = await promise;
  if (result.error) throw result.error;
  return result.data;
}

async function fetchPaged<T>(
  buildQuery: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: unknown }>,
) {
  const pageSize = 1000;
  const rows: T[] = [];

  for (let from = 0; ; from += pageSize) {
    const to = from + pageSize - 1;
    const { data, error } = await buildQuery(from, to);
    if (error) throw error;

    const page = data ?? [];
    rows.push(...page);
    if (page.length < pageSize) break;
  }

  return rows;
}

async function insertMany<T extends TableName>(table: T, rows: InsertRow<T>[]) {
  if (rows.length === 0) return [];

  const inserted: TableRow<T>[] = [];
  const batchSize = 500;

  for (let index = 0; index < rows.length; index += batchSize) {
    const batch = rows.slice(index, index + batchSize);
    const data = await throwIfError(
      supabase
        .from(table)
        .insert(batch as any)
        .select("*"),
    );
    inserted.push(...((data ?? []) as TableRow<T>[]));
  }

  return inserted;
}

async function getCurrentProfile(userId: string) {
  const data = await throwIfError(
    supabase
      .from("profiles")
      .select("id, email, full_name")
      .eq("id", userId)
      .maybeSingle() as any,
  );

  return data as {
    id: string;
    email: string | null;
    full_name: string | null;
  } | null;
}

function getMemberFallbackMap(
  backup: HouseholdBackupFile,
  currentUserId: string,
  currentEmail: string | null,
) {
  const map = new Map<string, string>();

  for (const member of backup.members) {
    const memberEmail = normalizeEmail(member.email);
    if (member.isOwner || (currentEmail && memberEmail === currentEmail)) {
      map.set(member.key, currentUserId);
    }
  }

  return map;
}

function mapOwner(
  memberMap: Map<string, string>,
  memberKey: string | null | undefined,
) {
  if (!memberKey) return null;
  return memberMap.get(memberKey) ?? null;
}

function mapCreator(
  memberMap: Map<string, string>,
  memberKey: string | null | undefined,
  currentUserId: string,
) {
  if (!memberKey) return currentUserId;
  return memberMap.get(memberKey) ?? currentUserId;
}

function groupByTransactionId<T extends { transaction_id: string }>(rows: T[]) {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const group = groups.get(row.transaction_id) ?? [];
    group.push(row);
    groups.set(row.transaction_id, group);
  }
  return groups;
}

function buildCleanBackup(input: {
  household: Household;
  members: MemberWithProfile[];
  accounts: Account[];
  categories: Category[];
  transactionTags: TransactionTag[];
  transactionTagAssignments: TransactionTagAssignment[];
  transactionAllocations: TransactionAllocation[];
  transactionSplits: TransactionSplit[];
  transactionReimbursements: TransactionReimbursement[];
  savingPots: SavingPot[];
  savingPotAccounts: SavingPotAccount[];
  transactions: Transaction[];
  recurringTransactions: RecurringTransaction[];
  recurringRunExecutions: RecurringRunExecution[];
  budgetConfigs: BudgetConfig[];
  budgetRules: BudgetRule[];
  budgetRuleAllocations: BudgetRuleAllocation[];
  budgetRuns: MonthlyBudgetRun[];
  incomeInputs: MonthlyIncomeInput[];
  plannedItems: PlannedItem[];
  plannedItemDestinations: PlannedItemDestination[];
  plannedItemOccurrences: PlannedItemOccurrence[];
  plannedItemOccurrenceDestinations: PlannedItemOccurrenceDestination[];
  plannedItemMatches: PlannedItemMatch[];
  monthlyBudgetPeriods: MonthlyBudgetPeriod[];
  attachments: Attachment[];
}): HouseholdBackupFile {
  const memberKeyMap = buildKeyMap(
    input.members.map((member) => ({ id: member.user_id })),
    "member",
  );
  const accountKeyMap = buildKeyMap(input.accounts, "account");
  const categoryKeyMap = buildKeyMap(input.categories, "category");
  const potKeyMap = buildKeyMap(input.savingPots, "pot");
  const configKeyMap = buildKeyMap(input.budgetConfigs, "budget_config");
  const ruleKeyMap = buildKeyMap(input.budgetRules, "budget_rule");
  const runKeyMap = buildKeyMap(input.budgetRuns, "budget_run");
  const recurringKeyMap = buildKeyMap(input.recurringTransactions, "recurring");
  const recurringExecutionKeyMap = buildKeyMap(
    input.recurringRunExecutions,
    "recurring_execution",
  );
  const transactionKeyMap = buildKeyMap(input.transactions, "transaction");
  const transferGroupKeyMap = buildTransferGroupKeyMap(input.transactions);
  const tagKeyMap = buildKeyMap(input.transactionTags, "tag");
  const tagKeysByTransactionId = new Map<string, string[]>();
  for (const assignment of input.transactionTagAssignments) {
    const tagKey = keyFor(tagKeyMap, assignment.tag_id);
    if (!tagKey) continue;
    const current = tagKeysByTransactionId.get(assignment.transaction_id) ?? [];
    current.push(tagKey);
    tagKeysByTransactionId.set(assignment.transaction_id, current);
  }
  const allocationsByTransactionId = groupByTransactionId(input.transactionAllocations);
  const splitsByTransactionId = groupByTransactionId(input.transactionSplits);
  const plannedItemKeyMap = buildKeyMap(input.plannedItems, "planned_item");
  const plannedItemDestinationKeyMap = buildKeyMap(
    input.plannedItemDestinations,
    "planned_item_destination",
  );
  const plannedItemOccurrenceKeyMap = buildKeyMap(
    input.plannedItemOccurrences,
    "planned_item_occurrence",
  );
  const plannedItemOccurrenceDestinationKeyMap = buildKeyMap(
    input.plannedItemOccurrenceDestinations,
    "planned_item_occurrence_destination",
  );
  const monthlyBudgetPeriodKeyMap = buildKeyMap(
    input.monthlyBudgetPeriods,
    "monthly_budget_period",
  );

  const idToKey = new Map<string, string>([
    ...memberKeyMap,
    ...accountKeyMap,
    ...categoryKeyMap,
    ...potKeyMap,
    ...configKeyMap,
    ...ruleKeyMap,
    ...runKeyMap,
    ...recurringKeyMap,
    ...recurringExecutionKeyMap,
    ...transactionKeyMap,
    ...transferGroupKeyMap,
    ...plannedItemKeyMap,
    ...plannedItemDestinationKeyMap,
    ...plannedItemOccurrenceKeyMap,
    ...plannedItemOccurrenceDestinationKeyMap,
    ...monthlyBudgetPeriodKeyMap,
  ]);

  return {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    sourceApp: "Kintally",
    household: {
      name: input.household.name,
      incomeMode: input.household.income_mode,
      remainingCashStrategy: input.household.remaining_cash_strategy,
      fixedRemainingCashAmount: input.household.fixed_remaining_cash_amount,
      excessCashDistributionMethod:
        input.household.excess_cash_distribution_method,
    },
    members: input.members.map((member) => ({
      key: requireIdFor(memberKeyMap, member.user_id, "member key"),
      email: normalizeEmail(member.profile?.email),
      fullName: member.profile?.full_name ?? null,
      role: member.role,
      status: member.status,
      isOwner: member.user_id === input.household.owner_id,
      joinedAt: member.joined_at,
    })),
    accounts: input.accounts.map((account) => ({
      key: requireIdFor(accountKeyMap, account.id, "account key"),
      ownerMemberKey: keyFor(memberKeyMap, account.owner_profile_id),
      name: account.name,
      type: account.type,
      currency: account.currency,
      initialBalance: account.initial_balance,
      icon: account.icon,
      color: account.color,
      isArchived: account.is_archived,
      createdAt: account.created_at,
      updatedAt: account.updated_at,
    })),
    categories: input.categories.map((category) => ({
      key: requireIdFor(categoryKeyMap, category.id, "category key"),
      parentKey: keyFor(categoryKeyMap, category.parent_id),
      name: category.name,
      type: category.type,
      icon: category.icon,
      color: category.color,
      isDefault: category.is_default,
      isDiscretionary: category.is_discretionary,
      sortOrder: category.sort_order,
      isArchived: category.is_archived,
      createdAt: category.created_at,
      updatedAt: category.updated_at,
    })),
    savingPots: input.savingPots.map((pot) => ({
      key: requireIdFor(potKeyMap, pot.id, "pot key"),
      createdByMemberKey: keyFor(memberKeyMap, pot.created_by),
      name: pot.name,
      targetAmount: pot.target_amount,
      color: pot.color,
      icon: pot.icon,
      createdAt: pot.created_at,
      updatedAt: pot.updated_at,
    })),
    savingPotAccounts: input.savingPotAccounts
      .map((row) => {
        const potKey = keyFor(potKeyMap, row.pot_id);
        const accountKey = keyFor(accountKeyMap, row.account_id);
        if (!potKey || !accountKey) return null;
        return { potKey, accountKey, createdAt: row.created_at };
      })
      .filter(isPresent),
    transactions: input.transactions.map((transaction) => ({
      key: requireIdFor(transactionKeyMap, transaction.id, "transaction key"),
      accountKey: requireIdFor(
        accountKeyMap,
        transaction.account_id,
        "transaction account key",
      ),
      categoryKey: keyFor(categoryKeyMap, transaction.category_id),
      potKey: keyFor(potKeyMap, transaction.pot_id),
      transferGroupKey: keyFor(
        transferGroupKeyMap,
        transaction.transfer_group_id,
      ),
      monthlyBudgetRunKey: keyFor(runKeyMap, transaction.monthly_budget_run_id),
      generatedByRuleKey: keyFor(ruleKeyMap, transaction.generated_by_rule_id),
      recurringExecutionKey: keyFor(
        recurringExecutionKeyMap,
        transaction.recurring_execution_id,
      ),
      plannedItemOccurrenceKey: keyFor(
        plannedItemOccurrenceKeyMap,
        transaction.planned_item_occurrence_id,
      ),
      plannedItemOccurrenceDestinationKey: keyFor(
        plannedItemOccurrenceDestinationKeyMap,
        transaction.planned_item_occurrence_destination_id,
      ),
      plannedItemTransactionRole: transaction.planned_item_transaction_role,
      createdByMemberKey: keyFor(memberKeyMap, transaction.created_by),
      budgetSection: transaction.budget_section,
      title: transaction.title,
      merchantName: transaction.merchant_name,
      notes: transaction.notes,
      amount: transaction.amount,
      type: transaction.type,
      transactionDate: transaction.transaction_date,
      createdAt: transaction.created_at,
      updatedAt: transaction.updated_at,
      tagKeys: tagKeysByTransactionId.get(transaction.id) ?? [],
      allocations: (allocationsByTransactionId.get(transaction.id) ?? []).map((row) => ({
        sourceType: row.source_type,
        accountKey: keyFor(accountKeyMap, row.account_id),
        potKey: keyFor(potKeyMap, row.pot_id),
        amount: row.amount,
        sortOrder: row.sort_order,
      })),
      splits: (splitsByTransactionId.get(transaction.id) ?? []).map((row) => ({
        categoryKey: keyFor(categoryKeyMap, row.category_id),
        amount: row.amount,
        notes: row.notes,
        sortOrder: row.sort_order,
      })),
    })),
    transactionReimbursements: input.transactionReimbursements
      .map((row) => {
        const transactionKey = keyFor(transactionKeyMap, row.transaction_id);
        if (!transactionKey) return null;
        return {
          transactionKey,
          payerName: row.payer_name,
          amount: row.amount,
          note: row.note,
          sourceType: (row.source_type as "account" | "pot" | null) ?? null,
          accountKey: keyFor(accountKeyMap, row.account_id),
          potKey: keyFor(potKeyMap, row.pot_id),
          receivedOn: row.received_on ?? null,
          createdByMemberKey: keyFor(memberKeyMap, row.created_by),
          createdAt: row.created_at,
          updatedAt: row.updated_at,
        };
      })
      .filter(isPresent),
    transactionTags: input.transactionTags.map((tag) => ({
      key: requireIdFor(tagKeyMap, tag.id, "tag key"),
      name: tag.name,
      color: tag.color,
      createdByMemberKey: keyFor(memberKeyMap, tag.created_by),
      createdAt: tag.created_at,
      updatedAt: tag.updated_at,
    })),
    recurringTransactions: input.recurringTransactions.map((row) => ({
      key: requireIdFor(recurringKeyMap, row.id, "recurring key"),
      accountKey: requireIdFor(
        accountKeyMap,
        row.account_id,
        "recurring account key",
      ),
      categoryKey: keyFor(categoryKeyMap, row.category_id),
      potKey: keyFor(potKeyMap, row.pot_id),
      ruleKind: row.rule_kind,
      expenseKind: row.expense_kind,
      destinationAccountKey: keyFor(accountKeyMap, row.destination_account_id),
      createdByMemberKey: keyFor(memberKeyMap, row.created_by),
      title: row.title,
      notes: row.notes,
      amount: row.amount,
      type: row.type,
      frequency: row.frequency,
      excludedMonths: row.excluded_months,
      nextRun: row.next_run,
      lastRun: row.last_run,
      isActive: row.is_active,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    })),
    recurringRunExecutions: input.recurringRunExecutions
      .map((execution) => {
        const recurringTransactionKey = keyFor(
          recurringKeyMap,
          execution.recurring_transaction_id,
        );
        if (!recurringTransactionKey) return null;

        return {
          key: requireIdFor(
            recurringExecutionKeyMap,
            execution.id,
            "recurring execution key",
          ),
          recurringTransactionKey,
          scheduledFor: execution.scheduled_for,
          status: execution.status,
          skipReason: execution.skip_reason,
          errorMessage: execution.error_message,
          attemptedAt: execution.attempted_at,
          completedAt: execution.completed_at,
          createdAt: execution.created_at,
          updatedAt: execution.updated_at,
        };
      })
      .filter(isPresent),
    monthlyBudget: {
      configs: input.budgetConfigs.map((config) => ({
        key: requireIdFor(configKeyMap, config.id, "budget config key"),
        name: config.name,
        isActive: config.is_active,
        createdAt: config.created_at,
        updatedAt: config.updated_at,
      })),
      rules: input.budgetRules
        .map((rule) => {
          const budgetConfigKey = keyFor(configKeyMap, rule.budget_config_id);
          const sourceAccountKey = keyFor(
            accountKeyMap,
            rule.source_account_id,
          );
          if (!budgetConfigKey || !sourceAccountKey) return null;

          const allocations = input.budgetRuleAllocations
            .filter((allocation) => allocation.rule_id === rule.id)
            .sort((a, b) => a.sort_order - b.sort_order)
            .map((allocation) => {
              const destinationAccountKey = keyFor(accountKeyMap, allocation.destination_account_id);
              if (!destinationAccountKey) return null;

              return {
                destinationAccountKey,
                amount: allocation.amount,
                categoryKey: keyFor(categoryKeyMap, allocation.category_id),
                sortOrder: allocation.sort_order,
              };
            })
            .filter(isPresent);
          if (allocations.length === 0) return null;

          return {
            key: requireIdFor(ruleKeyMap, rule.id, "budget rule key"),
            budgetConfigKey,
            sourceAccountKey,
            ownerMemberKey: keyFor(memberKeyMap, rule.owner_member_id),
            name: rule.name,
            section: rule.section,
            amount: rule.amount,
            allocationMode: rule.allocation_mode,
            allocations,
            frequency: rule.frequency,
            priority: rule.priority,
            isActive: rule.is_active,
            activeMonths: rule.active_months,
            activeFromMonth: rule.active_from_month,
            activeToMonth: rule.active_to_month,
            createdAt: rule.created_at,
            updatedAt: rule.updated_at,
          };
        })
        .filter(isPresent),
      runs: input.budgetRuns
        .map((run) => {
          const budgetConfigKey = keyFor(configKeyMap, run.budget_config_id);
          if (!budgetConfigKey) return null;

          return {
            key: requireIdFor(runKeyMap, run.id, "budget run key"),
            budgetConfigKey,
            month: run.month,
            status: run.status,
            incomeModeSnapshot: run.income_mode_snapshot,
            remainingCashStrategySnapshot: run.remaining_cash_strategy_snapshot,
            previewSnapshot: scrubJsonIds(
              run.preview_snapshot as Json,
              idToKey,
            ),
            createdAt: run.created_at,
            updatedAt: run.updated_at,
          };
        })
        .filter(isPresent),
      incomeInputs: input.incomeInputs
        .map((row) => {
          const monthlyBudgetRunKey = keyFor(
            runKeyMap,
            row.monthly_budget_run_id,
          );
          const cashAccountKey = keyFor(accountKeyMap, row.cash_account_id);
          if (!monthlyBudgetRunKey || !cashAccountKey) return null;

          return {
            monthlyBudgetRunKey,
            memberKey: keyFor(memberKeyMap, row.member_id),
            cashAccountKey,
            amount: row.amount,
            availableMonth: row.available_month,
            createdAt: row.created_at,
            updatedAt: row.updated_at,
          };
        })
        .filter(isPresent),
    },
    plannedItems: input.plannedItems
      .map((item) => {
        const categoryKey = keyFor(categoryKeyMap, item.category_id);
        if (!categoryKey) return null;
        const sourceAccountKey = keyFor(accountKeyMap, item.source_account_id);
        if (item.direction === "outflow" && !sourceAccountKey) return null;

        const destinations = input.plannedItemDestinations
          .filter((destination) => destination.planned_item_id === item.id)
          .sort((a, b) => a.sort_order - b.sort_order)
          .map((destination) => {
            const destinationAccountKey = keyFor(
              accountKeyMap,
              destination.destination_account_id,
            );
            if (!destinationAccountKey) return null;

            return {
              key: requireIdFor(
                plannedItemDestinationKeyMap,
                destination.id,
                "planned item destination key",
              ),
              destinationAccountKey,
              amount: destination.amount,
              percent: destination.percent,
              categoryKey: keyFor(categoryKeyMap, destination.category_id),
              sortOrder: destination.sort_order,
              createdAt: destination.created_at,
              updatedAt: destination.updated_at,
            };
          })
          .filter(isPresent);

        return {
          key: requireIdFor(plannedItemKeyMap, item.id, "planned item key"),
          sourceAccountKey,
          categoryKey,
          ownerMemberKey: keyFor(memberKeyMap, item.owner_member_id),
          createdByMemberKey: keyFor(memberKeyMap, item.created_by),
          name: item.name,
          direction: item.direction,
          amount: item.amount,
          isEstimate: item.is_estimate,
          allocationMode: item.allocation_mode,
          recurrenceType: item.recurrence_type,
          recurrenceMonths: item.recurrence_months,
          recurrenceIntervalMonths: item.recurrence_interval_months,
          oneTimeMonth: item.one_time_month,
          startMonth: item.start_month,
          endMonth: item.end_month,
          isActive: item.is_active,
          definitionVersion: item.definition_version,
          notes: item.notes,
          deletedAt: item.deleted_at,
          destinations,
          createdAt: item.created_at,
          updatedAt: item.updated_at,
        };
      })
      .filter(isPresent),
    plannedItemOccurrences: input.plannedItemOccurrences
      .map((occurrence) => {
        const plannedItemKey = keyFor(plannedItemKeyMap, occurrence.planned_item_id);
        const categoryKey = keyFor(categoryKeyMap, occurrence.category_id);
        if (!plannedItemKey || !categoryKey) return null;

        const destinations = input.plannedItemOccurrenceDestinations
          .filter((destination) => destination.occurrence_id === occurrence.id)
          .map((destination) => {
            const destinationAccountKey = keyFor(
              accountKeyMap,
              destination.destination_account_id,
            );
            if (!destinationAccountKey) return null;

            return {
              key: requireIdFor(
                plannedItemOccurrenceDestinationKeyMap,
                destination.id,
                "planned item occurrence destination key",
              ),
              plannedItemDestinationKey: keyFor(
                plannedItemDestinationKeyMap,
                destination.planned_item_destination_id,
              ),
              destinationAccountKey,
              amount: destination.amount,
              categoryKey: keyFor(categoryKeyMap, destination.category_id),
              createdAt: destination.created_at,
              updatedAt: destination.updated_at,
            };
          })
          .filter(isPresent);

        const match = input.plannedItemMatches.find(
          (candidate) => candidate.occurrence_id === occurrence.id,
        );

        return {
          key: requireIdFor(
            plannedItemOccurrenceKeyMap,
            occurrence.id,
            "planned item occurrence key",
          ),
          plannedItemKey,
          month: occurrence.month,
          status: occurrence.status,
          expectedAmount: occurrence.expected_amount,
          sourceAccountKey: keyFor(accountKeyMap, occurrence.source_account_id),
          categoryKey,
          isEstimate: occurrence.is_estimate,
          sourceDefinitionVersion: occurrence.source_definition_version,
          isOverridden: occurrence.is_overridden,
          confirmedAt: occurrence.confirmed_at,
          confirmedByMemberKey: keyFor(memberKeyMap, occurrence.confirmed_by),
          destinations,
          matchedTransactionKey: match
            ? keyFor(transactionKeyMap, match.transaction_id)
            : null,
          matchedByMemberKey: match
            ? keyFor(memberKeyMap, match.matched_by)
            : null,
          matchedAt: match?.matched_at ?? null,
          createdAt: occurrence.created_at,
          updatedAt: occurrence.updated_at,
        };
      })
      .filter(isPresent),
    monthlyBudgetPeriods: input.monthlyBudgetPeriods.map((period) => ({
      key: requireIdFor(
        monthlyBudgetPeriodKeyMap,
        period.id,
        "monthly budget period key",
      ),
      month: period.month,
      status: period.status,
      confirmedAt: period.confirmed_at,
      confirmedByMemberKey: keyFor(memberKeyMap, period.confirmed_by),
      createdAt: period.created_at,
      updatedAt: period.updated_at,
    })),
    attachments: input.attachments.map((attachment) => ({
      transactionKey: keyFor(transactionKeyMap, attachment.transaction_id),
      uploadedByMemberKey: keyFor(memberKeyMap, attachment.uploaded_by),
      fileName: attachment.file_name,
      mimeType: attachment.mime_type,
      fileSize: attachment.file_size,
      createdAt: attachment.created_at,
    })),
  };
}

/** Must run after transactions (and accounts/pots) are inserted. Account rows recreate their linked income transaction server-side. */
function buildReimbursementInserts(
  backup: HouseholdBackupFile,
  householdId: string,
  currentUserId: string,
  transactionMap: Map<string, string>,
  accountMap: Map<string, string>,
  potMap: Map<string, string>,
  memberMap: Map<string, string>,
) {
  return (backup.transactionReimbursements ?? [])
    .map((row) => {
      const transactionId = idFor(transactionMap, row.transactionKey);
      if (!transactionId) return null;
      const accountId = row.sourceType === "account" ? idFor(accountMap, row.accountKey) : null;
      const potId = row.sourceType === "pot" ? idFor(potMap, row.potKey) : null;
      // A source that didn't survive the restore degrades to a
      // payer-name-only row rather than failing the whole import.
      const sourceType = accountId ? "account" : potId ? "pot" : null;
      return {
        household_id: householdId,
        transaction_id: transactionId,
        payer_name: row.payerName,
        amount: row.amount,
        note: row.note,
        source_type: sourceType,
        account_id: accountId,
        pot_id: potId,
        ...(row.receivedOn ? { received_on: row.receivedOn } : {}),
        created_by: mapCreator(memberMap, row.createdByMemberKey, currentUserId),
        created_at: row.createdAt,
        updated_at: row.updatedAt,
      };
    })
    .filter(isPresent);
}

function buildTransactionTagInserts(
  backup: HouseholdBackupFile,
  householdId: string,
  currentUserId: string,
  tagMap: Map<string, string>,
  memberMap: Map<string, string>,
) {
  return (backup.transactionTags ?? []).map((tag) => ({
    id: requireIdFor(tagMap, tag.key, "tag"),
    household_id: householdId,
    name: tag.name,
    color: tag.color,
    created_by: mapCreator(memberMap, tag.createdByMemberKey, currentUserId),
    created_at: tag.createdAt,
    updated_at: tag.updatedAt,
  }));
}

/** Must run after both tags and transactions are inserted (composite FKs to both). */
function buildTransactionTagAssignmentInserts(
  backup: HouseholdBackupFile,
  householdId: string,
  transactionMap: Map<string, string>,
  tagMap: Map<string, string>,
) {
  return backup.transactions.flatMap((transaction) => {
    const transactionId = idFor(transactionMap, transaction.key);
    if (!transactionId) return [];
    return [...new Set(transaction.tagKeys ?? [])]
      .map((tagKey) => idFor(tagMap, tagKey))
      .filter(isPresent)
      .map((tagId) => ({
        household_id: householdId,
        transaction_id: transactionId,
        tag_id: tagId,
      }));
  });
}

/** Must run after transactions are inserted (FK to transactions). */
function buildTransactionSplitInserts(
  backup: HouseholdBackupFile,
  householdId: string,
  transactionMap: Map<string, string>,
  categoryMap: Map<string, string>,
) {
  return backup.transactions.flatMap((transaction) => {
    const transactionId = idFor(transactionMap, transaction.key);
    if (!transactionId) return [];
    return (transaction.splits ?? []).map((split) => ({
      household_id: householdId,
      transaction_id: transactionId,
      category_id: idFor(categoryMap, split.categoryKey),
      amount: split.amount,
      notes: split.notes,
      sort_order: split.sortOrder,
    }));
  });
}

/**
 * One group per split transaction. The deferred integrity trigger checks each
 * transaction's allocations at commit, so a group must never straddle two
 * insert requests; the trigger also flips transactions.is_split to true.
 */
function buildTransactionAllocationGroups(
  backup: HouseholdBackupFile,
  householdId: string,
  transactionMap: Map<string, string>,
  accountMap: Map<string, string>,
  potMap: Map<string, string>,
) {
  return backup.transactions
    .map((transaction) => {
      const transactionId = idFor(transactionMap, transaction.key);
      if (!transactionId) return [];
      return (transaction.allocations ?? []).map((allocation) => ({
        household_id: householdId,
        transaction_id: transactionId,
        source_type: allocation.sourceType,
        account_id: idFor(accountMap, allocation.accountKey),
        pot_id: idFor(potMap, allocation.potKey),
        amount: allocation.amount,
        sort_order: allocation.sortOrder,
      }));
    })
    .filter((group) => group.length > 0);
}

async function insertAllocationGroups(
  groups: InsertRow<"transaction_allocations">[][],
) {
  const batchSize = 500;
  let batch: InsertRow<"transaction_allocations">[] = [];
  for (const group of groups) {
    if (batch.length > 0 && batch.length + group.length > batchSize) {
      await insertMany("transaction_allocations", batch);
      batch = [];
    }
    batch.push(...group);
  }
  await insertMany("transaction_allocations", batch);
}

function buildCategoryInserts(
  backup: HouseholdBackupFile,
  householdId: string,
  categoryMap: Map<string, string>,
) {
  return backup.categories.map((category) => ({
    id: requireIdFor(categoryMap, category.key, "category"),
    household_id: householdId,
    name: category.name,
    type: category.type,
    icon: category.icon,
    color: category.color,
    parent_id: idFor(categoryMap, category.parentKey),
    is_default: category.isDefault,
    is_discretionary: category.isDiscretionary ?? false,
    sort_order: category.sortOrder,
    is_archived: category.isArchived,
    created_at: category.createdAt,
    updated_at: category.updatedAt,
  }));
}

function buildAccountInserts(
  backup: HouseholdBackupFile,
  householdId: string,
  accountMap: Map<string, string>,
  memberMap: Map<string, string>,
) {
  return backup.accounts.map((account) => ({
    id: requireIdFor(accountMap, account.key, "account"),
    household_id: householdId,
    owner_profile_id: mapOwner(memberMap, account.ownerMemberKey),
    name: account.name,
    type: account.type,
    currency: account.currency,
    initial_balance: account.initialBalance,
    icon: account.icon,
    color: account.color,
    is_archived: account.isArchived,
    created_at: account.createdAt,
    updated_at: account.updatedAt,
  }));
}

function buildSavingPotInserts(
  backup: HouseholdBackupFile,
  householdId: string,
  currentUserId: string,
  potMap: Map<string, string>,
  memberMap: Map<string, string>,
) {
  return backup.savingPots.map((pot) => ({
    id: requireIdFor(potMap, pot.key, "saving pot"),
    household_id: householdId,
    name: pot.name,
    target_amount: pot.targetAmount,
    color: pot.color,
    icon: pot.icon,
    created_by: mapCreator(memberMap, pot.createdByMemberKey, currentUserId),
    created_at: pot.createdAt,
    updated_at: pot.updatedAt,
  }));
}

function buildSavingPotAccountInserts(
  backup: HouseholdBackupFile,
  potMap: Map<string, string>,
  accountMap: Map<string, string>,
) {
  return backup.savingPotAccounts
    .map((row) => {
      const potId = idFor(potMap, row.potKey);
      const accountId = idFor(accountMap, row.accountKey);
      if (!potId || !accountId) return null;
      return {
        pot_id: potId,
        account_id: accountId,
        created_at: row.createdAt,
      };
    })
    .filter(isPresent);
}

function buildBudgetConfigInserts(
  backup: HouseholdBackupFile,
  householdId: string,
  configMap: Map<string, string>,
) {
  let activeSeen = false;

  return backup.monthlyBudget.configs.map((config) => {
    const isActive = config.isActive && !activeSeen;
    if (isActive) activeSeen = true;

    return {
      id: requireIdFor(configMap, config.key, "budget config"),
      household_id: householdId,
      name: config.name,
      is_active: isActive,
      created_at: config.createdAt,
      updated_at: config.updatedAt,
    };
  });
}

/**
 * Every rule ships with an `allocations` array. Backups exported before
 * multi-account allocations existed (schema v1's original shape) instead
 * carried a single `destinationAccountKey`/`amount` pair directly on the
 * rule — normalize those into an equivalent single-allocation array so
 * older backup files still import cleanly.
 */
function normalizeRuleAllocations(rule: CleanBudgetRule): CleanBudgetRuleAllocation[] {
  if (rule.allocations && rule.allocations.length > 0) return rule.allocations;
  if (rule.destinationAccountKey) {
    return [{ destinationAccountKey: rule.destinationAccountKey, amount: rule.amount, sortOrder: 0 }];
  }
  return [];
}

function buildBudgetRuleInserts(
  backup: HouseholdBackupFile,
  ruleMap: Map<string, string>,
  configMap: Map<string, string>,
  accountMap: Map<string, string>,
  memberMap: Map<string, string>,
) {
  return backup.monthlyBudget.rules
    .map((rule) => {
      const budgetConfigId = idFor(configMap, rule.budgetConfigKey);
      const sourceAccountId = idFor(accountMap, rule.sourceAccountKey);
      if (!budgetConfigId || !sourceAccountId) return null;
      if (normalizeRuleAllocations(rule).length === 0) return null;

      return {
        id: requireIdFor(ruleMap, rule.key, "budget rule"),
        budget_config_id: budgetConfigId,
        name: rule.name,
        section: rule.section,
        source_account_id: sourceAccountId,
        owner_member_id: mapOwner(memberMap, rule.ownerMemberKey),
        amount: rule.amount,
        allocation_mode: rule.allocationMode ?? "equal_split",
        frequency: rule.frequency,
        priority: rule.priority,
        is_active: rule.isActive,
        // active_months is `not null default '{}'` -- unlike active_from/to
        // month it never accepts null, and an empty array is the DB's own
        // "no restriction" default.
        active_months: rule.activeMonths ?? [],
        active_from_month: rule.activeFromMonth ?? null,
        active_to_month: rule.activeToMonth ?? null,
        created_at: rule.createdAt,
        updated_at: rule.updatedAt,
      };
    })
    .filter(isPresent);
}

function buildBudgetRuleAllocationInserts(
  backup: HouseholdBackupFile,
  ruleMap: Map<string, string>,
  accountMap: Map<string, string>,
  categoryMap: Map<string, string>,
) {
  return backup.monthlyBudget.rules.flatMap((rule) => {
    const ruleId = idFor(ruleMap, rule.key);
    if (!ruleId) return [];

    return normalizeRuleAllocations(rule)
      .map((allocation, index) => {
        const destinationAccountId = idFor(accountMap, allocation.destinationAccountKey);
        if (!destinationAccountId) return null;

        return {
          rule_id: ruleId,
          destination_account_id: destinationAccountId,
          amount: allocation.amount,
          // Older backups (pre-category-support) never had this field, so
          // it's absent rather than null -- idFor(..., undefined) already
          // resolves to null, same as an explicit null would.
          category_id: idFor(categoryMap, allocation.categoryKey),
          sort_order: allocation.sortOrder ?? index,
        };
      })
      .filter(isPresent);
  });
}

function buildBudgetRunInserts(
  backup: HouseholdBackupFile,
  householdId: string,
  configMap: Map<string, string>,
  runMap: Map<string, string>,
) {
  return backup.monthlyBudget.runs
    .map((run) => {
      const budgetConfigId = idFor(configMap, run.budgetConfigKey);
      if (!budgetConfigId) return null;

      return {
        id: requireIdFor(runMap, run.key, "monthly budget run"),
        household_id: householdId,
        budget_config_id: budgetConfigId,
        month: run.month,
        status: run.status,
        income_mode_snapshot: run.incomeModeSnapshot,
        remaining_cash_strategy_snapshot: run.remainingCashStrategySnapshot,
        preview_snapshot: run.previewSnapshot,
        created_at: run.createdAt,
        updated_at: run.updatedAt,
      };
    })
    .filter(isPresent);
}

function buildIncomeInputInserts(
  backup: HouseholdBackupFile,
  currentUserId: string,
  runMap: Map<string, string>,
  accountMap: Map<string, string>,
  memberMap: Map<string, string>,
) {
  const byRunAndMember = new Map<string, InsertRow<"monthly_income_inputs">>();

  for (const input of backup.monthlyBudget.incomeInputs) {
    const runId = idFor(runMap, input.monthlyBudgetRunKey);
    const cashAccountId = idFor(accountMap, input.cashAccountKey);
    if (!runId || !cashAccountId) continue;

    const memberId = mapCreator(memberMap, input.memberKey, currentUserId);
    const runMonth = backup.monthlyBudget.runs.find(
      (run) => run.key === input.monthlyBudgetRunKey,
    )?.month;
    const key = `${runId}:${memberId}`;
    const existing = byRunAndMember.get(key);

    if (existing) {
      existing.amount =
        Number(existing.amount ?? 0) + Number(input.amount ?? 0);
      continue;
    }

    byRunAndMember.set(key, {
      id: newId(),
      monthly_budget_run_id: runId,
      member_id: memberId,
      cash_account_id: cashAccountId,
      amount: input.amount,
      available_month:
        input.availableMonth ??
        runMonth ??
        new Date().toISOString().slice(0, 7) + "-01",
      created_at: input.createdAt,
      updated_at: input.updatedAt,
    });
  }

  return [...byRunAndMember.values()];
}

function buildRecurringTransactionInserts(
  backup: HouseholdBackupFile,
  householdId: string,
  currentUserId: string,
  recurringMap: Map<string, string>,
  accountMap: Map<string, string>,
  categoryMap: Map<string, string>,
  potMap: Map<string, string>,
  memberMap: Map<string, string>,
) {
  return backup.recurringTransactions
    .map((row) => {
      const accountId = idFor(accountMap, row.accountKey);
      if (!accountId) return null;

      return {
        id: requireIdFor(recurringMap, row.key, "recurring transaction"),
        household_id: householdId,
        account_id: accountId,
        category_id: idFor(categoryMap, row.categoryKey),
        pot_id: idFor(potMap, row.potKey),
        rule_kind: row.ruleKind,
        expense_kind:
          row.ruleKind === "transaction" && row.type === "expense"
            ? (row.expenseKind ?? "other")
            : null,
        destination_account_id: idFor(accountMap, row.destinationAccountKey),
        destination_pot_id: idFor(potMap, row.destinationPotKey),
        title: row.title,
        notes: row.notes,
        amount: row.amount,
        type: row.type,
        frequency: row.frequency,
        // Same "not null default '{}'" column as budget_rules.active_months
        // above -- null isn't a valid value, empty array is the equivalent.
        excluded_months: row.excludedMonths ?? [],
        next_run: row.nextRun,
        last_run: row.lastRun,
        is_active: row.isActive,
        created_by: mapCreator(
          memberMap,
          row.createdByMemberKey,
          currentUserId,
        ),
        created_at: row.createdAt,
        updated_at: row.updatedAt,
      };
    })
    .filter(isPresent);
}

function buildRecurringRunExecutionInserts(
  backup: HouseholdBackupFile,
  householdId: string,
  recurringMap: Map<string, string>,
  executionMap: Map<string, string>,
) {
  return backup.recurringRunExecutions
    .map((execution) => {
      const recurringTransactionId = idFor(
        recurringMap,
        execution.recurringTransactionKey,
      );
      if (!recurringTransactionId) return null;

      return {
        id: requireIdFor(executionMap, execution.key, "recurring execution"),
        household_id: householdId,
        recurring_transaction_id: recurringTransactionId,
        scheduled_for: execution.scheduledFor,
        status: execution.status,
        skip_reason: execution.skipReason,
        error_message: execution.errorMessage,
        attempted_at: execution.attemptedAt,
        completed_at: execution.completedAt,
        created_at: execution.createdAt,
        updated_at: execution.updatedAt,
      };
    })
    .filter(isPresent);
}

function buildPlannedItemInserts(
  backup: HouseholdBackupFile,
  householdId: string,
  currentUserId: string,
  plannedItemMap: Map<string, string>,
  accountMap: Map<string, string>,
  categoryMap: Map<string, string>,
  memberMap: Map<string, string>,
) {
  return backup.plannedItems
    .map((item) => {
      const categoryId = idFor(categoryMap, item.categoryKey);
      if (!categoryId) return null;
      const sourceAccountId = idFor(accountMap, item.sourceAccountKey);
      if (item.direction === "outflow" && !sourceAccountId) return null;

      return {
        id: requireIdFor(plannedItemMap, item.key, "planned item"),
        household_id: householdId,
        name: item.name,
        direction: item.direction,
        amount: item.amount,
        source_account_id: sourceAccountId,
        category_id: categoryId,
        owner_member_id: mapOwner(memberMap, item.ownerMemberKey),
        is_estimate: item.isEstimate,
        allocation_mode: item.allocationMode,
        recurrence_type: item.recurrenceType,
        recurrence_months: item.recurrenceMonths,
        recurrence_interval_months: item.recurrenceIntervalMonths,
        one_time_month: item.oneTimeMonth,
        start_month: item.startMonth,
        end_month: item.endMonth,
        is_active: item.isActive,
        definition_version: item.definitionVersion ?? 1,
        notes: item.notes,
        deleted_at: item.deletedAt,
        created_by: mapCreator(memberMap, item.createdByMemberKey, currentUserId),
        created_at: item.createdAt,
        updated_at: item.updatedAt,
      };
    })
    .filter(isPresent);
}

function buildPlannedItemDestinationInserts(
  backup: HouseholdBackupFile,
  plannedItemMap: Map<string, string>,
  plannedItemDestinationMap: Map<string, string>,
  accountMap: Map<string, string>,
  categoryMap: Map<string, string>,
) {
  return backup.plannedItems.flatMap((item) => {
    const plannedItemId = idFor(plannedItemMap, item.key);
    if (!plannedItemId) return [];

    return item.destinations
      .map((destination) => {
        const destinationAccountId = idFor(
          accountMap,
          destination.destinationAccountKey,
        );
        if (!destinationAccountId) return null;

        return {
          id: requireIdFor(
            plannedItemDestinationMap,
            destination.key,
            "planned item destination",
          ),
          planned_item_id: plannedItemId,
          destination_account_id: destinationAccountId,
          amount: destination.amount,
          percent: destination.percent,
          category_id: idFor(categoryMap, destination.categoryKey),
          sort_order: destination.sortOrder,
          created_at: destination.createdAt,
          updated_at: destination.updatedAt,
        };
      })
      .filter(isPresent);
  });
}

function buildPlannedItemOccurrenceInserts(
  backup: HouseholdBackupFile,
  householdId: string,
  occurrenceMap: Map<string, string>,
  plannedItemMap: Map<string, string>,
  accountMap: Map<string, string>,
  categoryMap: Map<string, string>,
  memberMap: Map<string, string>,
) {
  return backup.plannedItemOccurrences
    .map((occurrence) => {
      const plannedItemId = idFor(plannedItemMap, occurrence.plannedItemKey);
      const categoryId = idFor(categoryMap, occurrence.categoryKey);
      if (!plannedItemId || !categoryId) return null;

      return {
        id: requireIdFor(occurrenceMap, occurrence.key, "planned item occurrence"),
        planned_item_id: plannedItemId,
        household_id: householdId,
        month: occurrence.month,
        status: occurrence.status,
        expected_amount: occurrence.expectedAmount,
        source_account_id: idFor(accountMap, occurrence.sourceAccountKey),
        category_id: categoryId,
        is_estimate: occurrence.isEstimate,
        source_definition_version: occurrence.sourceDefinitionVersion,
        is_overridden: occurrence.isOverridden,
        confirmed_at: occurrence.confirmedAt,
        confirmed_by: mapOwner(memberMap, occurrence.confirmedByMemberKey),
        created_at: occurrence.createdAt,
        updated_at: occurrence.updatedAt,
      };
    })
    .filter(isPresent);
}

function buildPlannedItemOccurrenceDestinationInserts(
  backup: HouseholdBackupFile,
  occurrenceMap: Map<string, string>,
  occurrenceDestinationMap: Map<string, string>,
  plannedItemDestinationMap: Map<string, string>,
  accountMap: Map<string, string>,
  categoryMap: Map<string, string>,
) {
  return backup.plannedItemOccurrences.flatMap((occurrence) => {
    const occurrenceId = idFor(occurrenceMap, occurrence.key);
    if (!occurrenceId) return [];

    return occurrence.destinations
      .map((destination) => {
        const destinationAccountId = idFor(
          accountMap,
          destination.destinationAccountKey,
        );
        if (!destinationAccountId) return null;

        return {
          id: requireIdFor(
            occurrenceDestinationMap,
            destination.key,
            "planned item occurrence destination",
          ),
          occurrence_id: occurrenceId,
          planned_item_destination_id: idFor(
            plannedItemDestinationMap,
            destination.plannedItemDestinationKey,
          ),
          destination_account_id: destinationAccountId,
          amount: destination.amount,
          category_id: idFor(categoryMap, destination.categoryKey),
          created_at: destination.createdAt,
          updated_at: destination.updatedAt,
        };
      })
      .filter(isPresent);
  });
}

/** One row per matched occurrence -- see CleanPlannedItemOccurrence's doc comment for why the match is inlined on the occurrence rather than backed by its own top-level array. Must run after transactions are inserted (transactionMap only resolves once real rows exist), and after occurrences are inserted. */
function buildPlannedItemMatchInserts(
  backup: HouseholdBackupFile,
  occurrenceMap: Map<string, string>,
  transactionMap: Map<string, string>,
  memberMap: Map<string, string>,
) {
  return backup.plannedItemOccurrences
    .map((occurrence) => {
      if (!occurrence.matchedTransactionKey) return null;
      const occurrenceId = idFor(occurrenceMap, occurrence.key);
      const transactionId = idFor(transactionMap, occurrence.matchedTransactionKey);
      if (!occurrenceId || !transactionId) return null;

      return {
        id: newId(),
        occurrence_id: occurrenceId,
        transaction_id: transactionId,
        matched_by: mapOwner(memberMap, occurrence.matchedByMemberKey),
        matched_at: occurrence.matchedAt ?? new Date().toISOString(),
      };
    })
    .filter(isPresent);
}

function buildMonthlyBudgetPeriodInserts(
  backup: HouseholdBackupFile,
  householdId: string,
  periodMap: Map<string, string>,
  memberMap: Map<string, string>,
) {
  return backup.monthlyBudgetPeriods.map((period) => ({
    id: requireIdFor(periodMap, period.key, "monthly budget period"),
    household_id: householdId,
    month: period.month,
    status: period.status,
    confirmed_at: period.confirmedAt,
    confirmed_by: mapOwner(memberMap, period.confirmedByMemberKey),
    created_at: period.createdAt,
    updated_at: period.updatedAt,
  }));
}

function buildTransactionInserts(
  backup: HouseholdBackupFile,
  householdId: string,
  currentUserId: string,
  transactionMap: Map<string, string>,
  accountMap: Map<string, string>,
  categoryMap: Map<string, string>,
  potMap: Map<string, string>,
  runMap: Map<string, string>,
  ruleMap: Map<string, string>,
  executionMap: Map<string, string>,
  transferGroupMap: Map<string, string>,
  memberMap: Map<string, string>,
  occurrenceMap: Map<string, string>,
  occurrenceDestinationMap: Map<string, string>,
) {
  return backup.transactions
    .map((transaction) => {
      const accountId = idFor(accountMap, transaction.accountKey);
      if (!accountId) return null;

      return {
        id: requireIdFor(transactionMap, transaction.key, "transaction"),
        household_id: householdId,
        account_id: accountId,
        category_id: idFor(categoryMap, transaction.categoryKey),
        pot_id: idFor(potMap, transaction.potKey),
        transfer_group_id: idFor(
          transferGroupMap,
          transaction.transferGroupKey,
        ),
        monthly_budget_run_id: idFor(runMap, transaction.monthlyBudgetRunKey),
        generated_by_rule_id: idFor(ruleMap, transaction.generatedByRuleKey),
        recurring_execution_id: idFor(
          executionMap,
          transaction.recurringExecutionKey,
        ),
        planned_item_occurrence_id: idFor(
          occurrenceMap,
          transaction.plannedItemOccurrenceKey,
        ),
        planned_item_occurrence_destination_id: idFor(
          occurrenceDestinationMap,
          transaction.plannedItemOccurrenceDestinationKey,
        ),
        planned_item_transaction_role: transaction.plannedItemTransactionRole,
        budget_section: transaction.budgetSection,
        title: transaction.title,
        merchant_name: transaction.merchantName ?? null,
        notes: transaction.notes,
        amount: transaction.amount,
        type: transaction.type,
        transaction_date: transaction.transactionDate,
        created_by: mapCreator(
          memberMap,
          transaction.createdByMemberKey,
          currentUserId,
        ),
        created_at: transaction.createdAt,
        updated_at: transaction.updatedAt,
      };
    })
    .filter(isPresent);
}

export class HouseholdBackupService {
  async exportHouseholdBackup(
    householdId: string,
  ): Promise<HouseholdBackupFile> {
    const household = await throwIfError(
      supabase.from("households").select("*").eq("id", householdId).single(),
    );

    if (!household) throw new Error("Household not found.");

    const [
      members,
      accounts,
      categories,
      transactionTags,
      transactionTagAssignments,
      transactionAllocations,
      transactionSplits,
      transactionReimbursements,
      savingPots,
      allTransactions,
      recurringTransactions,
      budgetConfigs,
      budgetRuns,
      plannedItems,
      plannedItemOccurrences,
      monthlyBudgetPeriods,
    ] = await Promise.all([
      fetchPaged<MemberWithProfile>(
        (from, to) =>
          supabase
            .from("household_members")
            .select(
              "*, profile:profiles!household_members_user_id_fkey(email, full_name)",
            )
            .eq("household_id", householdId)
            .order("joined_at", { ascending: true })
            .range(from, to) as any,
      ),
      fetchPaged<Account>(
        (from, to) =>
          supabase
            .from("accounts")
            .select("*")
            .eq("household_id", householdId)
            .order("created_at", { ascending: true })
            .range(from, to) as any,
      ),
      fetchPaged<Category>(
        (from, to) =>
          supabase
            .from("categories")
            .select("*")
            .eq("household_id", householdId)
            .order("created_at", { ascending: true })
            .range(from, to) as any,
      ),
      fetchPaged<TransactionTag>(
        (from, to) =>
          supabase
            .from("transaction_tags")
            .select("*")
            .eq("household_id", householdId)
            .order("created_at", { ascending: true })
            .range(from, to) as any,
      ),
      fetchPaged<TransactionTagAssignment>(
        (from, to) =>
          supabase
            .from("transaction_tag_assignments")
            .select("*")
            .eq("household_id", householdId)
            .order("created_at", { ascending: true })
            .range(from, to) as any,
      ),
      fetchPaged<TransactionAllocation>(
        (from, to) =>
          supabase
            .from("transaction_allocations")
            .select("*")
            .eq("household_id", householdId)
            .order("id", { ascending: true })
            .range(from, to) as any,
      ),
      fetchPaged<TransactionSplit>(
        (from, to) =>
          supabase
            .from("transaction_splits")
            .select("*")
            .eq("household_id", householdId)
            .order("id", { ascending: true })
            .range(from, to) as any,
      ),
      fetchPaged<TransactionReimbursement>(
        (from, to) =>
          supabase
            .from("transaction_reimbursements")
            .select("*")
            .eq("household_id", householdId)
            .order("created_at", { ascending: true })
            .range(from, to) as any,
      ),
      fetchPaged<SavingPot>(
        (from, to) =>
          supabase
            .from("saving_pots")
            .select("*")
            .eq("household_id", householdId)
            .order("created_at", { ascending: true })
            .range(from, to) as any,
      ),
      fetchPaged<Transaction>(
        (from, to) =>
          supabase
            .from("transactions")
            .select("*")
            .eq("household_id", householdId)
            .order("created_at", { ascending: true })
            .range(from, to) as any,
      ),
      fetchPaged<RecurringTransaction>(
        (from, to) =>
          supabase
            .from("recurring_transactions")
            .select("*")
            .eq("household_id", householdId)
            .order("created_at", { ascending: true })
            .range(from, to) as any,
      ),
      fetchPaged<BudgetConfig>(
        (from, to) =>
          supabase
            .from("budget_configs")
            .select("*")
            .eq("household_id", householdId)
            .order("created_at", { ascending: true })
            .range(from, to) as any,
      ),
      fetchPaged<MonthlyBudgetRun>(
        (from, to) =>
          supabase
            .from("monthly_budget_runs")
            .select("*")
            .eq("household_id", householdId)
            .order("created_at", { ascending: true })
            .range(from, to) as any,
      ),
      fetchPaged<PlannedItem>(
        (from, to) =>
          supabase
            .from("planned_items")
            .select("*")
            .eq("household_id", householdId)
            .order("created_at", { ascending: true })
            .range(from, to) as any,
      ),
      fetchPaged<PlannedItemOccurrence>(
        (from, to) =>
          supabase
            .from("planned_item_occurrences")
            .select("*")
            .eq("household_id", householdId)
            .order("created_at", { ascending: true })
            .range(from, to) as any,
      ),
      fetchPaged<MonthlyBudgetPeriod>(
        (from, to) =>
          supabase
            .from("monthly_budget_periods")
            .select("*")
            .eq("household_id", householdId)
            .order("created_at", { ascending: true })
            .range(from, to) as any,
      ),
    ]);

    // Income rows generated by reimbursements are derived data -- restoring
    // the reimbursement recreates them, so exporting them too would double
    // the money on import.
    const transactions = allTransactions.filter((transaction) => !transaction.reimbursement_id);
    const potIds = savingPots.map((pot) => pot.id);
    const transactionIds = transactions.map((transaction) => transaction.id);
    const budgetConfigIds = budgetConfigs.map((config) => config.id);
    const budgetRunIds = budgetRuns.map((run) => run.id);
    const recurringTransactionIds = recurringTransactions.map(
      (transaction) => transaction.id,
    );
    const plannedItemIds = plannedItems.map((item) => item.id);
    const plannedItemOccurrenceIds = plannedItemOccurrences.map(
      (occurrence) => occurrence.id,
    );

    const [
      savingPotAccounts,
      attachments,
      budgetRules,
      incomeInputs,
      recurringRunExecutions,
      plannedItemDestinations,
      plannedItemOccurrenceDestinations,
      plannedItemMatches,
    ] = await Promise.all([
      potIds.length
        ? fetchPaged<SavingPotAccount>(
            (from, to) =>
              supabase
                .from("saving_pot_accounts")
                .select("*")
                .in("pot_id", potIds)
                .order("created_at", { ascending: true })
                .range(from, to) as any,
          )
        : Promise.resolve([]),
      transactionIds.length
        ? fetchPaged<Attachment>(
            (from, to) =>
              supabase
                .from("attachments")
                .select("*")
                .in("transaction_id", transactionIds)
                .order("created_at", { ascending: true })
                .range(from, to) as any,
          )
        : Promise.resolve([]),
      budgetConfigIds.length
        ? fetchPaged<BudgetRule>(
            (from, to) =>
              supabase
                .from("budget_rules")
                .select("*")
                .in("budget_config_id", budgetConfigIds)
                .is("deleted_at", null)
                .order("priority", { ascending: true })
                .range(from, to) as any,
          )
        : Promise.resolve([]),
      budgetRunIds.length
        ? fetchPaged<MonthlyIncomeInput>(
            (from, to) =>
              supabase
                .from("monthly_income_inputs")
                .select("*")
                .in("monthly_budget_run_id", budgetRunIds)
                .order("created_at", { ascending: true })
                .range(from, to) as any,
          )
        : Promise.resolve([]),
      recurringTransactionIds.length
        ? fetchPaged<RecurringRunExecution>(
            (from, to) =>
              supabase
                .from("recurring_run_executions")
                .select("*")
                .in("recurring_transaction_id", recurringTransactionIds)
                .order("scheduled_for", { ascending: true })
                .range(from, to) as any,
          )
        : Promise.resolve([]),
      plannedItemIds.length
        ? fetchPaged<PlannedItemDestination>(
            (from, to) =>
              supabase
                .from("planned_item_destinations")
                .select("*")
                .in("planned_item_id", plannedItemIds)
                .order("sort_order", { ascending: true })
                .range(from, to) as any,
          )
        : Promise.resolve([]),
      plannedItemOccurrenceIds.length
        ? fetchPaged<PlannedItemOccurrenceDestination>(
            (from, to) =>
              supabase
                .from("planned_item_occurrence_destinations")
                .select("*")
                .in("occurrence_id", plannedItemOccurrenceIds)
                .order("created_at", { ascending: true })
                .range(from, to) as any,
          )
        : Promise.resolve([]),
      plannedItemOccurrenceIds.length
        ? fetchPaged<PlannedItemMatch>(
            (from, to) =>
              supabase
                .from("planned_item_matches")
                .select("*")
                .in("occurrence_id", plannedItemOccurrenceIds)
                .order("matched_at", { ascending: true })
                .range(from, to) as any,
          )
        : Promise.resolve([]),
    ]);

    const budgetRuleIds = budgetRules.map((rule) => rule.id);
    const budgetRuleAllocations = budgetRuleIds.length
      ? await fetchPaged<BudgetRuleAllocation>(
          (from, to) =>
            supabase
              .from("budget_rule_allocations")
              .select("*")
              .in("rule_id", budgetRuleIds)
              .order("sort_order", { ascending: true })
              .range(from, to) as any,
        )
      : [];

    return buildCleanBackup({
      household,
      members,
      accounts,
      categories,
      transactionTags,
      transactionTagAssignments,
      transactionAllocations,
      transactionSplits,
      transactionReimbursements,
      savingPots,
      savingPotAccounts,
      transactions,
      recurringTransactions,
      recurringRunExecutions,
      budgetConfigs,
      budgetRules,
      budgetRuleAllocations,
      budgetRuns,
      incomeInputs,
      plannedItems,
      plannedItemDestinations,
      plannedItemOccurrences,
      plannedItemOccurrenceDestinations,
      plannedItemMatches,
      monthlyBudgetPeriods,
      attachments,
    });
  }

  getExportFileName(
    backup: Pick<HouseholdBackupFile, "household" | "exportedAt">,
  ) {
    const day = backup.exportedAt.slice(0, 10);
    return `kintally-household-${safeNamePart(backup.household.name)}-${day}.json`;
  }

  parseBackup(input: unknown) {
    return asBackupFile(input);
  }

  getBackupCounts(backup: HouseholdBackupFile) {
    return {
      accounts: backup.accounts.length,
      categories: backup.categories.length,
      transactions: backup.transactions.length,
      savingPots: backup.savingPots.length,
      savingPotAccounts: backup.savingPotAccounts.length,
      recurringTransactions: backup.recurringTransactions.length,
      recurringRunExecutions: backup.recurringRunExecutions.length,
      budgetConfigs: backup.monthlyBudget.configs.length,
      budgetRules: backup.monthlyBudget.rules.length,
      budgetRuns: backup.monthlyBudget.runs.length,
      incomeInputs: backup.monthlyBudget.incomeInputs.length,
      plannedItems: backup.plannedItems.length,
      plannedItemOccurrences: backup.plannedItemOccurrences.length,
      monthlyBudgetPeriods: backup.monthlyBudgetPeriods.length,
      skippedAttachments: backup.attachments.length,
    };
  }

  async importHouseholdBackup(
    input: HouseholdBackupFile,
    currentUserId: string,
  ): Promise<HouseholdBackupImportSummary> {
    const backup = asBackupFile(input);
    const currentProfile = await getCurrentProfile(currentUserId);
    const currentEmail = normalizeEmail(currentProfile?.email);
    const memberMap = getMemberFallbackMap(backup, currentUserId, currentEmail);

    const importedHousehold = await householdsService.createHousehold(
      `${backup.household.name} import`,
    );
    const householdId = importedHousehold.id;

    await throwIfError(
      supabase
        .from("categories")
        .delete()
        .eq("household_id", householdId)
        .eq("is_default", true),
    );

    await throwIfError(
      supabase
        .from("households")
        .update({
          income_mode: backup.household.incomeMode,
          remaining_cash_strategy: backup.household.remainingCashStrategy,
          fixed_remaining_cash_amount:
            backup.household.fixedRemainingCashAmount,
          excess_cash_distribution_method:
            backup.household.excessCashDistributionMethod,
        })
        .eq("id", householdId)
        .select()
        .single(),
    );

    const accountMap = newIdMap(backup.accounts);
    const categoryMap = newIdMap(backup.categories);
    const potMap = newIdMap(backup.savingPots);
    const configMap = newIdMap(backup.monthlyBudget.configs);
    const ruleMap = newIdMap(backup.monthlyBudget.rules);
    const runMap = newIdMap(backup.monthlyBudget.runs);
    const recurringMap = newIdMap(backup.recurringTransactions);
    const recurringExecutionMap = newIdMap(backup.recurringRunExecutions);
    const transactionMap = newIdMap(backup.transactions);
    const tagMap = newIdMap(backup.transactionTags ?? []);
    const plannedItemMap = newIdMap(backup.plannedItems);
    const plannedItemDestinationMap = newIdMap(
      backup.plannedItems.flatMap((item) => item.destinations),
    );
    const plannedItemOccurrenceMap = newIdMap(backup.plannedItemOccurrences);
    const plannedItemOccurrenceDestinationMap = newIdMap(
      backup.plannedItemOccurrences.flatMap((occurrence) => occurrence.destinations),
    );
    const monthlyBudgetPeriodMap = newIdMap(backup.monthlyBudgetPeriods);
    const transferGroupMap = new Map(
      [
        ...new Set(
          backup.transactions
            .map((transaction) => transaction.transferGroupKey)
            .filter(isPresent),
        ),
      ].map((key) => [key, newId()]),
    );

    const categories = await insertMany(
      "categories",
      buildCategoryInserts(backup, householdId, categoryMap),
    );
    const accounts = await insertMany(
      "accounts",
      buildAccountInserts(backup, householdId, accountMap, memberMap),
    );
    await insertMany(
      "transaction_tags",
      buildTransactionTagInserts(backup, householdId, currentUserId, tagMap, memberMap),
    );
    const savingPots = await insertMany(
      "saving_pots",
      buildSavingPotInserts(
        backup,
        householdId,
        currentUserId,
        potMap,
        memberMap,
      ),
    );
    const savingPotAccounts = await insertMany(
      "saving_pot_accounts",
      buildSavingPotAccountInserts(backup, potMap, accountMap),
    );
    const budgetConfigs = await insertMany(
      "budget_configs",
      buildBudgetConfigInserts(backup, householdId, configMap),
    );
    const budgetRules = await insertMany(
      "budget_rules",
      buildBudgetRuleInserts(
        backup,
        ruleMap,
        configMap,
        accountMap,
        memberMap,
      ),
    );
    await insertMany(
      "budget_rule_allocations",
      buildBudgetRuleAllocationInserts(backup, ruleMap, accountMap, categoryMap),
    );
    const budgetRuns = await insertMany(
      "monthly_budget_runs",
      buildBudgetRunInserts(backup, householdId, configMap, runMap),
    );
    const incomeInputs = await insertMany(
      "monthly_income_inputs",
      buildIncomeInputInserts(
        backup,
        currentUserId,
        runMap,
        accountMap,
        memberMap,
      ),
    );
    const recurringTransactions = await insertMany(
      "recurring_transactions",
      buildRecurringTransactionInserts(
        backup,
        householdId,
        currentUserId,
        recurringMap,
        accountMap,
        categoryMap,
        potMap,
        memberMap,
      ),
    );
    const recurringRunExecutions = await insertMany(
      "recurring_run_executions",
      buildRecurringRunExecutionInserts(
        backup,
        householdId,
        recurringMap,
        recurringExecutionMap,
      ),
    );
    const plannedItems = await insertMany(
      "planned_items",
      buildPlannedItemInserts(
        backup,
        householdId,
        currentUserId,
        plannedItemMap,
        accountMap,
        categoryMap,
        memberMap,
      ),
    );
    await insertMany(
      "planned_item_destinations",
      buildPlannedItemDestinationInserts(
        backup,
        plannedItemMap,
        plannedItemDestinationMap,
        accountMap,
        categoryMap,
      ),
    );
    const plannedItemOccurrences = await insertMany(
      "planned_item_occurrences",
      buildPlannedItemOccurrenceInserts(
        backup,
        householdId,
        plannedItemOccurrenceMap,
        plannedItemMap,
        accountMap,
        categoryMap,
        memberMap,
      ),
    );
    await insertMany(
      "planned_item_occurrence_destinations",
      buildPlannedItemOccurrenceDestinationInserts(
        backup,
        plannedItemOccurrenceMap,
        plannedItemOccurrenceDestinationMap,
        plannedItemDestinationMap,
        accountMap,
        categoryMap,
      ),
    );
    const monthlyBudgetPeriods = await insertMany(
      "monthly_budget_periods",
      buildMonthlyBudgetPeriodInserts(
        backup,
        householdId,
        monthlyBudgetPeriodMap,
        memberMap,
      ),
    );

    const transactions = await insertMany(
      "transactions",
      buildTransactionInserts(
        backup,
        householdId,
        currentUserId,
        transactionMap,
        accountMap,
        categoryMap,
        potMap,
        runMap,
        ruleMap,
        recurringExecutionMap,
        transferGroupMap,
        memberMap,
        plannedItemOccurrenceMap,
        plannedItemOccurrenceDestinationMap,
      ),
    );

    await insertMany(
      "transaction_splits",
      buildTransactionSplitInserts(backup, householdId, transactionMap, categoryMap),
    );
    await insertAllocationGroups(
      buildTransactionAllocationGroups(backup, householdId, transactionMap, accountMap, potMap),
    );

    await insertMany(
      "transaction_reimbursements",
      buildReimbursementInserts(
        backup,
        householdId,
        currentUserId,
        transactionMap,
        accountMap,
        potMap,
        memberMap,
      ),
    );
    await insertMany(
      "transaction_tag_assignments",
      buildTransactionTagAssignmentInserts(backup, householdId, transactionMap, tagMap),
    );

    // Reconciliation links (planned_item_matches) must be inserted after
    // transactions exist, since each match row's transaction_id FK
    // requires the real transaction row to already be in the database.
    await insertMany(
      "planned_item_matches",
      buildPlannedItemMatchInserts(
        backup,
        plannedItemOccurrenceMap,
        transactionMap,
        memberMap,
      ),
    );

    await householdsService.setDefaultHousehold(householdId);

    return {
      householdId,
      householdName: importedHousehold.name,
      accounts: accounts.length,
      categories: categories.length,
      transactions: transactions.length,
      savingPots: savingPots.length,
      savingPotAccounts: savingPotAccounts.length,
      recurringTransactions: recurringTransactions.length,
      recurringRunExecutions: recurringRunExecutions.length,
      budgetConfigs: budgetConfigs.length,
      budgetRules: budgetRules.length,
      budgetRuns: budgetRuns.length,
      incomeInputs: incomeInputs.length,
      plannedItems: plannedItems.length,
      plannedItemOccurrences: plannedItemOccurrences.length,
      monthlyBudgetPeriods: monthlyBudgetPeriods.length,
      skippedAttachments: backup.attachments.length,
    };
  }
}

export const householdBackupService = new HouseholdBackupService();
