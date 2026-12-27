import { queryOptions, useQuery } from "@tanstack/react-query"
import type { ChatSummaryResponse } from "dante-server/contract"

import {
  deleteConversation,
  listConversations,
  renameConversation,
} from "@/lib/api"
import { forgetChat } from "@/lib/chat"
import { queryClient, useOptimisticMutation } from "@/lib/query-client"

export const conversationsQuery = queryOptions({
  queryKey: ["conversations"],
  queryFn: listConversations,
})

export function useConversations() {
  return useQuery(conversationsQuery)
}

export function useConversationTitle(id: string | undefined) {
  const { data } = useConversations()
  return data?.find((conversation) => conversation.id === id)?.title
}

export function refetchConversations() {
  void queryClient.invalidateQueries({
    queryKey: conversationsQuery.queryKey,
  })
}

export function useRenameConversation() {
  const { queryKey } = conversationsQuery
  return useOptimisticMutation<
    ChatSummaryResponse[],
    { id: string; title: string }
  >({
    queryKey,
    mutationFn: ({ id, title }) => renameConversation(id, title),
    update: (list, { id, title }) =>
      list.map((chat) => (chat.id === id ? { ...chat, title } : chat)),
  })
}

export function useDeleteConversation() {
  const { queryKey } = conversationsQuery
  return useOptimisticMutation<ChatSummaryResponse[], string>({
    queryKey,
    mutationFn: async (id) => {
      await deleteConversation(id)
      forgetChat(id)
    },
    update: (list, id) => list.filter((chat) => chat.id !== id),
  })
}
