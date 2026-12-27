import { useState, type ReactElement } from "react"
import type { UIMessage } from "ai"
import { MAX_TITLE_LENGTH, messageText } from "dante-server/contract"
import {
  DownloadIcon,
  EllipsisVerticalIcon,
  FlameIcon,
  PencilIcon,
  type LucideIcon,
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
} from "@/ui/alert-dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/ui/dropdown-menu"
import { Input } from "@/ui/input"
import { useDeleteConversation, useRenameConversation } from "@/chats/queries"

export function ChatMenu({
  chat,
  trigger,
  icon: Icon = EllipsisVerticalIcon,
  align = "end",
  onRename,
  exportMessages,
  onDeleted,
}: {
  chat: { id: string; title: string }
  trigger: ReactElement
  icon?: LucideIcon
  align?: "start" | "end"
  /** Sidebar uses inline editing; every other menu opens the rename dialog. */
  onRename?: () => void
  exportMessages?: UIMessage[]
  onDeleted?: () => void
}) {
  const renameChat = useRenameConversation()
  const deleteChat = useDeleteConversation()
  const [dialog, setDialog] = useState<"rename" | "delete" | null>(null)

  function rename(title: string) {
    setDialog(null)
    const trimmed = title.trim()
    if (trimmed && trimmed !== chat.title) {
      renameChat.mutate({ id: chat.id, title: trimmed })
    }
  }

  function remove() {
    setDialog(null)
    deleteChat.mutate(chat.id)
    onDeleted?.()
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={trigger}>
          <Icon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align={align} className="w-auto">
          <DropdownMenuItem
            onClick={() => (onRename ? onRename() : setDialog("rename"))}
          >
            <PencilIcon /> Umbenennen
          </DropdownMenuItem>
          {exportMessages && (
            <DropdownMenuItem
              onClick={() => downloadMarkdown(chat.title, exportMessages)}
            >
              <DownloadIcon /> Exportieren
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            onClick={() => setDialog("delete")}
          >
            <FlameIcon /> Löschen
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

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
              <AlertDialogTitle>Chat umbenennen</AlertDialogTitle>
            </AlertDialogHeader>
            <Input
              name="title"
              autoFocus
              defaultValue={chat.title}
              maxLength={MAX_TITLE_LENGTH}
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
            <AlertDialogAction variant="destructive" onClick={remove}>
              Löschen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

function downloadMarkdown(title: string, messages: UIMessage[]) {
  const body = messages
    .map((message) => {
      const author = message.role === "user" ? "Du" : "Assistent"
      return `**${author}:**\n\n${messageText(message)}`
    })
    .join("\n\n---\n\n")
  const markdown = `# ${title || "Unterhaltung"}\n\n${body}\n`

  const url = URL.createObjectURL(
    new Blob([markdown], { type: "text/markdown" })
  )
  const link = document.createElement("a")
  link.href = url
  link.download = `${fileName(title)}.md`
  link.click()
  URL.revokeObjectURL(url)
}

// Strip characters that aren't allowed in file names on Windows.
function fileName(title: string) {
  return title.replace(/[<>:"/\\|?*]/g, "").trim() || "unterhaltung"
}
