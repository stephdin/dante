import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { QueryClientProvider } from "@tanstack/react-query"
import { createBrowserRouter } from "react-router"
import { RouterProvider } from "react-router/dom"

import "./index.css"
import { refetchConversations } from "@/chats/queries"
import { ThemeProvider } from "@/layout/theme"
import { syncAllChats, syncChatById } from "@/lib/chat"
import { queryClient } from "@/lib/query-client"
import { connectServerEvents } from "@/lib/server-events"
import { routes } from "@/routes"
import { TooltipProvider } from "@/ui/tooltip"

const router = createBrowserRouter(routes)
connectServerEvents({
  onOpen: () => {
    refetchConversations()
    syncAllChats()
  },
  onEvent: (event) => {
    if (event.type === "chats-changed") {
      refetchConversations()
      syncAllChats()
    } else {
      syncChatById(event.chatId)
    }
  },
})

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <TooltipProvider>
          <RouterProvider router={router} />
        </TooltipProvider>
      </ThemeProvider>
    </QueryClientProvider>
  </StrictMode>
)
