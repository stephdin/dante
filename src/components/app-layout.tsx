import { Outlet, useMatches } from "react-router"
import type { Chat } from "@ai-sdk/react"
import type { UIMessage } from "ai"

import { AppSidebar } from "@/components/app-sidebar"
import { ConversationMenu } from "@/components/conversation-menu"
import { useSidebarWidth } from "@/components/sidebar-resize-handle"
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar"
import { useConversationTitle } from "@/lib/conversations"

export type RouteHandle = {
  title?: string
  menu?: "conversation"
}

export function AppLayout() {
  const match = useMatches().at(-1)
  const handle = match?.handle as RouteHandle | undefined
  const conversationTitle = useConversationTitle(match?.params.id)
  const [sidebarWidth, setSidebarWidth] = useSidebarWidth()

  return (
    <SidebarProvider
      style={{ "--sidebar-width": `${sidebarWidth}px` } as React.CSSProperties}
    >
      <AppSidebar onWidthChange={setSidebarWidth} />
      <SidebarInset className="h-svh overflow-hidden">
        <header className="flex h-12 shrink-0 items-center gap-2 px-3">
          {/* Opens the mobile sheet. On desktop the sidebar has its own
              trigger; invisible rather than hidden keeps the title centered. */}
          <SidebarTrigger className="md:invisible" />
          <h1 className="flex-1 truncate text-center font-medium">
            {handle?.title ?? conversationTitle}
          </h1>
          {handle?.menu === "conversation" ? (
            // The conversation route's loader returns its live Chat.
            <ConversationMenu chat={match!.loaderData as Chat<UIMessage>} />
          ) : (
            // Keep the slot so the title stays centered.
            <div className="size-7" />
          )}
        </header>
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          <Outlet />
        </div>
      </SidebarInset>
    </SidebarProvider>
  )
}
