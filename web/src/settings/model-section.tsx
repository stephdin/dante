import { queryOptions, useMutation, useQuery } from "@tanstack/react-query"
import { EyeIcon } from "lucide-react"

import { getModel, listModels, saveModel } from "@/lib/api"
import { queryClient } from "@/lib/query-client"
import { SettingsSection } from "@/settings/section"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/ui/select"
import { Skeleton } from "@/ui/skeleton"

const modelsQuery = queryOptions({
  queryKey: ["models"],
  queryFn: listModels,
})

function useModels() {
  return useQuery(modelsQuery)
}

const modelQuery = queryOptions({
  queryKey: ["model"],
  queryFn: getModel,
})

function useModel() {
  return useQuery(modelQuery)
}

// The server answers with the new state, which goes straight into the cache.
const onSuccess = (data: Awaited<ReturnType<typeof getModel>>) =>
  queryClient.setQueryData(modelQuery.queryKey, data)

function useSaveModel() {
  return useMutation({ mutationFn: saveModel, onSuccess })
}

export function ModelSection() {
  const models = useModels()
  const model = useModel()
  const save = useSaveModel()
  const setting = model.data
  const listed = models.data

  // The saved model stays selectable when the list no longer offers it.
  const options =
    setting && listed && !listed.some((option) => option.id === setting.id)
      ? [
          ...listed,
          { id: setting.id, name: "", contextLength: null, vision: false },
        ]
      : (listed ?? [])

  return (
    <SettingsSection
      title="Modell"
      description="Das Modell für alle Chats. Die Liste lädt der Server vom llama.cpp-Server; eine Änderung gilt ab der nächsten Nachricht."
      error={
        model.isError
          ? "Das Modell konnte nicht geladen werden. Lade die Seite neu."
          : undefined
      }
      loading={
        !setting ? (
          <Skeleton className="h-8 w-full max-w-md rounded-2xl" />
        ) : undefined
      }
    >
      <>
        {models.isError ? (
          <p className="text-sm text-destructive">
            Die Modellliste konnte nicht geladen werden. Lade die Seite neu.
          </p>
        ) : !models.isPending && options.length === 0 ? (
          <p className="text-sm text-destructive">
            Der llama.cpp-Server meldet keine Modelle. Prüfe die
            Server-Konfiguration.
          </p>
        ) : null}
        <Select
          value={setting?.id || null}
          onValueChange={(value) => {
            if (typeof value === "string") save.mutate(value)
          }}
          disabled={!options.length || save.isPending}
        >
          <SelectTrigger className="w-full max-w-md" aria-label="Modell">
            <SelectValue>
              {(value) => (
                <span className="truncate">
                  {listed?.find((option) => option.id === value)?.name ||
                    value ||
                    "Kein Modell"}
                </span>
              )}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {options.map((option) => (
              <SelectItem key={option.id} value={option.id}>
                <span className="flex min-w-0 flex-col items-start">
                  <span className="truncate">{option.name || option.id}</span>
                  {option.name && (
                    <span className="truncate font-mono text-xs text-muted-foreground">
                      {option.id}
                    </span>
                  )}
                </span>
                <span className="ml-auto flex items-center gap-1.5 pl-2 text-xs text-muted-foreground">
                  {option.vision && (
                    <EyeIcon
                      className="size-3.5"
                      aria-label="Nimmt Bilder auf"
                    />
                  )}
                  {option.contextLength != null && (
                    <span>{formatContext(option.contextLength)}</span>
                  )}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {save.isError && (
          <p className="text-sm text-destructive">
            Die Änderung konnte nicht gespeichert werden. Versuche es erneut.
          </p>
        )}
      </>
    </SettingsSection>
  )
}

/** 131072 becomes "128k", 1048576 becomes "1M". */
function formatContext(tokens: number) {
  const k = Math.round(tokens / 1024)
  return k >= 1024 ? `${k / 1024}M` : `${k}k`
}
