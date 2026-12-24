import { Ionicons } from "@expo/vector-icons";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Amount } from "@/components/amount";
import { EmptyState } from "@/components/data-surface";
import { Button, formatDate } from "@/components/migrated-page";
import type { BalanceForecast } from "@/features/forecast/services/balance-forecast.service";
import { DEFAULT_FORECAST_PERIOD_MONTHS, formatForecastMonth, type ForecastPeriodMonths } from "@/features/forecast/ui-utils";
import { useAccountLedgerInfinite } from "@/features/transactions/hooks/useTransactions";
import { radius } from "@/theme/radius";
import { spacing } from "@/theme/spacing";
import { useTheme } from "@/theme/ThemeProvider";
import { textStyles } from "@/theme/typography";

import { firstMonthBelowZero } from "../account-overview";
import { INVESTMENT_ACCOUNT_TYPES } from "../investment-performance";
import type { AccountWithBalance } from "../types";
import { LEDGER_PAGE_SIZE } from "./account-history-dialog";
import { ForecastLine } from "./forecast-line";
import { InvestmentValue } from "./investment-value";

const LATEST_COUNT = 5;

type LineProps = { title: string; meta: string; children: ReactNode };

function DetailLine({ title, meta, children }: LineProps) {
  const { colors } = useTheme();
  return (
    <View style={[styles.line, { borderBottomColor: colors.border }]}>
      <View style={styles.lineText}>
        <Text style={[textStyles.body, { color: colors.text }]}>{title}</Text>
        <Text style={[textStyles.label, styles.regular, { color: colors.textSecondary }]}>{meta}</Text>
      </View>
      <View style={styles.lineFigures}>{children}</View>
    </View>
  );
}

function Heading({ title, subtitle, action }: { title: string; subtitle: string; action?: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={styles.heading}>
      <View style={styles.headingText}>
        <Text accessibilityRole="header" style={[textStyles.heading, { color: colors.text }]}>{title}</Text>
        <Text style={[textStyles.label, styles.regular, { color: colors.textSecondary }]}>{subtitle}</Text>
      </View>
      {action}
    </View>
  );
}

type HouseholdDetailsProps = {
  accounts: AccountWithBalance[];
  forecasts: ReadonlyMap<string, BalanceForecast>;
  forecast: BalanceForecast;
  loading: boolean;
  ownerLabel: (ownerId: string | null) => string;
};

/** Every account together: the forecast, and which accounts move it. */
export function HouseholdDetails({ accounts, forecasts, forecast, loading, ownerLabel }: HouseholdDetailsProps) {
  const { t } = useTranslation("common");
  const { colors } = useTheme();
  const [periodMonths, setPeriodMonths] = useState<ForecastPeriodMonths>(DEFAULT_FORECAST_PERIOD_MONTHS);
  const moving = accounts.flatMap((account) => {
    const movement = forecasts.get(account.id)?.monthlyMovement ?? 0;
    return movement ? [{ account, movement }] : [];
  });

  return (
    <View style={styles.details}>
      <Heading title={t("accounts.allAccounts")} subtitle={t("accounts.forecastSubtitle")} />
      <ForecastLine forecast={forecast} loading={loading} periodMonths={periodMonths} onChangePeriod={setPeriodMonths} />
      {moving.length ? (
        <View>
          <Text accessibilityRole="header" style={[textStyles.subheading, { color: colors.text }]}>{t("accounts.expectedChange")}</Text>
          {moving.map(({ account, movement }) => (
            <DetailLine key={account.id} title={account.name} meta={ownerLabel(account.owner_profile_id)}>
              <Amount value={movement} tone={movement < 0 ? "expense" : "income"} />
              <Text style={[textStyles.label, styles.regular, { color: colors.textSecondary }]}>{t("accounts.perMonth")}</Text>
            </DetailLine>
          ))}
        </View>
      ) : null}
    </View>
  );
}

type AccountDetailsProps = {
  account: AccountWithBalance;
  owner: string;
  forecast: BalanceForecast | undefined;
  loading: boolean;
  onClose: () => void;
  onOpenHistory: () => void;
  onEdit: () => void;
};

/** One account's forecast and latest transactions. Give it a `key` per account, so none shows another's rows. */
export function AccountDetails({ account, owner, forecast, loading, onClose, onOpenHistory, onEdit }: AccountDetailsProps) {
  const { t } = useTranslation("common");
  const { colors } = useTheme();
  const [periodMonths, setPeriodMonths] = useState<ForecastPeriodMonths>(DEFAULT_FORECAST_PERIOD_MONTHS);
  // Same page size as the full history, so opening it reuses these rows.
  const ledger = useAccountLedgerInfinite(account.id, LEDGER_PAGE_SIZE);
  const latest = ledger.data?.pages[0]?.slice(0, LATEST_COUNT) ?? [];
  const belowZero = firstMonthBelowZero(account, forecast);
  const balance = Number(account.current_balance ?? 0);
  const type = t(`accounts.types.${account.type}`, { defaultValue: account.type });
  const meta = [textStyles.label, styles.regular, { color: colors.textSecondary }];

  return (
    <View style={styles.details}>
      <Heading
        title={account.name}
        subtitle={[type, owner, account.is_archived ? t("accounts.archived") : null].filter(Boolean).join(" · ")}
        action={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("close")}
            onPress={onClose}
            style={({ pressed }) => [styles.close, pressed && styles.pressed]}
          >
            <Ionicons name="close" size={20} color={colors.textSecondary} />
          </Pressable>
        }
      />
      <ForecastLine
        forecast={forecast ?? { currentBalance: balance, monthlyMovement: 0, sources: [], timeline: [] }}
        loading={loading}
        periodMonths={periodMonths}
        onChangePeriod={setPeriodMonths}
      />
      {belowZero ? (
        <Text style={[textStyles.body, styles.warning, { color: colors.financialAttention, backgroundColor: colors.financialAttentionSoft }]}>
          {t("accounts.goesBelowZero", { month: formatForecastMonth(belowZero) })}
        </Text>
      ) : null}
      {INVESTMENT_ACCOUNT_TYPES.includes(account.type) && !account.is_archived ? <InvestmentValue account={account} /> : null}
      <View>
        <Text accessibilityRole="header" style={[textStyles.subheading, { color: colors.text }]}>{t("accounts.latestTransactions")}</Text>
        {ledger.isPending ? (
          <Text style={[meta, styles.message]}>{t("accounts.accountTransfersLoading")}</Text>
        ) : ledger.isLoadingError ? (
          <EmptyState
            icon="alert-circle-outline"
            title={t("accounts.accountTransfersError")}
            actionLabel={t("accounts.retry")}
            onAction={() => void ledger.refetch()}
          />
        ) : latest.length ? (
          latest.map((row) => (
            <DetailLine key={row.movement_id} title={row.title} meta={formatDate(row.transaction_date)}>
              <Amount value={row.amount} tone={row.movement_kind === "expense" ? "expense" : "income"} />
              {row.running_balance == null ? null : <Amount value={row.running_balance} size="meta" style={{ color: colors.textSecondary }} />}
            </DetailLine>
          ))
        ) : (
          <Text style={[meta, styles.message]}>{t("accounts.accountTransfersEmptyTitle")}</Text>
        )}
      </View>
      <View style={styles.actions}>
        <Button label={t("accounts.seeHistory")} onPress={onOpenHistory} />
        <Button label={t("settings.editDetails")} variant="secondary" onPress={onEdit} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  details: { gap: spacing(5) },
  heading: { flexDirection: "row", alignItems: "flex-start", gap: spacing(3) },
  headingText: { flex: 1, minWidth: 0, gap: 2 },
  close: { width: 44, height: 44, marginTop: -spacing(2), marginRight: -spacing(2), alignItems: "center", justifyContent: "center" },
  line: { flexDirection: "row", gap: spacing(3), paddingVertical: spacing(2.5), borderBottomWidth: 1 },
  lineText: { flex: 1, minWidth: 0, gap: 2 },
  lineFigures: { flexShrink: 0, alignItems: "flex-end", gap: 2 },
  regular: { fontWeight: "400" },
  message: { paddingTop: spacing(2) },
  warning: { padding: spacing(3), borderRadius: radius.md, overflow: "hidden" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: spacing(2) },
  pressed: { opacity: 0.7 },
});
