import { queryOptions, useQuery } from "@tanstack/react-query"
import type { ChatSummaryResponse } from "dante-server/contract"

import { deleteChat, listChats, renameChat } from "@/lib/api"
import { forgetChat } from "@/lib/chat"
import { queryClient, useOptimisticMutation } from "@/lib/query-client"

export const chatsQuery = queryOptions({
  queryKey: ["chats"],
  queryFn: listChats,
})

export function useChats() {
  return useQuery(chatsQuery)
}

export function useChatTitle(id: string | undefined) {
  const { data } = useChats()
  return data?.find((chat) => chat.id === id)?.title
}

export function refetchChats() {
  void queryClient.invalidateQueries({
    queryKey: chatsQuery.queryKey,
  })
}

export function useRenameChat() {
  const { queryKey } = chatsQuery
  return useOptimisticMutation<
    ChatSummaryResponse[],
    { id: string; title: string }
  >({
    queryKey,
    mutationFn: ({ id, title }) => renameChat(id, title),
    update: (list, { id, title }) =>
      list.map((chat) => (chat.id === id ? { ...chat, title } : chat)),
  })
}

export function useDeleteChat() {
  const { queryKey } = chatsQuery
  return useOptimisticMutation<ChatSummaryResponse[], string>({
    queryKey,
    mutationFn: async (id) => {
      await deleteChat(id)
      forgetChat(id)
    },
    update: (list, id) => list.filter((chat) => chat.id !== id),
  })
}
