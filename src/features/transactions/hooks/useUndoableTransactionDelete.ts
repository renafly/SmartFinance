import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { TOAST_ACTION_MS, useToast } from "@/providers/ToastProvider";

import { useDeleteTransaction } from "./useDeleteTransaction";

/** A little longer than the toast, so an Undo pressed at its last moment still counts. */
export const DELETE_DELAY_MS = TOAST_ACTION_MS + 500;

/**
 * Deletes a transaction with an Undo: the row is hidden first and deleted for
 * real when the Undo expires, because recreating it would lose its
 * attachments, splits and links. Closing the app before then keeps it.
 * Leaving the screen, or deleting another one, deletes the waiting one at once.
 */
export function useUndoableTransactionDelete() {
  const { t } = useTranslation("common");
  const { show } = useToast();
  const { mutateAsync: deleteNow } = useDeleteTransaction();
  const [hiddenIds, setHiddenIds] = useState<ReadonlySet<string>>(new Set());
  const waiting = useRef<{ id: string; timer: ReturnType<typeof setTimeout> } | null>(null);

  const setHidden = useCallback((id: string, hidden: boolean) => {
    setHiddenIds((current) => {
      const next = new Set(current);
      if (hidden) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  /** Deletes the waiting transaction, if there is one; says whether there was. */
  const commit = useCallback(() => {
    if (!waiting.current) return false;
    const { id, timer } = waiting.current;
    clearTimeout(timer);
    waiting.current = null;
    deleteNow(id).catch(() => {
      setHidden(id, false);
      show(t("transactions.deleteError"));
    });
    return true;
  }, [deleteNow, setHidden, show, t]);

  // The timer and the cleanup below outlive the render that created them.
  const latest = useRef({ commit, show, t });
  useEffect(() => {
    latest.current = { commit, show, t };
  }, [commit, show, t]);

  const remove = useCallback(
    (id: string) => {
      commit();
      setHidden(id, true);
      waiting.current = { id, timer: setTimeout(() => latest.current.commit(), DELETE_DELAY_MS) };
      show(t("transactions.deleteSuccess"), {
        label: t("undo"),
        onPress: () => {
          if (waiting.current?.id !== id) return;
          clearTimeout(waiting.current.timer);
          waiting.current = null;
          setHidden(id, false);
        },
      });
    },
    [commit, setHidden, show, t],
  );

  useFocusEffect(
    useCallback(
      () => () => {
        const { commit: commitWaiting, show: showToast, t: translate } = latest.current;
        // Replaces the toast whose Undo no longer works.
        if (commitWaiting()) showToast(translate("transactions.deleteSuccess"));
      },
      [],
    ),
  );

  return { hiddenIds, remove };
}
