import { queryOptions, useMutation, useQuery } from "@tanstack/react-query"

import { getModel, listModels, resetModel, saveModel } from "@/lib/api"
import { queryClient } from "@/lib/query-client"

const modelsQuery = queryOptions({
  queryKey: ["models"],
  queryFn: listModels,
})

export function useModels() {
  return useQuery(modelsQuery)
}

const modelQuery = queryOptions({
  queryKey: ["model"],
  queryFn: getModel,
})

export function useModel() {
  return useQuery(modelQuery)
}

// The server answers with the new state, which goes straight into the cache.
const onSuccess = (data: Awaited<ReturnType<typeof getModel>>) =>
  queryClient.setQueryData(modelQuery.queryKey, data)

export function useSaveModel() {
  return useMutation({ mutationFn: saveModel, onSuccess })
}

export function useResetModel() {
  return useMutation({ mutationFn: resetModel, onSuccess })
}
