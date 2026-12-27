import { useEffect, useRef, useState } from "react"
import { Link, useLocation, useNavigate } from "react-router"
import {
  MAX_TITLE_LENGTH,
  type ChatSummaryResponse,
} from "dante-server/contract"
import {
  EllipsisIcon,
  ListIcon,
  SettingsIcon,
  SquarePenIcon,
  type LucideIcon,
} from "lucide-react"

import { ChatMenu } from "@/chats/chat-menu"
import { daysAgoOf, groupByDate } from "@/chats/dates"
import { useConversations, useRenameConversation } from "@/chats/queries"
import { SidebarResizeHandle } from "@/layout/sidebar-resize-handle"
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInput,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSkeleton,
  SidebarTrigger,
  useSidebar,
} from "@/ui/sidebar"
import { Spinner } from "@/ui/spinner"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/ui/tooltip"

export function AppSidebar({
  onWidthChange,
}: {
  onWidthChange: (width: number) => void
}) {
  const scrollRef = useScrollEdges<HTMLDivElement>()

  // Collapsed, the sidebar shrinks to a column of icons that blends into the
  // page: no border, no sidebar background and no title or chat list.
  return (
    <Sidebar
      collapsible="icon"
      className="group-data-[collapsible=icon]:border-transparent group-data-[collapsible=icon]:*:data-[slot=sidebar-inner]:bg-background"
    >
      <SidebarHeader>
        <div className="flex items-center justify-between pb-2">
          <span className="px-2 text-lg font-semibold group-data-[collapsible=icon]:hidden">
            Dante
          </span>
          <SidebarToggle />
        </div>
        <SidebarMenu>
          <NavItem to="/new" icon={SquarePenIcon} label="Neuer Chat" />
          <NavItem to="/chats" icon={ListIcon} label="Chat-Übersicht" />
          <NavItem to="/settings" icon={SettingsIcon} label="Einstellungen" />
        </SidebarMenu>
      </SidebarHeader>

      {/* Only the chat list scrolls. Fade just the edges that still can. */}
      <SidebarContent
        ref={scrollRef}
        className="scroll-fade-y group-data-[collapsible=icon]:hidden data-[at-bottom=true]:[--scroll-fade-b:0px] data-[at-top=true]:[--scroll-fade-t:0px]"
      >
        <ChatList />
      </SidebarContent>

      <SidebarResizeHandle onWidthChange={onWidthChange} />
    </Sidebar>
  )
}

// Sized like the nav buttons, so it lines up with their icons when collapsed.
// Its tooltip, like theirs, only shows then, when the label is gone.
function SidebarToggle() {
  const { state, isMobile } = useSidebar()
  const collapsed = state === "collapsed" && !isMobile

  return (
    <Tooltip>
      <TooltipTrigger render={<SidebarTrigger className="size-8" />} />
      <TooltipContent side="right" hidden={!collapsed}>
        Seitenleiste einblenden
      </TooltipContent>
    </Tooltip>
  )
}

function NavItem({
  to,
  icon: Icon,
  label,
}: {
  to: string
  icon: LucideIcon
  label: string
}) {
  return (
    <SidebarMenuItem>
      <SidebarLink to={to} tooltip={label}>
        <Icon />
        <span>{label}</span>
      </SidebarLink>
    </SidebarMenuItem>
  )
}

// Highlights the current page and closes the sidebar on mobile when clicked.
function SidebarLink({
  to,
  tooltip,
  children,
}: {
  to: string
  tooltip?: string
  children: React.ReactNode
}) {
  const { pathname } = useLocation()
  const { setOpenMobile } = useSidebar()

  return (
    <SidebarMenuButton
      isActive={pathname === to}
      tooltip={tooltip}
      render={<Link to={to} onClick={() => setOpenMobile(false)} />}
    >
      {children}
    </SidebarMenuButton>
  )
}

function ChatList() {
  const { data: conversations, isPending, isError } = useConversations()

  // Only the last two weeks; older chats stay on the overview page.
  const recent = (conversations ?? []).filter(
    (chat) => daysAgoOf(chat.updatedAt) <= 14
  )

  if (isPending || isError || conversations.length === 0) {
    return (
      <SidebarGroup>
        <SidebarGroupLabel>Chats</SidebarGroupLabel>
        {isPending ? (
          <SidebarMenu>
            {Array.from({ length: 5 }, (_, index) => (
              <SidebarMenuItem key={index}>
                <SidebarMenuSkeleton />
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        ) : (
          <p className="px-2 py-1 text-sm text-muted-foreground">
            {isError
              ? "Die Chats konnten nicht geladen werden. Lade die Seite neu."
              : "Noch keine Chats"}
          </p>
        )}
      </SidebarGroup>
    )
  }

  if (recent.length === 0) {
    return (
      <SidebarGroup>
        <SidebarGroupLabel>Chats</SidebarGroupLabel>
        <p className="px-2 py-1 text-sm text-muted-foreground">
          Keine Chats der letzten zwei Wochen
        </p>
      </SidebarGroup>
    )
  }

  return groupByDate(recent).map((group) => (
    <SidebarGroup key={group.label}>
      <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {group.chats.map((chat) => (
            <ChatItem key={chat.id} chat={chat} />
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  ))
}

function ChatItem({ chat }: { chat: ChatSummaryResponse }) {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  const renameChat = useRenameConversation()
  const to = `/conversation/${chat.id}`

  function rename(title: string) {
    setEditing(false)
    const trimmed = title.trim()
    if (trimmed && trimmed !== chat.title) {
      renameChat.mutate({ id: chat.id, title: trimmed })
    }
  }

  return (
    <SidebarMenuItem>
      {editing ? (
        <SidebarInput
          autoFocus
          defaultValue={chat.title}
          maxLength={MAX_TITLE_LENGTH}
          aria-label="Chat umbenennen"
          onFocus={(event) => event.currentTarget.select()}
          onBlur={(event) => rename(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur()
            if (event.key === "Escape") {
              event.currentTarget.value = chat.title
              event.currentTarget.blur()
            }
          }}
        />
      ) : (
        <>
          <SidebarLink to={to}>
            {chat.running && <Spinner aria-label="Antwortet" />}
            <span>{chat.title}</span>
          </SidebarLink>
          <ChatMenu
            chat={chat}
            align="start"
            icon={EllipsisIcon}
            trigger={<SidebarMenuAction showOnHover aria-label="Aktionen" />}
            onRename={() => setEditing(true)}
            onDeleted={() => {
              if (pathname === to) navigate("/new")
            }}
          />
        </>
      )}
    </SidebarMenuItem>
  )
}

/**
 * Marks a scroll container with `data-at-top` / `data-at-bottom`, so edge
 * effects like `scroll-fade-y` can be turned off where there's nothing more
 * to scroll. Browsers with scroll-driven animations handle this natively;
 * the others would otherwise show both fades all the time.
 */
function useScrollEdges<T extends HTMLElement>() {
  const ref = useRef<T>(null)

  useEffect(() => {
    const element = ref.current
    if (!element) return

    const update = () => {
      const { scrollTop, clientHeight, scrollHeight } = element
      element.dataset.atTop = String(scrollTop <= 0)
      element.dataset.atBottom = String(
        scrollTop + clientHeight >= scrollHeight - 1
      )
    }

    update()
    element.addEventListener("scroll", update, { passive: true })
    // The scroll height changes when the container resizes or its content does.
    const resize = new ResizeObserver(update)
    resize.observe(element)
    const mutation = new MutationObserver(update)
    mutation.observe(element, { childList: true, subtree: true })

    return () => {
      element.removeEventListener("scroll", update)
      resize.disconnect()
      mutation.disconnect()
    }
  }, [])

  return ref
}
