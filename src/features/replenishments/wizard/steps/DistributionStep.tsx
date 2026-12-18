import { useEffect, useMemo, useState } from "react";
import { View, Text, StyleSheet } from "react-native";
import { useTranslation } from "react-i18next";

import { Card, Field, Section, formatCurrency } from "@/components/migrated-page";
import { SegmentedControl } from "@/components/segmented-control";
import { parseAmountInput } from "@/features/transactions/utils/transaction-draft";
import { displayCurrency } from "@/shared/lib/mask-currency";
import { usePrivacyStore } from "@/stores/privacyStore";
import { spacing } from "@/theme/spacing";
import { typography } from "@/theme/typography";
import { useTheme } from "@/theme/ThemeProvider";
import { fromCents, toCents } from "../../algorithm/money";
import type { ManualRow } from "../../algorithm/manual-allocation";
import type { SettlementUnitSource } from "../../algorithm/settlement";
import type { ReplenishmentSourceDraft } from "../../types";
import { UnitSplitEditor, type DistributionUnit } from "./UnitSplitEditor";

export type DistributionMode = "auto" | "manual";

/** Splits `totalCents` proportionally to each source's available balance
 * (falls back to an even split when nobody has a positive balance), always
 * summing back to exactly `totalCents` -- the last source absorbs whatever
 * cent the proportional rounding would otherwise drop or add, matching the
 * integer-cents remainder handling already used elsewhere in this codebase
 * (see budget_rule_allocations' equal-split remainder distribution). */
function suggestSplit(
  sources: ReplenishmentSourceDraft[],
  totalCents: number,
): number[] {
  if (sources.length === 0) return [];
  const weights = sources.map((source) => Math.max(0, toCents(source.availableAmount)));
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);

  const shares =
    totalWeight > 0
      ? weights.map((weight) => Math.floor((weight / totalWeight) * totalCents))
      : sources.map(() => Math.floor(totalCents / sources.length));

  const distributed = shares.reduce((sum, share) => sum + share, 0);
  const remainder = totalCents - distributed;
  if (shares.length > 0) shares[shares.length - 1] += remainder;
  return shares;
}

export function DistributionStep({
  mode,
  onChangeMode,
  totalAmount,
  sources,
  onChangeSources,
  units,
  autoAssignments,
  manualRows,
  onChangeUnitRows,
  newKey,
  accounts,
  members,
  excludedAccountIds,
  accountLabelById,
}: {
  mode: DistributionMode;
  onChangeMode: (mode: DistributionMode) => void;
  totalAmount: number;
  sources: ReplenishmentSourceDraft[];
  onChangeSources: (updater: (current: ReplenishmentSourceDraft[]) => ReplenishmentSourceDraft[]) => void;
  /** Every covered expense (or slice of a split one). */
  units: DistributionUnit[];
  /** Automatic mode's result per unit; null while the totals don't add up. */
  autoAssignments: SettlementUnitSource[] | null;
  manualRows: Map<string, ManualRow[]>;
  onChangeUnitRows: (unitKey: string, rows: ManualRow[]) => void;
  newKey: () => string;
  accounts: { id: string | null; name: string | null }[];
  members: unknown[];
  /** Accounts being replenished -- never a valid source. */
  excludedAccountIds: string[];
  accountLabelById: Map<string, string>;
}) {
  const { t } = useTranslation("common");
  const { colors } = useTheme();
  const hideValues = usePrivacyStore((state) => state.hideValues);
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  const totalCents = toCents(totalAmount);
  const currentTotalCents = sources.reduce((sum, source) => sum + toCents(source.amount), 0);

  // Auto-fill a suggested split whenever the *set* of chosen sources changes
  // (added, removed, or one swapped for another) or the total to replenish
  // changes -- keyed off a sorted-id signature rather than the `sources`
  // array reference itself, since that reference also changes on every
  // keystroke in the amount fields below (updateAmount clones the array),
  // which would otherwise stomp on whatever the user just typed. This is
  // only ever a starting point: editing an amount doesn't touch the
  // signature, so it never gets silently overwritten by a fresh suggestion.
  const sourceSignature = [...sources.map((source) => source.resolvedAccountId)].sort().join("|");
  useEffect(() => {
    if (sources.length === 0) return;
    const shares = suggestSplit(sources, totalCents);
    onChangeSources((current) =>
      current.map((source, index) => ({
        ...source,
        suggestedAmount: fromCents(shares[index] ?? 0),
        amount: fromCents(shares[index] ?? 0),
      })),
    );
    // Seed the text fields from the same shares. Clearing them instead let
    // the fill-in effect below run first with the old (zero) amounts, so
    // the fields stayed empty while the totals were already set.
    // Seeded together with the parent's onChangeSources above, which can't run during render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDrafts(
      Object.fromEntries(
        sources.map((source, index) => [source.resolvedAccountId, fromCents(shares[index] ?? 0).toFixed(2)]),
      ),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceSignature, totalCents]);

  // A source without a draft yet gets one from its amount (adjusted during render; existing drafts are kept).
  if (sources.some((source) => drafts[source.resolvedAccountId] === undefined)) {
    setDrafts((current) => {
      const next = { ...current };
      for (const source of sources) {
        if (next[source.resolvedAccountId] === undefined) {
          next[source.resolvedAccountId] = source.amount ? String(source.amount) : "";
        }
      }
      return next;
    });
  }

  function updateAmount(resolvedAccountId: string, rawValue: string) {
    setDrafts((current) => ({ ...current, [resolvedAccountId]: rawValue }));
    const parsed = parseAmountInput(rawValue);
    onChangeSources((current) =>
      current.map((source) =>
        source.resolvedAccountId === resolvedAccountId
          ? { ...source, amount: Number.isFinite(parsed) ? Math.max(0, parsed) : 0 }
          : source,
      ),
    );
  }

  const remainingCents = totalCents - currentTotalCents;
  const remaining = fromCents(remainingCents);
  const bannerTone =
    remainingCents === 0 ? "valid" : remainingCents > 0 ? "under" : "over";

  const overBalanceWarnings = useMemo(
    () => sources.filter((source) => source.amount > source.availableAmount),
    [sources],
  );

  const autoByUnit = useMemo(() => {
    const map = new Map<string, SettlementUnitSource[]>();
    for (const assignment of autoAssignments ?? []) {
      const list = map.get(assignment.unitKey) ?? [];
      list.push(assignment);
      map.set(assignment.unitKey, list);
    }
    return map;
  }, [autoAssignments]);

  const modeToggle = (
    <Card>
      <Section title={t("replenishments.distributionTitle")} subtitle={t("replenishments.modeSubtitle")}>
        <SegmentedControl
          accessibilityLabel={t("replenishments.distributionTitle")}
          value={mode}
          onChange={onChangeMode}
          options={[
            { value: "auto", label: t("replenishments.modeAuto") },
            { value: "manual", label: t("replenishments.modeManual") },
          ]}
        />
      </Section>
    </Card>
  );

  if (mode === "manual") {
    return (
      <>
        {modeToggle}
        <Card>
          <Section title={t("replenishments.manualTitle")} subtitle={t("replenishments.manualSubtitle")}>
            <View style={{ gap: spacing(3) }}>
              {units.map((unit) => (
                <UnitSplitEditor
                  key={unit.unitKey}
                  unit={unit}
                  rows={manualRows.get(unit.unitKey) ?? []}
                  onChangeRows={(rows) => onChangeUnitRows(unit.unitKey, rows)}
                  newKey={newKey}
                  accounts={accounts}
                  members={members}
                  excludedAccountIds={excludedAccountIds}
                />
              ))}
            </View>
          </Section>
        </Card>
      </>
    );
  }

  return (
    <>
      {modeToggle}
      <Card>
        <View
          style={[
            styles.banner,
            {
              backgroundColor:
                bannerTone === "valid"
                  ? colors.financialPositiveSoft
                  : bannerTone === "over"
                    ? colors.destructiveSoft
                    : colors.financialAttentionSoft,
              borderColor:
                bannerTone === "valid"
                  ? colors.financialPositive
                  : bannerTone === "over"
                    ? colors.destructive
                    : colors.financialAttention,
            },
          ]}
        >
          <Text
            style={[
              styles.bannerText,
              {
                color:
                  bannerTone === "valid"
                    ? colors.financialPositive
                    : bannerTone === "over"
                      ? colors.destructive
                      : colors.financialAttention,
              },
            ]}
          >
            {bannerTone === "valid"
              ? t("replenishments.distributionValid")
              : bannerTone === "over"
                ? t("replenishments.overAllocatedBy", {
                    amount: displayCurrency(formatCurrency(Math.abs(remaining)), hideValues),
                  })
                : t("replenishments.remainingToAllocateAmount", {
                    amount: displayCurrency(formatCurrency(remaining), hideValues),
                  })}
          </Text>
        </View>
      </Card>

      <Card>
        <Section title={t("replenishments.autoTotalsTitle")} subtitle={t("replenishments.distributionSubtitle")}>
          <View style={{ gap: spacing(3) }}>
            {sources.map((source) => (
              <View key={source.resolvedAccountId} style={styles.sourceRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.sourceLabel, { color: colors.text }]}>{source.label}</Text>
                  <Text style={[styles.sourceHint, { color: colors.textSecondary }]}>
                    {t("replenishments.suggested")}: {displayCurrency(formatCurrency(source.suggestedAmount), hideValues)}
                    {" · "}
                    {t("replenishments.available")}: {displayCurrency(formatCurrency(source.availableAmount), hideValues)}
                  </Text>
                  {source.amount > source.availableAmount ? (
                    <Text style={[styles.sourceWarning, { color: colors.financialAttention }]}>
                      {t("replenishments.overBalanceWarning")}
                    </Text>
                  ) : null}
                </View>
                <Field
                  label={t("replenishments.amount")}
                  value={drafts[source.resolvedAccountId] ?? ""}
                  onChangeText={(value) => updateAmount(source.resolvedAccountId, value)}
                  keyboardType="decimal-pad"
                />
              </View>
            ))}
          </View>
        </Section>
      </Card>

      {autoAssignments ? (
        <Card>
          <Section title={t("replenishments.autoPerExpenseTitle")} subtitle={t("replenishments.autoPerExpenseSubtitle")}>
            <View style={{ gap: spacing(2) }}>
              {units.map((unit) => (
                <View key={unit.unitKey} style={styles.unitRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.sourceLabel, { color: colors.text }]}>{unit.title}</Text>
                    <Text style={[styles.sourceHint, { color: colors.textSecondary }]}>
                      {(autoByUnit.get(unit.unitKey) ?? [])
                        .map(
                          (assignment) =>
                            `${accountLabelById.get(assignment.sourceAccountId) ?? assignment.sourceAccountId} ${displayCurrency(
                              formatCurrency(fromCents(assignment.amountCents)),
                              hideValues,
                            )}`,
                        )
                        .join(" + ")}
                    </Text>
                  </View>
                  <Text style={[styles.sourceLabel, { color: colors.text }]}>
                    {displayCurrency(formatCurrency(unit.amount), hideValues)}
                  </Text>
                </View>
              ))}
            </View>
          </Section>
        </Card>
      ) : null}

      {overBalanceWarnings.length > 0 ? (
        <Card>
          <Text style={{ color: colors.financialAttention }}>
            {t("replenishments.overBalanceSummary", { count: overBalanceWarnings.length })}
          </Text>
        </Card>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  banner: {
    borderWidth: 1,
    borderRadius: spacing(2.5),
    padding: spacing(3),
  },
  bannerText: {
    fontSize: typography.fontSize[15],
    fontWeight: typography.fontWeight.bold,
  },
  sourceRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing(3),
  },
  sourceLabel: {
    fontSize: typography.fontSize[14],
    fontWeight: typography.fontWeight.bold,
  },
  sourceHint: {
    fontSize: typography.fontSize[12],
    marginTop: spacing(0.5),
  },
  unitRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing(3),
  },
  sourceWarning: {
    fontSize: typography.fontSize[12],
    fontWeight: typography.fontWeight.semibold,
    marginTop: spacing(0.5),
  },
});
