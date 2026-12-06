import { QueryObserver } from "@tanstack/react-query";

import { queryClient } from "./queryClient";

describe("queryClient mutation defaults", () => {
  afterEach(() => queryClient.clear());

  it("resolves a mutation without waiting for the app-wide refetch it triggers", async () => {
    let finishRefetch!: () => void;
    let fetches = 0;
    const observer = new QueryObserver(queryClient, {
      queryKey: ["slow-active-query"],
      queryFn: () => {
        fetches += 1;
        return fetches === 1
          ? Promise.resolve("initial")
          : new Promise<string>((resolve) => {
              finishRefetch = () => resolve("refetched");
            });
      },
    });
    const unsubscribe = observer.subscribe(() => {});
    await queryClient.getQueryCache().find({ queryKey: ["slow-active-query"] })!.promise;

    const mutation = queryClient.getMutationCache().build(queryClient, {
      mutationFn: async () => "saved",
    });

    await expect(mutation.execute(undefined)).resolves.toBe("saved");
    // The refetch was still started (everything stays fresh), just not awaited.
    expect(fetches).toBe(2);

    finishRefetch();
    unsubscribe();
  });
});
