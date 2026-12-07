import { MutationCache, QueryClient } from '@tanstack/react-query';

// Default options + mutation defaults live here, in one place, so every
// query/mutation in Kintally inherits sane retry/staleTime
// behavior instead of each call site repeating it.
let queryClient: QueryClient;

queryClient = new QueryClient({
  mutationCache: new MutationCache({
    // Fire-and-forget: refresh everything in the background, but don't make
    // every mutateAsync() (and the UI awaiting it) wait for every active
    // query in the app to refetch first.
    onSuccess: () => {
      void queryClient.invalidateQueries();
    },
  }),
  defaultOptions: {
    queries: {
      staleTime: 60 * 1000,
      retry: 2,
      refetchOnWindowFocus: false,
    },
    mutations: {
      retry: 0,
    },
  },
});

export { queryClient };
