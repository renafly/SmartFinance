import { View } from "react-native";
import Svg, { G, Path, Rect, Text as SvgText } from "react-native-svg";

import { buildRibbonPath, svgPressProps, useChartWidth } from "@/features/financial-insights/components/insight-charts";
import { useTheme } from "@/theme/ThemeProvider";

import type { Flow, FlowNode } from "../flow";

const PAD = 12;
const BAR = 12;
const LINE = 13;
const STUB = 28;

/**
 * Layered ribbons: one column per hop, bar height and ribbon width proportional to the
 * amount (plan §8). Unallocated money is a grey stub, outstanding money a dashed box.
 */
export function FlowChart({
  flow,
  label,
  money,
  onOpenTransaction,
}: {
  flow: Flow;
  label: (node: FlowNode) => string;
  money: (value: number) => string;
  onOpenTransaction: (id: string) => void;
}) {
  const { colors } = useTheme();
  const { width, onLayout } = useChartWidth();

  const columns = Math.max(...flow.nodes.map((n) => n.column)) + 1;
  const byColumn = Array.from({ length: columns }, (_, c) => flow.nodes.filter((n) => n.column === c));
  const tallest = Math.max(...byColumn.map((nodes) => nodes.length));
  // An account label is "name · owner": the name gets its own line, so neither is cut short.
  const lines = new Map(
    flow.nodes.map((node) => {
      const text = label(node);
      const split = node.accountId ? text.indexOf(" · ") : -1;
      return [node.key, split < 0 ? [text] : [text.slice(0, split), text.slice(split + 3)]];
    }),
  );
  const LABEL = 4 + LINE * (Math.max(...[...lines.values()].map((l) => l.length)) + 1); // room above each node
  const height = Math.max(220, tallest * (60 + LABEL));
  const maxTotal = Math.max(...byColumn.map((nodes) => nodes.reduce((sum, n) => sum + n.amount, 0)), 0.01);
  const scale = (height - PAD * 2 - LABEL * tallest) / maxTotal;
  const step = columns > 1 ? (width - PAD * 2 - BAR - STUB) / (columns - 1) : 0;

  const box = new Map<string, { x: number; y: number; h: number }>();
  byColumn.forEach((nodes, c) => {
    let y = PAD;
    for (const node of nodes) {
      const h = Math.max(node.amount * scale, 3);
      box.set(node.key, { x: PAD + c * step, y: y + LABEL, h });
      y += LABEL + h;
    }
  });

  const outUsed = new Map<string, number>();
  const inUsed = new Map<string, number>();
  const ribbons = flow.edges.map((edge, index) => {
    const from = box.get(edge.from)!;
    const to = box.get(edge.to)!;
    const thickness = Math.min(Math.max(edge.amount * scale, 1.5), from.h, to.h);
    // Minimum-width ribbons on a tiny bar would stack past it; keep them inside the bar.
    const leftTop = from.y + Math.min(outUsed.get(edge.from) ?? 0, from.h - thickness);
    const rightTop = to.y + Math.min(inUsed.get(edge.to) ?? 0, to.h - thickness);
    outUsed.set(edge.from, (outUsed.get(edge.from) ?? 0) + thickness);
    inUsed.set(edge.to, (inUsed.get(edge.to) ?? 0) + thickness);
    const leftX = from.x + BAR;
    const d = buildRibbonPath({
      leftX,
      leftTop,
      leftBottom: leftTop + thickness,
      rightX: to.x,
      rightTop,
      rightBottom: rightTop + thickness,
      midX: (leftX + to.x) / 2,
    });
    return <Path key={index} d={d} fill={colors.primary} fillOpacity={0.3} {...svgPressProps(() => onOpenTransaction(edge.transactionId))} />;
  });

  const lastColumn = columns - 1;
  return (
    <View onLayout={onLayout}>
      <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        {ribbons}
        {flow.nodes.map((node) => {
          const { x, y, h } = box.get(node.key)!;
          const stubH = node.stub ? Math.min(node.stub.amount * scale, h) : 0;
          const anchor = node.column === lastColumn && columns > 1 ? "end" : "start";
          const textX = anchor === "end" ? x + BAR : x;
          const transaction = node.expense ?? node.income;
          const press = transaction ? svgPressProps(() => onOpenTransaction(transaction.id)) : {};
          return (
            <G key={node.key}>
              {lines.get(node.key)!.map((line, i, all) => (
                <SvgText
                  key={i}
                  x={textX}
                  y={y - 4 - LINE * (all.length - i)}
                  fontSize={11}
                  fontWeight={i === 0 ? "600" : "400"}
                  fill={colors.text}
                  textAnchor={anchor}
                  {...press}
                >
                  {truncate(line)}
                </SvgText>
              ))}
              <SvgText x={textX} y={y - 4} fontSize={11} fill={colors.textSecondary} textAnchor={anchor}>
                {money(node.amount)}
              </SvgText>
              <Rect
                x={x}
                y={y}
                width={BAR}
                height={h - (node.stub?.kind === "outstanding" ? stubH : 0)}
                rx={2}
                fill={node.expense ? colors.financialNegative : node.income ? colors.financialPositive : colors.primary}
                {...press}
              />
              {node.stub?.kind === "outstanding" ? (
                <Rect x={x} y={y + h - stubH} width={BAR} height={stubH} rx={2} fill="none" stroke={colors.financialNegative} strokeDasharray="3 2" />
              ) : null}
              {node.stub?.kind === "unallocated" ? (
                <Rect x={x + BAR} y={y + h - stubH} width={STUB} height={stubH} fill={colors.border} />
              ) : null}
            </G>
          );
        })}
      </Svg>
    </View>
  );
}

function truncate(text: string) {
  return text.length > 21 ? `${text.slice(0, 20)}…` : text;
}
