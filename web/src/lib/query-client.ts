import { QueryClient, useMutation, type QueryKey } from "@tanstack/react-query"

export const queryClient = new QueryClient()

/**
 * Applies a change to a cached query right away and rolls it back if the
 * request fails. The server's event refetches the real value anyway.
 */
export function useOptimisticMutation<TCache, TVariables>({
  queryKey,
  mutationFn,
  update,
}: {
  queryKey: QueryKey
  mutationFn: (variables: TVariables) => Promise<unknown>
  update: (current: TCache, variables: TVariables) => TCache
}) {
  return useMutation({
    mutationFn,
    onMutate: async (variables) => {
      await queryClient.cancelQueries({ queryKey })
      const previous = queryClient.getQueryData<TCache>(queryKey)
      queryClient.setQueryData<TCache>(queryKey, (current) =>
        current === undefined ? current : update(current, variables)
      )
      return { previous }
    },
    onError: (_error, _variables, context) => {
      queryClient.setQueryData(queryKey, context?.previous)
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  })
}
