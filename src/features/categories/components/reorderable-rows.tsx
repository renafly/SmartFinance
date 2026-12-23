import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { PanResponder, View, type ViewStyle } from "react-native";
import Animated, { LinearTransition, useAnimatedStyle, useSharedValue, type SharedValue } from "react-native-reanimated";

import { motion } from "@/theme/motion";
import { radius } from "@/theme/radius";
import { spacing } from "@/theme/spacing";
import { useTheme } from "@/theme/ThemeProvider";

import { dropIndex } from "../reorder";

const HANDLE_HEIGHT = spacing(7);

type ReorderableRowsProps = {
  ids: string[];
  onMove: (id: string, toIndex: number) => void;
  /** Renders a row; `handle` is what the user drags it by. */
  children: (id: string, handle: ReactNode) => ReactNode;
};

/**
 * Rows the user can drag into another order. A line shows where the row will
 * land. Mouse and touch only: the caller must offer another way to move a row.
 * shortcut: the list doesn't scroll while dragging near its edge; add it if long lists need it.
 */
export function ReorderableRows({ ids, onMove, children }: ReorderableRowsProps) {
  const { colors } = useTheme();
  const heights = useRef(new Map<string, number>());
  const offset = useSharedValue(0);
  const [drag, setDrag] = useState<{ id: string; to: number } | null>(null);

  // Rows slide only when their order changes, not when one of them opens or closes.
  const order = ids.join();
  const [shownOrder, setShownOrder] = useState(order);
  const [sliding, setSliding] = useState(false);
  if (order !== shownOrder) {
    setShownOrder(order);
    setSliding(true);
  }
  useEffect(() => {
    if (!sliding) return;
    const timer = setTimeout(() => setSliding(false), motion.move.duration);
    return () => clearTimeout(timer);
  }, [sliding, shownOrder]);

  const latest = useRef({ ids, onMove });
  useEffect(() => {
    latest.current = { ids, onMove };
  }, [ids, onMove]);

  // Stable, because a new PanResponder in the middle of a drag would lose it.
  const onDrag = useCallback(
    (id: string, dy: number, phase: "move" | "drop" | "cancel") => {
      const { ids: current, onMove: move } = latest.current;
      const to = dropIndex(
        current.map((item) => heights.current.get(item) ?? 0),
        current.indexOf(id),
        dy,
        HANDLE_HEIGHT / 2,
      );
      offset.set(phase === "move" ? dy : 0);
      if (phase === "move") {
        setDrag((shown) => (shown?.id === id && shown.to === to ? shown : { id, to }));
        return;
      }
      setDrag(null);
      if (phase === "drop") move(id, to);
    },
    [offset],
  );

  const from = drag ? ids.indexOf(drag.id) : -1;

  return ids.map((id, index) => {
    const dragged = drag?.id === id;
    const isTarget = drag !== null && drag.to === index && !dragged;
    return (
      <Animated.View
        key={id}
        layout={sliding ? LinearTransition.duration(motion.move.duration) : undefined}
        onLayout={({ nativeEvent }) => heights.current.set(id, nativeEvent.layout.height)}
        style={dragged ? { zIndex: 1 } : undefined}
      >
        <DraggedRow offset={offset} dragged={dragged}>
          {children(id, <Handle id={id} color={colors.textSecondary} onDrag={onDrag} />)}
        </DraggedRow>
        {isTarget ? (
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              left: spacing(4),
              right: 0,
              height: 2,
              backgroundColor: colors.primary,
              ...(drag.to < from ? { top: 0 } : { bottom: 0 }),
            }}
          />
        ) : null}
      </Animated.View>
    );
  });
}

function DraggedRow({ offset, dragged, children }: { offset: SharedValue<number>; dragged: boolean; children: ReactNode }) {
  const { colors } = useTheme();
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: dragged ? offset.value : 0 }] }));
  return (
    <Animated.View style={[dragged && { backgroundColor: colors.surface, borderRadius: radius.md, opacity: 0.92 }, style]}>
      {children}
    </Animated.View>
  );
}

function Handle({
  id,
  color,
  onDrag,
}: {
  id: string;
  color: string;
  onDrag: (id: string, dy: number, phase: "move" | "drop" | "cancel") => void;
}) {
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: (_event, { dy }) => onDrag(id, dy, "move"),
        onPanResponderRelease: (_event, { dy }) => onDrag(id, dy, "drop"),
        onPanResponderTerminate: () => onDrag(id, 0, "cancel"),
      }),
    [id, onDrag],
  );

  return (
    <View
      {...panResponder.panHandlers}
      testID={`drag-${id}`}
      aria-hidden
      style={[{ width: spacing(6), height: HANDLE_HEIGHT, alignItems: "center", justifyContent: "center" }, webHandle]}
    >
      <Ionicons name="reorder-two-outline" size={16} color={color} />
    </View>
  );
}

// Web only: without touchAction a finger would scroll the page instead of dragging.
const webHandle = { cursor: "grab", touchAction: "none", userSelect: "none" } as unknown as ViewStyle;
