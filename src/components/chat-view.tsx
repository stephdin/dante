import { useRef, useState } from "react"
import { useChat, type Chat } from "@ai-sdk/react"
import type { UIMessage } from "ai"
import { messageText } from "dante-server/contract"

import { Markdown } from "@/components/markdown"
import { AssistantActions, UserActions } from "@/components/message-actions"
import { PromptInput } from "@/components/prompt-input"
import { getTraceParts, MessageTrace } from "@/components/message-trace"
import { Button } from "@/components/ui/button"
import { Bubble, BubbleContent } from "@/components/ui/bubble"
import { Message, MessageContent } from "@/components/ui/message"
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller"
import { stopRun } from "@/lib/api"

export function ChatView({ chat }: { chat: Chat<UIMessage> }) {
  const { messages, sendMessage, regenerate, stop, status, error } = useChat({
    chat,
  })
  const busy = status === "submitted" || status === "streaming"
  const lastId = messages.at(-1)?.id

  const [draft, setDraft] = useState("")
  const inputRef = useRef<HTMLTextAreaElement>(null)

  function edit(text: string) {
    setDraft(text)
    inputRef.current?.focus()
  }

  // `stop` only closes our stream; the run itself lives on the server.
  function stopRunning() {
    void stopRun(chat.id)
    void stop()
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <MessageScrollerProvider autoScroll>
        <MessageScroller className="flex-1">
          <MessageScrollerViewport>
            <MessageScrollerContent className="mx-auto w-full max-w-3xl p-4">
              {messages.map((message) => {
                const isLast = message.id === lastId
                return (
                  <MessageScrollerItem
                    key={message.id}
                    messageId={message.id}
                    // Room for the action buttons' negative margins, which
                    // content-visibility would otherwise clip.
                    className="-mx-2 px-2"
                    scrollAnchor={message.role === "user"}
                  >
                    {message.role === "user" ? (
                      <UserMessage message={message} onEdit={edit} />
                    ) : (
                      <AssistantMessage
                        message={message}
                        streaming={busy && isLast}
                        onRetry={
                          !busy && isLast
                            ? () => regenerate({ messageId: message.id })
                            : undefined
                        }
                      />
                    )}
                  </MessageScrollerItem>
                )
              })}
              {status === "submitted" && (
                <p className="shimmer text-sm text-muted-foreground motion-reduce:shimmer-none">
                  Denkt nach…
                </p>
              )}
              {error && (
                <div className="my-2 flex items-center gap-3 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                  <span className="flex-1">{errorMessage(error)}</span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => regenerate()}
                  >
                    Erneut versuchen
                  </Button>
                </div>
              )}
            </MessageScrollerContent>
          </MessageScrollerViewport>
          <MessageScrollerButton />
        </MessageScroller>
      </MessageScrollerProvider>

      <div className="mx-auto w-full max-w-3xl p-4 pt-0">
        <PromptInput
          ref={inputRef}
          value={draft}
          onValueChange={setDraft}
          busy={busy}
          onStop={stopRunning}
          onSubmit={(text) => sendMessage({ text })}
        />
      </div>
    </div>
  )
}

function errorMessage(error: Error) {
  const message = error.message
  if (/no model selected/i.test(message)) {
    return "Es ist kein Modell ausgewählt. Wähle eines in den Einstellungen."
  }
  if (/DANTE_MODEL_URL must be set/i.test(message)) {
    return "Der Modell-Server ist nicht konfiguriert. Prüfe die Server-Konfiguration."
  }
  if (/already active/i.test(message)) {
    return "Für diesen Chat läuft bereits eine Antwort. Warte, bis sie fertig ist."
  }
  if (/abort/i.test(message)) {
    return "Die Antwort wurde gestoppt. Sende die Nachricht erneut, um weiterzumachen."
  }
  return "Die Antwort konnte nicht erstellt werden. Versuche es erneut."
}

function UserMessage({
  message,
  onEdit,
}: {
  message: UIMessage
  onEdit: (text: string) => void
}) {
  const text = messageText(message)

  return (
    <Message align="end">
      <MessageContent>
        <Bubble align="end" variant="muted">
          <BubbleContent className="text-base">{text}</BubbleContent>
        </Bubble>
        <UserActions text={text} onEdit={() => onEdit(text)} />
      </MessageContent>
    </Message>
  )
}

function AssistantMessage({
  message,
  streaming,
  onRetry,
}: {
  message: UIMessage
  streaming: boolean
  onRetry?: () => void
}) {
  const text = messageText(message)
  return (
    <Message>
      <MessageContent>
        <MessageTrace parts={getTraceParts(message)} streaming={streaming} />
        <Markdown streaming={streaming}>{text}</Markdown>
        {!streaming && <AssistantActions text={text} onRetry={onRetry} />}
      </MessageContent>
    </Message>
  )
}
