import { useMemo, useState } from 'react';
import { Pressable } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { Section } from '@/components/migrated-page';
import { useTheme } from '@/theme/ThemeProvider';
import { spacing } from '@/theme/spacing';
import { useResponsiveMetrics } from '@/theme/responsive';
import { radius } from '@/theme/radius';
import { AccountsNetworkSection } from '@/features/dashboard/components/accounts-network-section';
import { getPersonLabel, sumBalances } from '@/features/dashboard/utils';
import { buildAccountAccentPalette, buildAccountNetworkNodes, buildPotNetworkNodes, combineDashboardNetworkNodes } from '@/features/dashboard/network-data';
import { buildDefaultDashboardNetworkConfig, filterAccountsByDashboardNetworkConfig, filterPotsByDashboardNetworkConfig, getAccountNetworkGroup, type DashboardNetworkConfigGroup } from '@/features/dashboard/network-config';
import { useSaveDashboardNetworkConfig } from '@/features/dashboard/hooks/useDashboardNetworkConfig';
import { DashboardNetworkConfigPanel, type DashboardNetworkConfigGroupDef } from '@/features/dashboard/components/dashboard-network-config-panel';

import { useDashboardData } from '@/features/dashboard/hooks/useDashboardData';

/** The 3D accounts network with its settings, moved from Home to Accounts. */
export function DashboardNetworkCard() {
  const { t } = useTranslation('common');
  const { colors } = useTheme();
  const responsive = useResponsiveMetrics();
  const { dashboardEligibleAccounts, dashboardNetworkConfigQuery, investmentAccounts, memberMap, savingPotBalances, savingsAccounts } = useDashboardData();
  const accountAccentPalette = useMemo(
    () =>
      buildAccountAccentPalette({
        primary: colors.primary,
        financialPositive: colors.financialPositive,
        financialNeutral: colors.financialNeutral,
        financialGoal: colors.financialGoal,
        financialAttention: colors.financialAttention,
        info: colors.info,
        warning: colors.warning,
        destructive: colors.destructive,
      }),
    [colors.destructive, colors.financialAttention, colors.financialGoal, colors.financialNeutral, colors.financialPositive, colors.info, colors.primary, colors.warning],
  );
  const everydayAccounts = useMemo(
    () => dashboardEligibleAccounts.filter((account) => getAccountNetworkGroup(account.type) === 'accountIds'),
    [dashboardEligibleAccounts],
  );

  // ---- Accounts network 3D config (which accounts/pots appear as nodes) --
  // Personal, per-profile display preference persisted in the
  // `dashboard_network_configs` Supabase table -- see
  // `useDashboardNetworkConfig` for why this isn't shared household data
  // the way Wage Flow categories are.
  const dashboardNetworkConfigAccounts = useMemo(
    () => dashboardEligibleAccounts.map((account) => ({ id: account.id, type: account.type })),
    [dashboardEligibleAccounts],
  );
  const dashboardNetworkConfigPots = useMemo(
    () => savingPotBalances.map((pot) => ({ id: pot.id })),
    [savingPotBalances],
  );
  const dashboardNetworkDefaultConfig = useMemo(
    () =>
      buildDefaultDashboardNetworkConfig({
        accounts: dashboardNetworkConfigAccounts,
        pots: dashboardNetworkConfigPots,
      }),
    [dashboardNetworkConfigAccounts, dashboardNetworkConfigPots],
  );
  const saveDashboardNetworkConfig = useSaveDashboardNetworkConfig();
  // `undefined` (still loading) and `null` (profile has never customized
  // the network) both fall back to "everything selected".
  const dashboardNetworkConfig = dashboardNetworkConfigQuery.data ?? dashboardNetworkDefaultConfig;
  function setDashboardNetworkGroupSelection(group: DashboardNetworkConfigGroup, ids: string[]) {
    saveDashboardNetworkConfig.mutate({ ...dashboardNetworkConfig, [group]: ids });
  }
  function resetDashboardNetworkConfig() {
    saveDashboardNetworkConfig.mutate(dashboardNetworkDefaultConfig);
  }
  const [networkConfigOpen, setNetworkConfigOpen] = useState(false);

  const filteredNetworkAccounts = useMemo(
    () => filterAccountsByDashboardNetworkConfig(dashboardEligibleAccounts, dashboardNetworkConfig),
    [dashboardEligibleAccounts, dashboardNetworkConfig],
  );
  const filteredNetworkPots = useMemo(
    () => filterPotsByDashboardNetworkConfig(savingPotBalances, dashboardNetworkConfig),
    [savingPotBalances, dashboardNetworkConfig],
  );
  const dashboardNetworkNodes = useMemo(() => {
    const accountNodes = buildAccountNetworkNodes(
      filteredNetworkAccounts,
      memberMap,
      accountAccentPalette,
      t('dashboard.shared'),
      t('dashboard.unnamedPerson'),
    );
    const potNodes = buildPotNetworkNodes(filteredNetworkPots, accountAccentPalette, t('dashboard.pots'));
    return combineDashboardNetworkNodes(accountNodes, potNodes, accountAccentPalette);
  }, [accountAccentPalette, filteredNetworkAccounts, filteredNetworkPots, memberMap, t]);
  const dashboardNetworkTotal = useMemo(
    () => sumBalances(dashboardNetworkNodes, (node) => node.value),
    [dashboardNetworkNodes],
  );

  const dashboardNetworkAccountOptions = useMemo(
    () =>
      everydayAccounts.map((account) => ({
        id: account.id,
        name: account.name,
        subtitle: account.owner_profile_id
          ? getPersonLabel(memberMap.get(account.owner_profile_id), t('dashboard.unnamedPerson'))
          : t('dashboard.shared'),
        balance: Number(account.current_balance ?? account.balance ?? 0),
      })),
    [everydayAccounts, memberMap, t],
  );
  const dashboardNetworkInvestmentOptions = useMemo(
    () =>
      investmentAccounts.map((account) => ({
        id: account.id,
        name: account.name,
        subtitle: account.owner_profile_id
          ? getPersonLabel(memberMap.get(account.owner_profile_id), t('dashboard.unnamedPerson'))
          : t('dashboard.shared'),
        balance: Number(account.current_balance ?? account.balance ?? 0),
      })),
    [investmentAccounts, memberMap, t],
  );
  const dashboardNetworkSavingsOptions = useMemo(
    () =>
      savingsAccounts.map((account) => ({
        id: account.id,
        name: account.name,
        subtitle: account.owner_profile_id
          ? getPersonLabel(memberMap.get(account.owner_profile_id), t('dashboard.unnamedPerson'))
          : t('dashboard.shared'),
        balance: Number(account.current_balance ?? account.balance ?? 0),
      })),
    [savingsAccounts, memberMap, t],
  );
  const dashboardNetworkPotOptions = useMemo(
    () =>
      savingPotBalances.map((pot) => ({
        id: pot.id,
        name: pot.name,
        balance: Number(pot.balance ?? 0),
      })),
    [savingPotBalances],
  );
  const dashboardNetworkConfigGroups: DashboardNetworkConfigGroupDef[] = useMemo(
    () => [
      {
        group: 'accountIds',
        label: t('dashboard.accounts'),
        hint: t('dashboard.networkConfigAccountsHint'),
        emptyLabel: t('insights.wageFlow.noAccounts'),
        iconName: 'wallet-outline',
        options: dashboardNetworkAccountOptions,
      },
      {
        group: 'investmentAccountIds',
        label: t('dashboard.investmentAccountsTitle'),
        hint: t('dashboard.investmentAccountsSubtitle', { count: investmentAccounts.length }),
        emptyLabel: t('dashboard.noInvestmentAccounts'),
        iconName: 'trending-up-outline',
        options: dashboardNetworkInvestmentOptions,
      },
      {
        group: 'savingsAccountIds',
        label: t('dashboard.savingsAccountsTitle'),
        hint: t('dashboard.savingsAccountsSubtitle', { count: savingsAccounts.length }),
        emptyLabel: t('dashboard.noSavingsAccounts'),
        iconName: 'file-tray-full-outline',
        options: dashboardNetworkSavingsOptions,
      },
      {
        group: 'potIds',
        label: t('dashboard.savingPotsTitle'),
        hint: t('dashboard.savingPotsSubtitle', { count: savingPotBalances.length }),
        emptyLabel: t('dashboard.noSavingPots'),
        iconName: 'flag-outline',
        options: dashboardNetworkPotOptions,
      },
    ],
    [
      dashboardNetworkAccountOptions,
      dashboardNetworkInvestmentOptions,
      dashboardNetworkPotOptions,
      dashboardNetworkSavingsOptions,
      investmentAccounts.length,
      savingPotBalances.length,
      savingsAccounts.length,
      t,
    ],
  );
  // ---- end accounts network 3D config -----------------------------------

  return (
    <>
    <Section
      title={t('dashboard.networkTitle')}
      subtitle={t('dashboard.networkSubtitle')}
      collapsible
      defaultCollapsed={responsive.isPhone}
      action={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('dashboard.networkConfigButtonLabel')}
          onPress={() => setNetworkConfigOpen(true)}
          style={({ pressed }) => [
            {
              width: spacing(9),
              height: spacing(9),
              borderRadius: radius.lg,
              alignItems: 'center',
              justifyContent: 'center',
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.surfaceMuted,
            },
            pressed && { opacity: 0.85 },
          ]}
        >
          <Ionicons name="settings-outline" size={18} color={colors.textSecondary} />
        </Pressable>
      }
    >
      <AccountsNetworkSection nodes={dashboardNetworkNodes} totalValue={dashboardNetworkTotal} />
    </Section>

    <DashboardNetworkConfigPanel
      visible={networkConfigOpen}
      onClose={() => setNetworkConfigOpen(false)}
      config={dashboardNetworkConfig}
      groups={dashboardNetworkConfigGroups}
      onChangeGroup={setDashboardNetworkGroupSelection}
      onShowEverything={resetDashboardNetworkConfig}
    />
    </>
  );
}
