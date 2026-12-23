import { useMutation, useQueryClient } from "@tanstack/react-query";

import { invalidateHouseholdData } from "@/lib/query-invalidation";
import { categoriesService } from "../services/categories.service";

const MUTATION_KEY = ["reorder-categories"];

type CachedCategory = { id: string; sort_order: number };

/** Saves the order of sibling categories. The new order shows at once and is put back if saving fails. */
export function useReorderCategories() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationKey: MUTATION_KEY,
    // One save at a time, so quick moves reach the server in the order they were made.
    scope: { id: MUTATION_KEY[0] },
    mutationFn: categoriesService.reorderCategories,
    onMutate: async ({ householdId, categoryIds }) => {
      const queryKey = ["categories", householdId];
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueriesData<CachedCategory[]>({ queryKey });
      const position = new Map(categoryIds.map((id, index) => [id, index]));
      queryClient.setQueriesData<CachedCategory[]>({ queryKey }, (categories) =>
        categories
          ?.map((category) => ({ ...category, sort_order: position.get(category.id) ?? category.sort_order }))
          .sort((a, b) => a.sort_order - b.sort_order),
      );
      return { previous };
    },
    onError: (_error, _input, context) => {
      context?.previous.forEach(([key, categories]) => queryClient.setQueryData(key, categories));
    },
    onSettled: () => {
      // Refetching between two quick moves would show the older order for a moment.
      if (queryClient.isMutating({ mutationKey: MUTATION_KEY }) === 1) invalidateHouseholdData(queryClient);
    },
  });
}
