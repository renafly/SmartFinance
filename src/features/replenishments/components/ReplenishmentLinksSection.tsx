import { router } from "expo-router";
import { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Ionicons } from "@expo/vector-icons";

import { Button, Field, formatCurrency, formatDate } from "@/components/migrated-page";
import { useDialog } from "@/providers/ModalProvider";
import { useToast } from "@/providers/ToastProvider";
import type { ReplenishmentLinks } from "@/repositories/replenishments.repository";
import { displayCurrency } from "@/shared/lib/mask-currency";
import { usePrivacyStore } from "@/stores/privacyStore";
import { useTheme } from "@/theme/ThemeProvider";
import { spacing } from "@/theme/spacing";
import { radius } from "@/theme/radius";
import { parseAmountInput } from "@/features/transactions/utils/transaction-draft";

import { fromCents, toCents } from "../algorithm/money";
import { defaultLinkAmount, replenishmentErrorKey } from "../links";
import { replenishmentService } from "../services/replenishment.service";
import { useTransferSuggestion } from "../hooks/useReplenishmentSuggestions";
import { SuggestionCard } from "./SuggestionCard";
import {
  useExpenseLinks,
  useLinkCandidates,
  useSaveReplenishmentLinks,
  useTransferLinks,
  type LinkCandidate,
} from "../hooks/useReplenishmentLinks";

type Props = {
  householdId: string;
  accountNames: Map<string, string>;
  /** Closes the surrounding dialog before "View flow" navigates away (dialogs are Modals). */
  onLeave?: () => void;
} & ({ kind: "expense"; expenseId: string } | { kind: "transfer"; transferGroupId: string });

type LegEdit = (links: ReplenishmentLinks) => ReplenishmentLinks;

/**
 * "Replenishment" section of the expense and transfer edit dialogs: which real
 * transfers repay an expense, or what an incoming transfer repays and passes on.
 * Links save on their own (they never change balances), unlike the dialog's fields.
 * See docs/transaction-intelligence-replenishment-plan.md §4 and §8.
 */
export function ReplenishmentLinksSection(props: Props) {
  const { t } = useTranslation("common");
  const { show } = useToast();
  const save = useSaveReplenishmentLinks();

  // save_replenishment_links replaces a leg's whole set, so read it fresh and edit it.
  const applyToLeg = async (legId: string, edit: LegEdit, successKey: "saved" | "removed") => {
    try {
      const current = await replenishmentService.listLinks({ legIds: [legId], expenseIds: [] });
      const next = edit({
        allocations: current.allocations.filter((a) => a.inboundLegId === legId),
        routings: current.routings.filter((r) => r.inboundLegId === legId),
      });
      await save.mutateAsync({
        inboundLegId: legId,
        allocations: next.allocations.map((a) => ({ expenseId: a.expenseId, amount: a.amount })),
        routings: next.routings.map((r) => ({ outboundLegId: r.outboundLegId, amount: r.amount })),
      });
      show(t(`replenishments.links.${successKey}`));
      return true;
    } catch (error) {
      const key = replenishmentErrorKey(error);
      show(
        key
          ? t(`replenishments.errors.${key}`)
          : t("replenishments.errors.generic", { detail: error instanceof Error ? error.message : t("unknownError") }),
      );
      return false;
    }
  };

  return props.kind === "expense" ? (
    <ExpenseLinks {...props} applyToLeg={applyToLeg} busy={save.isPending} />
  ) : (
    <TransferLinks {...props} applyToLeg={applyToLeg} busy={save.isPending} />
  );
}

type Apply = (legId: string, edit: LegEdit, successKey: "saved" | "removed") => Promise<boolean>;

/** Adds `amount` to a link on the same target, or a new link. */
function addAllocation(links: ReplenishmentLinks, expenseId: string, amount: number): ReplenishmentLinks {
  const existing = links.allocations.find((a) => a.expenseId === expenseId);
  if (!existing) {
    return { ...links, allocations: [...links.allocations, { id: "new", inboundLegId: "", expenseId, expenseAccountId: "", amount }] };
  }
  return {
    ...links,
    allocations: links.allocations.map((a) => (a === existing ? { ...a, amount: fromCents(toCents(a.amount) + toCents(amount)) } : a)),
  };
}

function addRouting(links: ReplenishmentLinks, outboundLegId: string, amount: number): ReplenishmentLinks {
  const existing = links.routings.find((r) => r.outboundLegId === outboundLegId);
  if (!existing) return { ...links, routings: [...links.routings, { id: "new", inboundLegId: "", outboundLegId, amount }] };
  return {
    ...links,
    routings: links.routings.map((r) => (r === existing ? { ...r, amount: fromCents(toCents(r.amount) + toCents(amount)) } : r)),
  };
}

function ExpenseLinks({
  householdId,
  expenseId,
  accountNames,
  onLeave,
  applyToLeg,
  busy,
}: Props & { kind: "expense"; applyToLeg: Apply; busy: boolean }) {
  const { t } = useTranslation("common");
  const money = useMoney();
  const styles = useStyles();
  const query = useExpenseLinks(householdId, expenseId);
  const [adding, setAdding] = useState(false);
  const [accountId, setAccountId] = useState<string | null>(null);

  const data = query.data;
  const openUnits = useMemo(
    () =>
      (data?.units ?? [])
        .map((unit) => ({
          accountId: unit.accountId,
          outstanding: fromCents(
            Math.max(
              toCents(unit.replenishableAmount) -
                (data?.links.allocations ?? [])
                  .filter((a) => a.expenseAccountId === unit.accountId)
                  .reduce((sum, a) => sum + toCents(a.amount), 0),
              0,
            ),
          ),
        }))
        .filter((unit) => unit.outstanding > 0),
    [data],
  );
  const chosenAccountId = accountId ?? (openUnits.length === 1 ? openUnits[0].accountId : null);
  const chosenOutstanding = openUnits.find((u) => u.accountId === chosenAccountId)?.outstanding ?? 0;

  if (query.isLoading) return <ActivityIndicator />;
  if (!data || data.units.length === 0) return null;

  return (
    <View style={styles.section}>
      <Text style={styles.title}>{t("replenishments.links.title")}</Text>
      {data.summary.replenishable === 0 ? (
        <Text style={styles.muted}>{t("replenishments.links.nothingToReplenish")}</Text>
      ) : (
        <SummaryBar
          percent={data.summary.percent}
          label={t("replenishments.links.expenseSummary", {
            replenished: money(data.summary.replenished),
            total: money(data.summary.replenishable),
          })}
          detail={
            data.summary.outstanding > 0
              ? t("replenishments.links.outstanding", { amount: money(data.summary.outstanding) })
              : t("replenishments.links.fullyReplenished")
          }
        />
      )}

      {data.links.allocations.map((allocation) => {
        const leg = data.legs.get(allocation.inboundLegId);
        return (
          <LinkRow
            key={allocation.id}
            title={leg?.title ?? t("replenishments.links.unknownTransfer")}
            subtitle={[formatDate(leg?.transactionDate), accountNames.get(allocation.expenseAccountId)].filter(Boolean).join(" · ")}
            amount={money(allocation.amount)}
            disabled={busy}
            onRemove={() =>
              applyToLeg(
                allocation.inboundLegId,
                (links) => ({ ...links, allocations: links.allocations.filter((a) => a.id !== allocation.id) }),
                "removed",
              )
            }
          />
        );
      })}

      {data.links.allocations.length > 0 ? <Text style={styles.muted}>{t("replenishments.links.lockedHint")}</Text> : null}
      {data.links.allocations.length > 0 ? <ViewFlowButton params={{ expense: expenseId }} onLeave={onLeave} /> : null}

      {openUnits.length > 0 && !adding ? (
        <Button label={t("replenishments.links.linkTransfer")} icon="link-outline" variant="secondary" onPress={() => setAdding(true)} />
      ) : null}
      {adding ? (
        <View style={styles.panel}>
          {openUnits.length > 1 ? (
            <View style={{ gap: spacing(1) }}>
              <Text style={styles.muted}>{t("replenishments.links.pickAccount")}</Text>
              <View style={styles.chips}>
                {openUnits.map((unit) => (
                  <Pressable
                    key={unit.accountId}
                    accessibilityRole="button"
                    accessibilityState={{ selected: unit.accountId === chosenAccountId }}
                    onPress={() => setAccountId(unit.accountId)}
                    style={[styles.chip, unit.accountId === chosenAccountId && styles.chipActive]}
                  >
                    <Text style={styles.chipText}>{accountNames.get(unit.accountId) ?? "?"}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}
          {chosenAccountId ? (
            <CandidatePicker
              householdId={householdId}
              accountId={chosenAccountId}
              accountName={accountNames.get(chosenAccountId) ?? ""}
              kind="inbound"
              limit={chosenOutstanding}
              busy={busy}
              onCancel={() => setAdding(false)}
              onPick={async (candidate, amount) => {
                const ok = await applyToLeg(candidate.id, (links) => addAllocation(links, expenseId, amount), "saved");
                if (ok) setAdding(false);
              }}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function TransferLinks({
  householdId,
  transferGroupId,
  accountNames,
  onLeave,
  applyToLeg,
  busy,
}: Props & { kind: "transfer"; applyToLeg: Apply; busy: boolean }) {
  const { t } = useTranslation("common");
  const money = useMoney();
  const styles = useStyles();
  const query = useTransferLinks(householdId, transferGroupId);
  const [adding, setAdding] = useState<"expense" | "outbound" | null>(null);
  const suggestion = useTransferSuggestion(householdId, query.data?.leg).data;

  if (query.isLoading) return <ActivityIndicator />;
  const data = query.data;
  if (!data) return null;
  const { leg, summary, links, targets } = data;
  const percent = summary.amount > 0 ? Math.floor((toCents(summary.allocated) * 100) / toCents(summary.amount)) : 0;

  return (
    <View style={styles.section}>
      <Text style={styles.title}>{t("replenishments.links.transferTitle")}</Text>
      <SummaryBar
        percent={percent}
        label={t("replenishments.links.transferSummary", { allocated: money(summary.allocated), total: money(summary.amount) })}
        detail={summary.unallocated > 0 ? t("replenishments.links.unallocated", { amount: money(summary.unallocated) }) : undefined}
      />
      {suggestion && !adding ? <SuggestionCard item={suggestion} /> : null}

      {links.allocations.map((allocation) => {
        const expense = targets.get(allocation.expenseId);
        return (
          <LinkRow
            key={allocation.id}
            title={expense?.title ?? "?"}
            subtitle={formatDate(expense?.transactionDate)}
            amount={money(allocation.amount)}
            disabled={busy}
            onRemove={() =>
              applyToLeg(leg.id, (l) => ({ ...l, allocations: l.allocations.filter((a) => a.id !== allocation.id) }), "removed")
            }
          />
        );
      })}
      {links.routings.map((routing) => {
        const onward = targets.get(routing.outboundLegId);
        return (
          <LinkRow
            key={routing.id}
            title={t("replenishments.links.passedOn", { title: onward?.title ?? "?" })}
            subtitle={formatDate(onward?.transactionDate)}
            amount={money(routing.amount)}
            disabled={busy}
            onRemove={() =>
              applyToLeg(leg.id, (l) => ({ ...l, routings: l.routings.filter((r) => r.id !== routing.id) }), "removed")
            }
          />
        );
      })}

      {summary.linkCount > 0 ? <Text style={styles.muted}>{t("replenishments.links.lockedHint")}</Text> : null}
      {summary.linkCount > 0 ? <ViewFlowButton params={{ transfer: transferGroupId }} onLeave={onLeave} /> : null}

      {summary.unallocated > 0 && !adding ? (
        <View style={styles.chips}>
          <Button label={t("replenishments.links.linkExpense")} icon="link-outline" variant="secondary" onPress={() => setAdding("expense")} />
          <Button label={t("replenishments.links.linkOnward")} icon="arrow-forward-outline" variant="ghost" onPress={() => setAdding("outbound")} />
        </View>
      ) : null}
      {adding ? (
        <View style={styles.panel}>
          <CandidatePicker
            householdId={householdId}
            accountId={leg.accountId}
            accountName={accountNames.get(leg.accountId) ?? ""}
            kind={adding}
            excludeTransferGroupId={leg.transferGroupId}
            limit={summary.unallocated}
            busy={busy}
            onCancel={() => setAdding(null)}
            onPick={async (candidate, amount) => {
              const ok = await applyToLeg(
                leg.id,
                (l) => (adding === "expense" ? addAllocation(l, candidate.id, amount) : addRouting(l, candidate.id, amount)),
                "saved",
              );
              if (ok) setAdding(null);
            }}
          />
        </View>
      ) : null}
    </View>
  );
}

/** Lists what can be linked on one account, then asks for the amount. */
function CandidatePicker({
  householdId,
  accountId,
  accountName,
  kind,
  excludeTransferGroupId,
  limit,
  busy,
  onPick,
  onCancel,
}: {
  householdId: string;
  accountId: string;
  accountName: string;
  kind: "inbound" | "outbound" | "expense";
  excludeTransferGroupId?: string | null;
  /** What the other side can still take; the amount is capped by it. */
  limit: number;
  busy: boolean;
  onPick: (candidate: LinkCandidate, amount: number) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation("common");
  const money = useMoney();
  const styles = useStyles();
  const query = useLinkCandidates(householdId, accountId, kind, true);
  const [selected, setSelected] = useState<LinkCandidate | null>(null);
  const [amount, setAmount] = useState("");

  const candidates = (query.data ?? []).filter((c) => !excludeTransferGroupId || c.transferGroupId !== excludeTransferGroupId);
  const parsed = parseAmountInput(amount);
  const max = selected ? defaultLinkAmount(selected.available, limit) : 0;
  const amountValid = Number.isFinite(parsed) && parsed > 0 && toCents(parsed) <= toCents(max);

  if (selected) {
    return (
      <View style={{ gap: spacing(1.5) }}>
        <Text style={styles.rowTitle}>{selected.title}</Text>
        <Field
          label={t("replenishments.links.amount")}
          value={amount}
          onChangeText={setAmount}
          keyboardType="decimal-pad"
          accessibilityHint={t("replenishments.links.amountHint", { amount: money(max) })}
        />
        <Text style={styles.muted}>{t("replenishments.links.amountHint", { amount: money(max) })}</Text>
        <View style={styles.chips}>
          <Button label={t("replenishments.links.save")} disabled={!amountValid || busy} onPress={() => onPick(selected, parsed)} />
          <Button label={t("replenishments.links.back")} variant="ghost" onPress={() => setSelected(null)} />
        </View>
      </View>
    );
  }

  return (
    <View style={{ gap: spacing(1) }}>
      {query.isLoading ? <ActivityIndicator /> : null}
      {!query.isLoading && candidates.length === 0 ? (
        <Text style={styles.muted}>{t("replenishments.links.noCandidates", { account: accountName })}</Text>
      ) : null}
      {candidates.slice(0, 12).map((candidate) => (
        <Pressable
          key={candidate.id}
          accessibilityRole="button"
          onPress={() => {
            setSelected(candidate);
            setAmount(String(defaultLinkAmount(candidate.available, limit)));
          }}
          style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.rowTitle} numberOfLines={1}>
              {candidate.title}
            </Text>
            <Text style={styles.muted}>
              {formatDate(candidate.transactionDate)} · {t("replenishments.links.available", { amount: money(candidate.available) })}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={16} />
        </Pressable>
      ))}
      <Button label={t("replenishments.links.cancel")} variant="ghost" onPress={onCancel} />
    </View>
  );
}

function LinkRow({
  title,
  subtitle,
  amount,
  disabled,
  onRemove,
}: {
  title: string;
  subtitle?: string;
  amount: string;
  disabled: boolean;
  onRemove: () => void;
}) {
  const { t } = useTranslation("common");
  const { colors } = useTheme();
  const styles = useStyles();
  const dialog = useDialog();
  return (
    <View style={styles.row}>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? <Text style={styles.muted}>{subtitle}</Text> : null}
      </View>
      <Text style={styles.rowTitle}>{amount}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("replenishments.links.remove")}
        disabled={disabled}
        hitSlop={8}
        onPress={async () => {
          const ok = await dialog.confirm({
            title: t("replenishments.links.removeConfirmTitle"),
            message: t("replenishments.links.removeConfirmMessage"),
            confirmLabel: t("replenishments.links.remove"),
            destructive: true,
          });
          if (ok) onRemove();
        }}
      >
        <Ionicons name="close-circle-outline" size={20} color={colors.textSecondary} />
      </Pressable>
    </View>
  );
}

function ViewFlowButton({ params, onLeave }: { params: { expense: string } | { transfer: string }; onLeave?: () => void }) {
  const { t } = useTranslation("common");
  return (
    <Button
      label={t("replenishments.flow.view")}
      icon="git-network-outline"
      variant="ghost"
      onPress={() => {
        onLeave?.();
        router.push({ pathname: "/(protected)/replenishment-flow", params });
      }}
    />
  );
}

function SummaryBar({ percent, label, detail }: { percent: number; label: string; detail?: string }) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={{ gap: spacing(0.75) }} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: percent }}>
      <Text style={styles.rowTitle}>{label}</Text>
      <View style={[styles.track, { backgroundColor: colors.border }]}>
        <View style={[styles.fill, { width: `${percent}%`, backgroundColor: colors.primary }]} />
      </View>
      {detail ? <Text style={styles.muted}>{detail}</Text> : null}
    </View>
  );
}

function useMoney() {
  const hideValues = usePrivacyStore((s) => s.hideValues);
  return (value: number) => displayCurrency(formatCurrency(value), hideValues);
}

function useStyles() {
  const { colors } = useTheme();
  return useMemo(
    () =>
      StyleSheet.create({
        section: { gap: spacing(1.5), paddingVertical: spacing(1) },
        title: { fontSize: 15, fontWeight: "600", color: colors.text },
        muted: { fontSize: 13, color: colors.textSecondary },
        rowTitle: { fontSize: 14, color: colors.text },
        row: {
          flexDirection: "row",
          alignItems: "center",
          gap: spacing(1.5),
          paddingVertical: spacing(1),
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.border,
        },
        panel: { gap: spacing(1.5), padding: spacing(1.5), borderRadius: radius.md, borderWidth: 1, borderColor: colors.border },
        chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing(1) },
        chip: { paddingHorizontal: spacing(1.5), paddingVertical: spacing(0.75), borderRadius: radius.md, borderWidth: 1, borderColor: colors.border },
        chipActive: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
        chipText: { fontSize: 13, color: colors.text },
        track: { height: 6, borderRadius: 3, overflow: "hidden" },
        fill: { height: 6, borderRadius: 3 },
      }),
    [colors],
  );
}
