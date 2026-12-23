import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react-native";
import type { PropsWithChildren } from "react";

import { categoriesService } from "../services/categories.service";
import { useReorderCategories } from "./useReorderCategories";

jest.mock("../services/categories.service", () => ({ categoriesService: { reorderCategories: jest.fn() } }));

const key = ["categories", "home", undefined, true];
const input = { householdId: "home", categoryIds: ["c", "a", "b"] };

describe("useReorderCategories", () => {
  async function setup() {
    const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity }, mutations: { gcTime: Infinity } } });
    client.setQueryData(key, ["a", "b", "c"].map((id, sort_order) => ({ id, sort_order })));
    const wrapper = ({ children }: PropsWithChildren) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    const { result } = await renderHook(() => useReorderCategories(), { wrapper });
    return { result, order: () => client.getQueryData<{ id: string }[]>(key)!.map(({ id }) => id).join("") };
  }

  it("shows the new order before the server answers", async () => {
    let answer = () => {};
    jest.mocked(categoriesService.reorderCategories).mockReturnValue(new Promise<void>((resolve) => (answer = resolve)));
    const { result, order } = await setup();
    await act(async () => result.current.mutate(input));
    expect(order()).toBe("cab");
    await act(async () => answer());
    expect(order()).toBe("cab");
  });

  it("puts the old order back when saving fails", async () => {
    jest.mocked(categoriesService.reorderCategories).mockRejectedValue(new Error("offline"));
    const { result, order } = await setup();
    await act(async () => result.current.mutateAsync(input).catch(() => {}));
    expect(order()).toBe("abc");
  });
});
