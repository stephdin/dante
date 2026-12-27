import { queryOptions, useMutation, useQuery } from "@tanstack/react-query"
import type { ChatSummaryResponse, ServerEvent } from "dante-server/contract"

import {
  deleteConversation,
  listConversations,
  renameConversation,
} from "@/lib/api"
import { forgetChat, syncAllChats, syncChatById } from "@/lib/chat"
import { queryClient } from "@/lib/query-client"

const conversationsQuery = queryOptions({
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

// Apply a change to the cached list right away and roll it back if the
// request fails. The server's "conversations-changed" event refetches anyway.
function useListMutation<TVariables>(
  mutationFn: (variables: TVariables) => Promise<void>,
  update: (
    list: ChatSummaryResponse[],
    variables: TVariables
  ) => ChatSummaryResponse[]
) {
  const { queryKey } = conversationsQuery
  return useMutation({
    mutationFn,
    onMutate: async (variables) => {
      await queryClient.cancelQueries({ queryKey })
      const previous = queryClient.getQueryData(queryKey)
      queryClient.setQueryData(queryKey, (list) =>
        list ? update(list, variables) : list
      )
      return { previous }
    },
    onError: (_error, _variables, context) =>
      queryClient.setQueryData(queryKey, context?.previous),
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  })
}

export function useRenameConversation() {
  return useListMutation(
    ({ id, title }: { id: string; title: string }) =>
      renameConversation(id, title),
    (list, { id, title }) =>
      list.map((chat) => (chat.id === id ? { ...chat, title } : chat))
  )
}

export function useDeleteConversation() {
  return useListMutation(
    async (id: string) => {
      await deleteConversation(id)
      forgetChat(id)
    },
    (list, id) => list.filter((chat) => chat.id !== id)
  )
}

function refetchConversations() {
  void queryClient.invalidateQueries({ queryKey: conversationsQuery.queryKey })
}

/**
 * Keeps every open device in sync: the server announces runs and list
 * changes, and we refetch whatever is affected.
 */
export function connectServerEvents() {
  const source = new EventSource("/api/events")

  // Also fires after a reconnect, where we may have missed events.
  source.addEventListener("open", () => {
    refetchConversations()
    syncAllChats()
  })

  source.addEventListener("message", (message: MessageEvent<string>) => {
    const event = JSON.parse(message.data) as ServerEvent
    if (event.type === "chats-changed") {
      refetchConversations()
    } else {
      syncChatById(event.chatId)
    }
  })
}
