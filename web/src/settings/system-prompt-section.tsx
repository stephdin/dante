import { useState } from "react"
import { queryOptions, useMutation, useQuery } from "@tanstack/react-query"
import {
  MAX_SYSTEM_PROMPT_LENGTH,
  type SystemPrompt,
} from "dante-server/contract"

import { getSystemPrompt, resetSystemPrompt, saveSystemPrompt } from "@/lib/api"
import { queryClient } from "@/lib/query-client"
import { SettingsSection } from "@/settings/section"
import { Button } from "@/ui/button"
import { Skeleton } from "@/ui/skeleton"
import { Textarea } from "@/ui/textarea"

const systemPromptQuery = queryOptions({
  queryKey: ["system-prompt"],
  queryFn: getSystemPrompt,
})

function useSystemPrompt() {
  return useQuery(systemPromptQuery)
}

// The server answers with the new state, which goes straight into the cache.
const onSuccess = (data: Awaited<ReturnType<typeof getSystemPrompt>>) =>
  queryClient.setQueryData(systemPromptQuery.queryKey, data)

function useSaveSystemPrompt() {
  return useMutation({ mutationFn: saveSystemPrompt, onSuccess })
}

function useResetSystemPrompt() {
  return useMutation({ mutationFn: resetSystemPrompt, onSuccess })
}

export function SystemPromptSection() {
  const { data, isError } = useSystemPrompt()

  return (
    <SettingsSection
      title="System-Prompt"
      description="Anweisungen, die das Modell vor jedem Chat bekommt. Leer lassen für keinen System-Prompt."
      error={
        isError
          ? "Der System-Prompt konnte nicht geladen werden. Lade die Seite neu."
          : undefined
      }
      loading={!data ? <Skeleton className="h-40 rounded-2xl" /> : undefined}
    >
      {/* A new key after saving or resetting starts the draft from the
          server's state again. */}
      {data && (
        <SystemPromptEditor
          key={`${data.isDefault}:${data.prompt}`}
          saved={data}
        />
      )}
    </SettingsSection>
  )
}

function SystemPromptEditor({ saved }: { saved: SystemPrompt }) {
  const [draft, setDraft] = useState(saved.prompt)
  const save = useSaveSystemPrompt()
  const reset = useResetSystemPrompt()
  const pending = save.isPending || reset.isPending
  const changed = draft !== saved.prompt

  return (
    <div className="flex flex-col gap-2">
      <Textarea
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        className="max-h-96 min-h-40 font-mono text-xs md:text-xs"
        spellCheck={false}
        maxLength={MAX_SYSTEM_PROMPT_LENGTH}
        aria-label="System-Prompt"
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          disabled={!changed || pending}
          onClick={() => save.mutate(draft)}
        >
          Speichern
        </Button>
        <Button
          variant="outline"
          disabled={saved.isDefault || pending}
          onClick={() => reset.mutate()}
        >
          Standard wiederherstellen
        </Button>
        <span className="text-sm text-muted-foreground">
          {statusText({
            error: save.isError || reset.isError,
            changed,
            isDefault: saved.isDefault,
          })}
        </span>
      </div>
    </div>
  )
}

function statusText({
  error,
  changed,
  isDefault,
}: {
  error: boolean
  changed: boolean
  isDefault: boolean
}) {
  if (error) return "Das Speichern ist fehlgeschlagen. Versuche es erneut."
  if (changed) return "Ungespeicherte Änderungen"
  return isDefault ? "Standard-Prompt" : "Eigener Prompt"
}
