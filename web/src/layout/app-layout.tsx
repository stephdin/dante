import { Outlet, useMatches, useNavigate } from "react-router"
import type { Chat } from "@ai-sdk/react"
import type { UIMessage } from "ai"
import { EllipsisVerticalIcon } from "lucide-react"

import { ChatMenu } from "@/chats/chat-menu"
import { useChatTitle } from "@/chats/queries"
import { AppSidebar } from "@/layout/sidebar"
import { useSidebarWidth } from "@/layout/sidebar-resize-handle"
import { Button } from "@/ui/button"
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/ui/sidebar"

export type RouteHandle = {
  title?: string
  menu?: "chat"
}

export function AppLayout() {
  const match = useMatches().at(-1)
  const handle = match?.handle as RouteHandle | undefined
  const chatTitle = useChatTitle(match?.params.id)
  const title = handle?.title ?? chatTitle
  const [sidebarWidth, setSidebarWidth] = useSidebarWidth()
  const navigate = useNavigate()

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
          {title ? (
            <h1 className="flex-1 truncate text-center font-medium">{title}</h1>
          ) : (
            <div className="flex-1" />
          )}
          {handle?.menu === "chat" ? (
            // The chat route's loader returns its live Chat.
            <ChatMenu
              chat={{
                id: match!.params.id ?? "",
                title: chatTitle ?? "",
              }}
              trigger={
                <Button variant="ghost" size="icon-sm" aria-label="Aktionen" />
              }
              icon={EllipsisVerticalIcon}
              // Client loaders are not serialized, so this is the live Chat.
              exportMessages={(match!.loaderData as Chat<UIMessage>).messages}
              onDeleted={() => navigate("/new")}
            />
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
