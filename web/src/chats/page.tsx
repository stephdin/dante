import { useState } from "react"
import { Link } from "react-router"
import type { ChatSummaryResponse } from "dante-server/contract"
import { EllipsisVerticalIcon, SearchIcon, SquarePenIcon } from "lucide-react"

import { ChatMenu } from "@/chats/chat-menu"
import { chatTimestamp, groupByDate } from "@/chats/dates"
import { useChats } from "@/chats/queries"
import { Button } from "@/ui/button"
import {
  Card,
  CardAction,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/ui/card"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/ui/empty"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/ui/input-group"
import { Skeleton } from "@/ui/skeleton"
import { Spinner } from "@/ui/spinner"

const dateFormat = new Intl.DateTimeFormat("de-DE", {
  dateStyle: "medium",
  timeStyle: "short",
})

export function ChatsPage() {
  const { data, isPending, isError } = useChats()
  const [query, setQuery] = useState("")
  const chats = data ?? []

  const search = query.trim().toLowerCase()
  const filtered = chats.filter((chat) =>
    chat.title.toLowerCase().includes(search)
  )
  const hasChats = chats.length > 0

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4">
      {/* Sticky page header. The -mx/-mt bleed covers the container's padding
          so scrolled content doesn't peek through at the edges. */}
      <div className="sticky top-0 z-30 -mx-4 -mt-4 bg-background px-4 pt-4">
        <div className="flex h-8 items-center gap-3">
          <h1 className="shrink-0 text-lg font-semibold">
            Chats
            {hasChats && (
              <span className="ml-2 text-sm font-normal text-muted-foreground">
                {chats.length}
              </span>
            )}
          </h1>
          {hasChats && (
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

      <ChatList
        chats={chats}
        filtered={filtered}
        isPending={isPending}
        isError={isError}
      />
    </div>
  )
}

function ChatList({
  chats,
  filtered,
  isPending,
  isError,
}: {
  chats: ChatSummaryResponse[]
  filtered: ChatSummaryResponse[]
  isPending: boolean
  isError: boolean
}) {
  if (isPending) return <LoadingList />
  if (isError) {
    return (
      <p className="py-12 text-center text-sm text-muted-foreground">
        Die Chats konnten nicht geladen werden. Lade die Seite neu.
      </p>
    )
  }
  if (chats.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <SquarePenIcon />
          </EmptyMedia>
          <EmptyTitle>Noch keine Chats</EmptyTitle>
          <EmptyDescription>
            Starte einen Chat, um ihn hier zu sehen.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button render={<Link to="/new" />}>
            <SquarePenIcon /> Neuer Chat
          </Button>
        </EmptyContent>
      </Empty>
    )
  }
  if (filtered.length === 0) {
    return (
      <p className="py-12 text-center text-sm text-muted-foreground">
        Keine Chats gefunden
      </p>
    )
  }
  return (
    <>
      {groupByDate(filtered).map((group) => (
        <section key={group.label} className="flex flex-col gap-3">
          {/* Sticks right below the page header (top-0 + pt-4 + h-8). */}
          <h2 className="sticky top-12 z-20 bg-background py-1 text-sm font-medium text-muted-foreground">
            {group.label}
          </h2>
          {group.chats.map((chat) => (
            <ChatCard key={chat.id} chat={chat} />
          ))}
        </section>
      ))}
    </>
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
  return (
    <Card size="sm" className="relative transition-colors hover:bg-muted/50">
      <CardHeader>
        <CardTitle>
          <Link
            to={`/chats/${chat.id}`}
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
          <ChatMenu
            chat={chat}
            trigger={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Aktionen"
                className="relative z-10"
              />
            }
            icon={EllipsisVerticalIcon}
          />
        </CardAction>
      </CardHeader>
    </Card>
  )
}
