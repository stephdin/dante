import { useState } from "react"
import { Link } from "react-router"
import {
  EllipsisVerticalIcon,
  FlameIcon,
  PencilIcon,
  SearchIcon,
  SquarePenIcon,
} from "lucide-react"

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
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import type { ChatSummaryResponse } from "dante-server/contract"
import { chatTimestamp, groupByDate } from "@/lib/chat-dates"
import {
  useConversations,
  useDeleteConversation,
  useRenameConversation,
} from "@/lib/conversations"

const dateFormat = new Intl.DateTimeFormat("de-DE", {
  dateStyle: "medium",
  timeStyle: "short",
})

export function ChatsPage() {
  const { data: conversations, isPending, isError } = useConversations()
  const [query, setQuery] = useState("")

  const search = query.trim().toLowerCase()
  const filtered = (conversations ?? []).filter((chat) =>
    chat.title.toLowerCase().includes(search)
  )

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4">
      {/* Sticky page header. The -mx/-mt bleed covers the container's padding
          so scrolled content doesn't peek through at the edges. */}
      <div className="sticky top-0 z-30 -mx-4 -mt-4 bg-background px-4 pt-4">
        <div className="flex h-8 items-center gap-3">
          <h1 className="shrink-0 text-lg font-semibold">
            Chats
            {conversations && conversations.length > 0 && (
              <span className="ml-2 text-sm font-normal text-muted-foreground">
                {conversations.length}
              </span>
            )}
          </h1>
          {conversations && conversations.length > 0 && (
            <InputGroup className="flex-1">
              <InputGroupAddon>
                <SearchIcon />
              </InputGroupAddon>
              <InputGroupInput
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Chats durchsuchen…"
                aria-label="Chats durchsuchen"
              />
            </InputGroup>
          )}
          <Button render={<Link to="/new" />}>
            <SquarePenIcon /> Neuer Chat
          </Button>
        </div>
      </div>

      {isPending ? (
        <LoadingList />
      ) : isError ? (
        <p className="py-12 text-center text-sm text-muted-foreground">
          Chats konnten nicht geladen werden
        </p>
      ) : conversations.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <SquarePenIcon />
            </EmptyMedia>
            <EmptyTitle>Noch keine Chats</EmptyTitle>
            <EmptyDescription>
              Starte eine Unterhaltung, um sie hier zu sehen.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button render={<Link to="/new" />}>
              <SquarePenIcon /> Neuer Chat
            </Button>
          </EmptyContent>
        </Empty>
      ) : filtered.length === 0 ? (
        <p className="py-12 text-center text-sm text-muted-foreground">
          Keine Chats gefunden
        </p>
      ) : (
        groupByDate(filtered).map((group) => (
          <section key={group.label} className="flex flex-col gap-3">
            {/* Sticks right below the page header (top-0 + pt-4 + h-8). */}
            <h2 className="sticky top-12 z-20 bg-background py-1 text-sm font-medium text-muted-foreground">
              {group.label}
            </h2>
            {group.chats.map((chat) => (
              <ChatCard key={chat.id} chat={chat} />
            ))}
          </section>
        ))
      )}
    </div>
  )
}

function LoadingList() {
  return (
    <div className="flex flex-col gap-3">
      {Array.from({ length: 5 }, (_, index) => (
        <Skeleton key={index} className="h-20" />
      ))}
    </div>
  )
}

function ChatCard({ chat }: { chat: ChatSummaryResponse }) {
  const [dialog, setDialog] = useState<"rename" | "delete" | null>(null)
  const renameChat = useRenameConversation()
  const deleteChat = useDeleteConversation()

  function rename(title: string) {
    setDialog(null)
    const trimmed = title.trim()
    if (trimmed && trimmed !== chat.title) {
      renameChat.mutate({ id: chat.id, title: trimmed })
    }
  }

  return (
    <>
      <Card size="sm" className="relative transition-colors hover:bg-muted/50">
        <CardHeader>
          <CardTitle>
            <Link
              to={`/conversation/${chat.id}`}
              className="after:absolute after:inset-0"
            >
              {chat.title}
            </Link>
          </CardTitle>
          <CardDescription className="line-clamp-1">
            {chat.running ? (
              <span className="inline-flex items-center gap-1.5">
                <Spinner /> Antwortet…
              </span>
            ) : (
              <span title={dateFormat.format(new Date(chat.updatedAt))}>
                {chatTimestamp(chat.updatedAt)}
              </span>
            )}
          </CardDescription>
          <CardAction>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Aktionen"
                    className="relative z-10"
                  />
                }
              >
                <EllipsisVerticalIcon />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-auto">
                <DropdownMenuItem onClick={() => setDialog("rename")}>
                  <PencilIcon /> Umbenennen
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => setDialog("delete")}
                >
                  <FlameIcon /> Löschen
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </CardAction>
        </CardHeader>
      </Card>

      <AlertDialog
        open={dialog === "rename"}
        onOpenChange={(open) => !open && setDialog(null)}
      >
        <AlertDialogContent>
          <form
            className="contents"
            onSubmit={(event) => {
              event.preventDefault()
              const data = new FormData(event.currentTarget)
              rename(String(data.get("title")))
            }}
          >
            <AlertDialogHeader>
              <AlertDialogTitle>Unterhaltung umbenennen</AlertDialogTitle>
            </AlertDialogHeader>
            <Input
              name="title"
              autoFocus
              defaultValue={chat.title}
              aria-label="Titel"
              onFocus={(event) => event.currentTarget.select()}
            />
            <AlertDialogFooter>
              <AlertDialogCancel>Abbrechen</AlertDialogCancel>
              <AlertDialogAction type="submit">Speichern</AlertDialogAction>
            </AlertDialogFooter>
          </form>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={dialog === "delete"}
        onOpenChange={(open) => !open && setDialog(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Chat löschen?</AlertDialogTitle>
            <AlertDialogDescription>
              „{chat.title}“ wird endgültig gelöscht.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Abbrechen</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setDialog(null)
                deleteChat.mutate(chat.id)
              }}
            >
              Löschen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
