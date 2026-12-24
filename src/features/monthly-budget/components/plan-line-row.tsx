import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';

import { CategoryPicker, type CategoryPickerCategory } from '@/components/category-picker';
import { useTheme } from '@/theme/ThemeProvider';
import { useResponsiveMetrics } from '@/theme/responsive';
import { typography } from '@/theme/typography';
import { radius } from '@/theme/radius';
import { spacing } from '@/theme/spacing';
import type { PlannedItemDraft } from '@/features/planned-items/types';
import type { BudgetAccountLike, BudgetMemberLike } from '../types';
import { rowToAccountId, type PlanRow, type PlanRowIssue } from '../monthly-plan';
import { planRowStatus } from '../ui-utils';
import { PLAN_CONTROL_HEIGHT, PlanAccountSelect, PlanAmountInput, ScheduleFields, usePlanInputStyle } from './plan-fields';

const INCOME_ACCOUNT_TYPES = ['cash', 'bank'];
const AMOUNT_WIDTH_WIDE = 130;
const AMOUNT_WIDTH_PHONE = 110;
const ICON_BUTTON = 36;

export type IncomeLineRowProps = {
  row: PlanRow;
  /** "YYYY-MM" currently shown. */
  month: string;
  accounts: BudgetAccountLike[];
  members: BudgetMemberLike[];
  categories: CategoryPickerCategory[];
  issues: PlanRowIssue[];
  showIssues: boolean;
  onChange: (patch: Partial<PlannedItemDraft>) => void;
  onRemove: () => void;
};

/**
 * One income line: name and actions above, account and amount below -- side by
 * side they leave no room for the names next to the sidebar. Category and
 * schedule sit under options.
 */
export function IncomeLineRow({ row, month, accounts, members, categories, issues, showIssues, onChange, onRemove }: IncomeLineRowProps) {
  const { t, i18n } = useTranslation('common');
  const { colors } = useTheme();
  const responsive = useResponsiveMetrics();
  const inputStyle = usePlanInputStyle();
  const [expanded, setExpanded] = useState(false);

  const draft = row.draft;
  const accountId = rowToAccountId(row);
  const hasIssues = showIssues && issues.length > 0;
  const { note: statusNote, excluded: dimmed } = planRowStatus(row, month, t, i18n.language);

  const nameInput = (
    <TextInput
      value={draft.name}
      onChangeText={(value) => onChange({ name: value })}
      placeholder={t('budget.plan.incomeNamePlaceholder')}
      placeholderTextColor={colors.textSecondary}
      accessibilityLabel={t('budget.plan.nameLabel')}
      style={inputStyle}
    />
  );
  const accountSelect = (
    <PlanAccountSelect
      label={t('budget.plan.incomeAccount')}
      placeholder={t('budget.plan.selectIncomeAccount')}
      accounts={accounts.filter((account) => account.id === accountId || (!account.is_archived && INCOME_ACCOUNT_TYPES.includes(account.type)))}
      members={members}
      value={accountId}
      onChange={(id) => {
        const current = draft.destinations[0];
        onChange({ destinations: [current ? { ...current, destinationAccountId: id } : { id: `dest-${row.key}`, destinationAccountId: id, amount: '', percent: '', categoryId: null }] });
      }}
    />
  );
  const iconButton = (name: string, color: string, label: string, onPress: () => void, isExpanded?: boolean) => (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ expanded: isExpanded }}
      style={({ pressed }) => [{ width: ICON_BUTTON, height: PLAN_CONTROL_HEIGHT, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 }]}
    >
      <Ionicons name={name as any} size={19} color={color} />
    </Pressable>
  );
  const icons = (
    <View style={{ flexDirection: 'row', gap: spacing(1) } as any}>
      {iconButton(expanded ? 'chevron-up' : statusNote ? 'calendar-outline' : 'options-outline', statusNote && !expanded ? colors.warning : colors.textSecondary, t('budget.plan.moreOptions'), () => setExpanded((current) => !current), expanded)}
      {iconButton('trash-outline', colors.destructive, t('budget.plan.remove'), onRemove)}
    </View>
  );

  return (
    <View style={{ gap: spacing(2), padding: spacing(2), borderRadius: radius.lg, borderWidth: 1, borderColor: hasIssues ? colors.destructive : colors.border, backgroundColor: colors.surfaceMuted } as any}>
      <View style={{ gap: spacing(2), opacity: dimmed ? 0.6 : 1 } as any}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing(2) } as any}>
          <View style={{ flex: 1, minWidth: 0 } as any}>{nameInput}</View>
          {icons}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing(2) } as any}>
          <View style={{ flex: 1, minWidth: 0 } as any}>{accountSelect}</View>
          <View style={{ width: responsive.isPhone ? AMOUNT_WIDTH_PHONE : AMOUNT_WIDTH_WIDE } as any}>
            <PlanAmountInput value={draft.amount} name={draft.name} onChange={(amount) => onChange({ amount })} />
          </View>
        </View>
      </View>

      {hasIssues ? (
        <Text style={{ color: colors.destructive, fontSize: typography.fontSize[12], paddingHorizontal: spacing(1) } as any}>
          {issues.map((issue) => t(`budget.plan.issues.${issue}`)).join(' · ')}
        </Text>
      ) : null}

      {expanded ? (
        <View style={{ gap: spacing(2.5), padding: spacing(1), paddingTop: spacing(2.5), borderTopWidth: 1, borderTopColor: colors.border } as any}>
          {statusNote ? <Text style={{ color: colors.textSecondary, fontSize: typography.fontSize[13] } as any}>{statusNote}</Text> : null}
          <CategoryPicker
            label={t('budget.plan.category')}
            placeholder={t('budget.plannedItems.categoryPlaceholder')}
            categories={categories}
            selectedId={draft.categoryId || null}
            onChange={(categoryId) => onChange({ categoryId: categoryId ?? '' })}
          />
          <ScheduleFields draft={draft} month={month} onChange={onChange} />
        </View>
      ) : null}
    </View>
  );
}
