import { useState } from "react"
import { Link, useLocation, useNavigate } from "react-router"
import {
  EllipsisIcon,
  ListIcon,
  PencilIcon,
  SettingsIcon,
  SquarePenIcon,
  Trash2Icon,
  type LucideIcon,
} from "lucide-react"

import { SidebarResizeHandle } from "@/components/sidebar-resize-handle"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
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
} from "@/components/ui/sidebar"
import { Spinner } from "@/components/ui/spinner"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { useScrollEdges } from "@/hooks/use-scroll-edges"
import type { ConversationSummary } from "@/lib/api"
import {
  useConversations,
  useDeleteConversation,
  useRenameConversation,
} from "@/lib/conversations"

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
              ? "Chats konnten nicht geladen werden"
              : "Noch keine Chats"}
          </p>
        )}
      </SidebarGroup>
    )
  }

  return groupByDate(conversations).map((group) => (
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

function ChatItem({ chat }: { chat: ConversationSummary }) {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [editing, setEditing] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const renameChat = useRenameConversation()
  const deleteChat = useDeleteConversation()
  const to = `/conversation/${chat.id}`

  function rename(title: string) {
    setEditing(false)
    const trimmed = title.trim()
    if (trimmed && trimmed !== chat.title) {
      renameChat.mutate({ id: chat.id, title: trimmed })
    }
  }

  function remove() {
    deleteChat.mutate(chat.id)
    if (pathname === to) navigate("/new")
  }

  return (
    <SidebarMenuItem>
      {editing ? (
        <SidebarInput
          autoFocus
          defaultValue={chat.title}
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
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<SidebarMenuAction showOnHover aria-label="Aktionen" />}
            >
              <EllipsisIcon />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-auto">
              <DropdownMenuItem onClick={() => setEditing(true)}>
                <PencilIcon /> Umbenennen
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2Icon /> Löschen
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      )}

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Chat löschen?</AlertDialogTitle>
            <AlertDialogDescription>
              „{chat.title}“ wird endgültig gelöscht.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Abbrechen</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={remove}>
              Löschen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SidebarMenuItem>
  )
}

const DAY = 24 * 60 * 60 * 1000

// The list arrives newest first, so consecutive runs make up the groups.
function groupByDate(conversations: ConversationSummary[]) {
  const startOfToday = new Date().setHours(0, 0, 0, 0)
  const groups: { label: string; chats: ConversationSummary[] }[] = []
  for (const chat of conversations) {
    const daysAgo = Math.ceil(
      (startOfToday - new Date(chat.updatedAt).getTime()) / DAY
    )
    const label = dateLabel(daysAgo)
    const last = groups.at(-1)
    if (last?.label === label) last.chats.push(chat)
    else groups.push({ label, chats: [chat] })
  }
  return groups
}

function dateLabel(daysAgo: number) {
  if (daysAgo <= 0) return "Heute"
  if (daysAgo === 1) return "Gestern"
  if (daysAgo <= 7) return "Letzte 7 Tage"
  if (daysAgo <= 30) return "Letzte 30 Tage"
  return "Älter"
}
