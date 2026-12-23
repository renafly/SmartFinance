import type { ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useReducedMotion } from "react-native-reanimated";

import { useTheme } from "@/theme/ThemeProvider";
import { motion } from "@/theme/motion";

/*
 * Mouse-only extras for the public pages. They write to the element directly:
 * a pointer move fires too often to re-render the page for it.
 */

const MAX_PULL = 6;

/** Its child leans up to 6 px towards the mouse while the mouse is over it. */
export function Magnetic({ children }: { children: ReactNode }) {
  const reduceMotion = useReducedMotion();
  const pull = (area: HTMLElement, x: number, y: number) => {
    (area.firstElementChild as HTMLElement).style.transform = `translate(${x}px, ${y}px)`;
  };

  return (
    <View
      onPointerMove={(event) => {
        const { pointerType, clientX, clientY } = event.nativeEvent;
        if (reduceMotion || pointerType !== "mouse") return;
        // The outer box stays put, so the button can't run away from its own hover area.
        const area = event.currentTarget as unknown as HTMLElement;
        const box = area.getBoundingClientRect();
        pull(
          area,
          ((clientX - box.left) / box.width - 0.5) * 2 * MAX_PULL,
          ((clientY - box.top) / box.height - 0.5) * 2 * MAX_PULL,
        );
      }}
      onPointerLeave={(event) => pull(event.currentTarget as unknown as HTMLElement, 0, 0)}
    >
      <View style={styles.pulled}>{children}</View>
    </View>
  );
}

/** A card with a soft light that follows the mouse. */
export function SpotlightCard({ style, children }: { style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const { colors } = useTheme();
  const reduceMotion = useReducedMotion();
  const light = (card: HTMLElement) => card.firstElementChild as HTMLElement;

  return (
    <View
      style={[style, styles.spotlightCard]}
      onPointerMove={(event) => {
        const { pointerType, clientX, clientY } = event.nativeEvent;
        if (reduceMotion || pointerType !== "mouse") return;
        const card = event.currentTarget as unknown as HTMLElement;
        const box = card.getBoundingClientRect();
        light(card).style.backgroundImage =
          `radial-gradient(220px circle at ${clientX - box.left}px ${clientY - box.top}px, ${colors.primary}1F, transparent)`;
        light(card).style.opacity = "1";
      }}
      onPointerLeave={(event) => {
        light(event.currentTarget as unknown as HTMLElement).style.opacity = "0";
      }}
    >
      <View pointerEvents="none" style={styles.light} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  pulled: {
    transitionProperty: "transform",
    transitionDuration: `${motion.state.duration}ms`,
    transitionTimingFunction: "ease-out",
  } as ViewStyle,
  spotlightCard: { overflow: "hidden" },
  light: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    opacity: 0,
    transitionProperty: "opacity",
    transitionDuration: `${motion.state.duration}ms`,
  } as ViewStyle,
});
