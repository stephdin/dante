import { useEffect, useState } from "react"
import type { UIMessage } from "ai"
import { messageText } from "dante-server/contract"
import { CheckIcon, CopyIcon, PencilIcon, RotateCcwIcon } from "lucide-react"

import { Markdown } from "@/chat/markdown"
import { getTraceParts, MessageTrace } from "@/chat/trace"
import { Bubble, BubbleContent } from "@/ui/bubble"
import { Button } from "@/ui/button"
import { Message, MessageContent, MessageFooter } from "@/ui/message"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/ui/tooltip"

export function UserMessage({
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

export function AssistantMessage({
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

function AssistantActions({
  text,
  onRetry,
}: {
  text: string
  onRetry?: () => void
}) {
  return (
    <MessageFooter className="-ms-1 gap-0.5 px-0">
      <CopyAction text={text} />
      {onRetry && (
        <Action label="Erneut versuchen" onClick={onRetry}>
          <RotateCcwIcon />
        </Action>
      )}
    </MessageFooter>
  )
}

function UserActions({ text, onEdit }: { text: string; onEdit: () => void }) {
  return (
    <MessageFooter className="-me-1 gap-0.5 px-0">
      <CopyAction text={text} />
      <Action label="Bearbeiten" onClick={onEdit}>
        <PencilIcon />
      </Action>
    </MessageFooter>
  )
}

function CopyAction({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const timeout = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(timeout)
  }, [copied])

  return (
    <Action
      label={copied ? "Kopiert" : "Kopieren"}
      onClick={() => {
        navigator.clipboard
          .writeText(text)
          .then(() => setCopied(true))
          .catch(() => {})
      }}
    >
      {copied ? <CheckIcon /> : <CopyIcon />}
    </Action>
  )
}

// Ghost icon button with a tooltip.
function Action({
  label,
  children,
  ...props
}: React.ComponentProps<typeof Button> & { label: string }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={label}
            className="text-muted-foreground"
            {...props}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}
