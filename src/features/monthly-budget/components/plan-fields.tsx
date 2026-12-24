import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { GroupedAccountSelect } from '@/components/grouped-account-select';
import { Pill } from '@/components/migrated-page';
import { MUTED } from '@/features/dashboard/components/transfers-card';
import { SegmentedControl } from '@/components/segmented-control';
import { useTheme } from '@/theme/ThemeProvider';
import { darkColors } from '@/theme/colors';
import { typography } from '@/theme/typography';
import { radius } from '@/theme/radius';
import { spacing } from '@/theme/spacing';
import { maskCurrencyText } from '@/shared/lib/mask-currency';
import { usePrivacyStore } from '@/stores/privacyStore';
import type { PlannedItemDraft } from '@/features/planned-items/types';
import type { BudgetAccountLike, BudgetMemberLike } from '../types';
import { MONTH_OPTIONS, formatMonthLabel, shortMonthName } from '../ui-utils';

/** Every inline control on the Monthly Budget is this tall, so lines line up; an account whose owner line wraps grows. */
export const PLAN_CONTROL_HEIGHT = 48;

/** Text and tiles inside the page's Home-style blocks, which are dark in both themes. */
export const planStyles = StyleSheet.create({
  strong: { fontFamily: typography.fontFamily.semibold, fontSize: 14, lineHeight: 20, color: darkColors.foreground },
  muted: { fontFamily: typography.fontFamily.medium, fontSize: 14, lineHeight: 20, color: MUTED },
  small: { fontFamily: typography.fontFamily.medium, fontSize: 12, lineHeight: 16, color: MUTED },
  amount: { flexShrink: 0, fontVariant: ['tabular-nums'] },
  darkInk: { color: darkColors.background },
  tile: { borderRadius: 18, padding: 14, gap: 10 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  copy: { flex: 1, minWidth: 0 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});

export function usePlanInputStyle() {
  const { colors } = useTheme();
  return {
    height: PLAN_CONTROL_HEIGHT,
    paddingHorizontal: spacing(3),
    borderWidth: 1,
    borderRadius: radius.md,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    color: colors.text,
    fontFamily: typography.fontFamily.medium,
    fontSize: typography.fontSize[14],
  } as any;
}

export function PlanAccountSelect({
  label,
  placeholder,
  accounts,
  members,
  value,
  onChange,
}: {
  label: string;
  placeholder: string;
  accounts: BudgetAccountLike[];
  members: BudgetMemberLike[];
  value: string;
  onChange: (accountId: string) => void;
}) {
  const { t } = useTranslation('common');
  const { colors } = useTheme();
  return (
    <GroupedAccountSelect
      hideLabel
      triggerStyle={{ minHeight: PLAN_CONTROL_HEIGHT, paddingVertical: spacing(1), paddingLeft: spacing(1), gap: spacing(1), borderRadius: radius.md, backgroundColor: colors.surface } as any}
      label={label}
      accounts={accounts}
      members={members}
      value={value}
      placeholder={placeholder}
      sharedLabel={t('budget.shared')}
      unassignedLabel={t('settings.unnamedUser')}
      typeLabels={t('accounts.types', { returnObjects: true }) as Record<string, string>}
      closeLabel={t('cancel')}
      onChange={onChange}
    />
  );
}

export function FieldLabel({ children }: { children: string }) {
  const { colors } = useTheme();
  return (
    <Text style={{ color: colors.textSecondary, fontSize: typography.fontSize[13], fontWeight: String(typography.fontWeight.semibold) } as any}>{children}</Text>
  );
}

/** Keeps only digits, separators and spaces -- parseAmount handles "1 000,50". */
function cleanAmountInput(value: string) {
  return value.replace(/[^0-9.,\s]/g, '');
}

/** Amount box; with "hide values" on it stays masked until it is being edited. */
export function PlanAmountInput({ value, name, onChange }: { value: string; /** Whose amount this is, for screen readers. */ name: string; onChange: (value: string) => void }) {
  const { t } = useTranslation('common');
  const { colors } = useTheme();
  const inputStyle = usePlanInputStyle();
  const hideValues = usePrivacyStore((state) => state.hideValues);
  const [focused, setFocused] = useState(false);
  return (
    <TextInput
      value={hideValues && !focused ? maskCurrencyText(value) : value}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onChangeText={(next) => onChange(cleanAmountInput(next))}
      keyboardType="decimal-pad"
      placeholder="0.00"
      placeholderTextColor={colors.textSecondary}
      accessibilityLabel={[t('budget.plan.amount'), name.trim()].filter(Boolean).join(' · ')}
      style={[inputStyle, { textAlign: 'right', fontWeight: String(typography.fontWeight.bold) }]}
    />
  );
}

/** Repeat schedule + pause toggle, shared by income lines and movements. */
export function ScheduleFields({
  draft,
  month,
  onChange,
}: {
  draft: PlannedItemDraft;
  month: string;
  onChange: (patch: Partial<PlannedItemDraft>) => void;
}) {
  const { t, i18n } = useTranslation('common');
  const { colors } = useTheme();
  const inputStyle = usePlanInputStyle();
  const onceMonth = draft.recurrenceType === 'one_time' && draft.oneTimeMonth ? draft.oneTimeMonth : month;

  function setRecurrence(type: PlannedItemDraft['recurrenceType']) {
    const patch: Partial<PlannedItemDraft> = { recurrenceType: type, isEstimate: false };
    if (type === 'one_time') patch.oneTimeMonth = month;
    if (type === 'interval' && !draft.startMonth) patch.startMonth = month;
    if (type === 'specific_months' && draft.recurrenceMonths.length === 0) patch.recurrenceMonths = [Number(month.slice(5, 7))];
    onChange(patch);
  }

  function toggleMonth(value: number) {
    onChange({
      recurrenceMonths: draft.recurrenceMonths.includes(value)
        ? draft.recurrenceMonths.filter((entry) => entry !== value)
        : [...draft.recurrenceMonths, value].sort((a, b) => a - b),
    });
  }

  return (
    <View style={{ gap: spacing(2.5) } as any}>
      <View style={{ gap: spacing(1.5) } as any}>
        <FieldLabel>{t('budget.plan.schedule')}</FieldLabel>
        <SegmentedControl
          accessibilityLabel={t('budget.plan.schedule')}
          value={draft.recurrenceType}
          onChange={setRecurrence}
          options={[
            { value: 'monthly', label: t('budget.plan.scheduleMonthly') },
            { value: 'specific_months', label: t('budget.plan.scheduleSpecificMonths') },
            { value: 'interval', label: t('budget.plan.scheduleInterval') },
            { value: 'one_time', label: t('budget.plan.scheduleOnce', { month: formatMonthLabel(onceMonth, i18n.language) }) },
          ]}
        />
        {draft.recurrenceType === 'specific_months' ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing(1) } as any}>
            {MONTH_OPTIONS.map((option) => (
              <Pill key={option.value} label={shortMonthName(option.value, i18n.language)} active={draft.recurrenceMonths.includes(option.value)} onPress={() => toggleMonth(option.value)} />
            ))}
          </View>
        ) : null}
        {draft.recurrenceType === 'interval' ? (
          <View style={{ gap: spacing(1), maxWidth: 240 } as any}>
            <Text style={{ color: colors.textSecondary, fontSize: typography.fontSize[12] } as any}>{t('budget.plan.everyNMonths')}</Text>
            <TextInput
              value={draft.recurrenceIntervalMonths}
              onChangeText={(value) => onChange({ recurrenceIntervalMonths: value.replace(/[^0-9]/g, '') })}
              keyboardType="number-pad"
              placeholder="3"
              placeholderTextColor={colors.textSecondary}
              accessibilityLabel={t('budget.plan.everyNMonths')}
              style={inputStyle}
            />
            <Text style={{ color: colors.textSecondary, fontSize: typography.fontSize[12] } as any}>
              {t('budget.plan.intervalStartsIn', { month: formatMonthLabel(draft.startMonth || month, i18n.language) })}
            </Text>
          </View>
        ) : null}
      </View>

      <Pressable onPress={() => onChange({ isActive: !draft.isActive })} accessibilityRole="button">
        <Text style={{ color: colors.primary, fontSize: typography.fontSize[13], fontWeight: String(typography.fontWeight.semibold) } as any}>
          {draft.isActive ? t('budget.plan.pause') : t('budget.plan.resume')}
        </Text>
      </Pressable>
    </View>
  );
}
