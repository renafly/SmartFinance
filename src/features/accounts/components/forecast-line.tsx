import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Line, Path } from "react-native-svg";

import { Amount } from "@/components/amount";
import { SegmentedControl } from "@/components/segmented-control";
import type { BalanceForecast } from "@/features/forecast/services/balance-forecast.service";
import { FORECAST_PERIOD_OPTIONS, formatForecastMonth, type ForecastPeriodMonths } from "@/features/forecast/ui-utils";
import { spacing } from "@/theme/spacing";
import { useTheme } from "@/theme/ThemeProvider";
import { textStyles } from "@/theme/typography";

const HEIGHT = 130;
const INSET = 8;

type ForecastLineProps = {
  forecast: BalanceForecast | undefined;
  loading: boolean;
  periodMonths: ForecastPeriodMonths;
  onChangePeriod: (period: ForecastPeriodMonths) => void;
};

/** The balance today, and where recurring payments and the budget take it. */
export function ForecastLine({ forecast, loading, periodMonths, onChangePeriod }: ForecastLineProps) {
  const { t } = useTranslation("common");
  const { colors } = useTheme();
  const [width, setWidth] = useState(320);

  const timeline = forecast?.timeline.slice(0, periodMonths) ?? [];
  const today = forecast?.currentBalance ?? 0;
  const last = timeline.at(-1);
  const negative = (value: number) => value < 0 && { color: colors.financialNegative };
  const moves = timeline.some((item) => item.movement !== 0);

  const points = [today, ...timeline.map((item) => item.balance)];
  const low = Math.min(...points);
  const high = Math.max(...points);
  const x = (index: number) => INSET + (index / (points.length - 1)) * (width - INSET * 2);
  const y = (value: number) => HEIGHT - INSET - ((value - low) / (high - low || 1)) * (HEIGHT - INSET * 2);
  const line = points.map((value, index) => `${index ? "L" : "M"}${x(index)} ${y(value)}`).join(" ");

  return (
    <View style={styles.block}>
      <View style={styles.figures}>
        <View style={styles.figure}>
          <Text style={[textStyles.label, styles.regular, { color: colors.textSecondary }]}>{t("accounts.today")}</Text>
          <Amount value={today} style={negative(today)} />
        </View>
        {moves && last ? (
          <View style={[styles.figure, styles.end]}>
            <Text style={[textStyles.label, styles.regular, { color: colors.textSecondary }]}>{formatForecastMonth(last.month)}</Text>
            <Amount value={last.balance} style={negative(last.balance)} />
          </View>
        ) : null}
      </View>
      {loading ? null : moves ? (
        <>
          <View
            accessible
            accessibilityRole="image"
            accessibilityLabel={t("forecast.chartLabel")}
            onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
          >
            <Svg width="100%" height={HEIGHT}>
              <Path d={`${line} L${x(points.length - 1)} ${HEIGHT} L${x(0)} ${HEIGHT} Z`} fill={colors.surfaceMuted} />
              {low < 0 && high > 0 ? (
                <Line x1={0} x2={width} y1={y(0)} y2={y(0)} stroke={colors.financialAttention} strokeDasharray="4 4" />
              ) : null}
              <Path d={line} fill="none" stroke={colors.text} strokeWidth={2} strokeLinejoin="round" />
              <Circle cx={x(0)} cy={y(today)} r={4} fill={colors.text} />
              <Circle cx={x(points.length - 1)} cy={y(points[points.length - 1])} r={4} fill={colors.surface} stroke={colors.text} strokeWidth={2} />
            </Svg>
          </View>
          <SegmentedControl
            accessibilityLabel={t("forecast.periodCaption")}
            value={String(periodMonths)}
            onChange={(value) => onChangePeriod(Number(value) as ForecastPeriodMonths)}
            options={FORECAST_PERIOD_OPTIONS.map((option) => ({ value: String(option), label: t("forecast.periodMonthsShort", { count: option }) }))}
          />
        </>
      ) : (
        <Text style={[textStyles.body, { color: colors.textSecondary }]}>{t("forecast.noMovements")}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: spacing(3) },
  figures: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", columnGap: spacing(3), rowGap: spacing(2) },
  figure: { gap: 2 },
  end: { alignItems: "flex-end" },
  regular: { fontWeight: "400" },
});
