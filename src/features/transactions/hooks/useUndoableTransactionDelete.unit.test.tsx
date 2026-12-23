import { act, renderHook } from "@testing-library/react-native";

import { DELETE_DELAY_MS, useUndoableTransactionDelete } from "./useUndoableTransactionDelete";

const mockDelete = jest.fn();
const mockShow = jest.fn();

// Leaving the screen runs the focus cleanup, which unmounting does here.
jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => () => void) => jest.requireActual("react").useEffect(effect, [effect]),
}));
jest.mock("react-i18next", () => {
  const t = (key: string) => key;
  return { useTranslation: () => ({ t }) };
});
jest.mock("@/providers/ToastProvider", () => ({ TOAST_ACTION_MS: 5000, useToast: () => ({ show: mockShow }) }));
jest.mock("./useDeleteTransaction", () => ({ useDeleteTransaction: () => ({ mutateAsync: mockDelete }) }));

const undo = () => act(async () => mockShow.mock.calls.at(-1)[1].onPress());
const wait = (ms: number) => act(async () => jest.advanceTimersByTime(ms));

describe("useUndoableTransactionDelete", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockDelete.mockResolvedValue(undefined);
  });
  afterEach(() => jest.useRealTimers());

  async function setup() {
    const hook = await renderHook(() => useUndoableTransactionDelete());
    const remove = (id: string) => act(async () => hook.result.current.remove(id));
    const hidden = () => [...hook.result.current.hiddenIds];
    return { ...hook, remove, hidden };
  }

  it("hides the row at once and deletes it once, when the Undo has expired", async () => {
    const { remove, hidden } = await setup();
    await remove("a");
    expect(hidden()).toEqual(["a"]);
    await wait(DELETE_DELAY_MS - 1);
    expect(mockDelete).not.toHaveBeenCalled();
    await wait(60000);
    expect(mockDelete.mock.calls).toEqual([["a"]]);
    expect(hidden()).toEqual(["a"]);
  });

  it("keeps the transaction when undone", async () => {
    const { remove, hidden, unmount } = await setup();
    await remove("a");
    await undo();
    expect(hidden()).toEqual([]);
    await wait(60000);
    await unmount();
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it("deletes the first at once when a second is deleted, and Undo brings back only the second", async () => {
    const { remove, hidden } = await setup();
    await remove("a");
    await remove("b");
    expect(mockDelete.mock.calls).toEqual([["a"]]);
    await undo();
    expect(hidden()).toEqual(["a"]);
    await wait(60000);
    expect(mockDelete.mock.calls).toEqual([["a"]]);
  });

  it("deletes at once on leaving the screen, replacing the toast that offered Undo", async () => {
    const { remove, unmount } = await setup();
    await remove("a");
    await unmount();
    expect(mockDelete.mock.calls).toEqual([["a"]]);
    expect(mockShow).toHaveBeenLastCalledWith("transactions.deleteSuccess");
    await wait(60000);
    expect(mockDelete).toHaveBeenCalledTimes(1);
  });

  it("shows the row again with an error when the delete fails", async () => {
    mockDelete.mockRejectedValue(new Error("offline"));
    const { remove, hidden } = await setup();
    await remove("a");
    await wait(DELETE_DELAY_MS);
    expect(hidden()).toEqual([]);
    expect(mockShow).toHaveBeenLastCalledWith("transactions.deleteError");
  });
});
