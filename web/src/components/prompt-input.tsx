import { ArrowUpIcon, SquareIcon } from "lucide-react"

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/ui/input-group"

export function PromptInput({
  value,
  onValueChange,
  onSubmit,
  onStop,
  busy = false,
  ref,
}: {
  value: string
  onValueChange: (value: string) => void
  onSubmit: (text: string) => void
  onStop?: () => void
  busy?: boolean
  ref?: React.Ref<HTMLTextAreaElement>
}) {
  function submit() {
    const trimmed = value.trim()
    if (!trimmed || busy) return
    onSubmit(trimmed)
    onValueChange("")
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      <InputGroup className="shadow-sm">
        <InputGroupTextarea
          ref={ref}
          value={value}
          onChange={(event) => onValueChange(event.target.value)}
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault()
              submit()
            }
          }}
          placeholder="Nachricht schreiben…"
          className="max-h-40 scrollbar-thin scrollbar-gutter-stable overflow-y-auto p-3 md:text-base"
        />
        <InputGroupAddon align="block-end" className="px-3">
          {busy ? (
            <InputGroupButton
              size="icon-sm"
              variant="default"
              className="ml-auto rounded-full shadow-sm"
              aria-label="Stoppen"
              onClick={onStop}
            >
              <SquareIcon />
            </InputGroupButton>
          ) : (
            <InputGroupButton
              type="submit"
              size="icon-sm"
              variant="default"
              className="ml-auto rounded-full shadow-sm"
              aria-label="Senden"
              disabled={!value.trim()}
            >
              <ArrowUpIcon />
            </InputGroupButton>
          )}
        </InputGroupAddon>
      </InputGroup>
    </form>
  )
}
