import type { ServerEvent } from "dante-server/contract"

/** Keeps every open tab in sync with server events. */
export function connectServerEvents({
  onOpen,
  onEvent,
}: {
  onOpen: () => void
  onEvent: (event: ServerEvent) => void
}) {
  const source = new EventSource("/api/events")

  // Also fires after a reconnect, where we may have missed events.
  source.addEventListener("open", onOpen)
  source.addEventListener("message", (message: MessageEvent<string>) => {
    onEvent(JSON.parse(message.data) as ServerEvent)
  })

  return () => source.close()
}
