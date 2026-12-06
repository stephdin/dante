import { useState } from "react"
import { EyeIcon } from "lucide-react"

import { useTheme } from "@/components/theme-provider"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import type { SystemPrompt } from "@/lib/api"
import { useModels, useModel, useResetModel, useSaveModel } from "@/lib/model"
import {
  useResetSystemPrompt,
  useSaveSystemPrompt,
  useSystemPrompt,
} from "@/lib/system-prompt"
import { useSetToolEnabled, useTools } from "@/lib/tools"

const themes = [
  { value: "light", label: "Hell" },
  { value: "dark", label: "Dunkel" },
  { value: "system", label: "System" },
] as const

export function SettingsPage() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 p-4">
      <ThemeSection />
      <ModelSection />
      <SystemPromptSection />
      <ToolsSection />
    </div>
  )
}

function ThemeSection() {
  const { theme, setTheme } = useTheme()

  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-medium">Darstellung</h2>
      <div className="flex gap-2">
        {themes.map((option) => (
          <Button
            key={option.value}
            variant={theme === option.value ? "default" : "outline"}
            onClick={() => setTheme(option.value)}
          >
            {option.label}
          </Button>
        ))}
      </div>
    </section>
  )
}

function ModelSection() {
  const models = useModels()
  const model = useModel()
  const save = useSaveModel()
  const reset = useResetModel()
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
    <section className="flex flex-col gap-2">
      <div>
        <h2 className="font-medium">Modell</h2>
        <p className="text-sm text-muted-foreground">
          Das Modell für alle Chats. Die Liste lädt der Server vom
          Model-Endpoint; eine Änderung gilt ab der nächsten Nachricht.
        </p>
      </div>
      {model.isError ? (
        <p className="text-sm text-destructive">
          Die Model-Einstellung konnte nicht geladen werden.
        </p>
      ) : !setting ? (
        <Skeleton className="h-8 w-full max-w-md rounded-2xl" />
      ) : (
        <>
          {models.isError ? (
            <p className="text-sm text-destructive">
              Die Modellliste konnte nicht geladen werden.
            </p>
          ) : !models.isPending && options.length === 0 ? (
            <p className="text-sm text-destructive">
              Der Model-Endpoint meldet keine Modelle.
            </p>
          ) : null}
          <Select
            value={setting.id || null}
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
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              disabled={setting.isDefault || save.isPending || reset.isPending}
              onClick={() => reset.mutate()}
            >
              Standard wiederherstellen
            </Button>
            <span className="text-sm text-muted-foreground">
              {save.isError || reset.isError
                ? "Änderung fehlgeschlagen."
                : setting.isDefault
                  ? "Standard aus .env"
                  : "Eigene Auswahl"}
            </span>
          </div>
        </>
      )}
    </section>
  )
}

/** 131072 becomes "128k", 1048576 becomes "1M". */
function formatContext(tokens: number) {
  const k = Math.round(tokens / 1024)
  return k >= 1024 ? `${k / 1024}M` : `${k}k`
}

function ToolsSection() {
  const { data: tools, isError } = useTools()
  const setEnabled = useSetToolEnabled()

  return (
    <section className="flex flex-col gap-2">
      <div>
        <h2 className="font-medium">Tools</h2>
        <p className="text-sm text-muted-foreground">
          Eingeschaltete Tools werden dem Modell in jedem Chat angeboten.
        </p>
      </div>
      {isError ? (
        <p className="text-sm text-destructive">
          Die Tools konnten nicht geladen werden.
        </p>
      ) : !tools ? (
        <Skeleton className="h-14 rounded-lg" />
      ) : (
        <ul className="divide-y rounded-lg border">
          {tools.map((tool) => (
            <li key={tool.id}>
              <label className="flex cursor-pointer items-start gap-3 px-3 py-2.5 hover:bg-muted/50">
                <Checkbox
                  className="mt-0.5"
                  checked={tool.enabled}
                  onCheckedChange={(enabled) =>
                    setEnabled.mutate({ id: tool.id, enabled })
                  }
                />
                <span className="flex flex-col gap-0.5">
                  <span className="text-sm font-medium">{tool.label}</span>
                  <span className="text-sm text-muted-foreground">
                    {tool.description}
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function SystemPromptSection() {
  const { data, isError } = useSystemPrompt()

  return (
    <section className="flex flex-col gap-2">
      <div>
        <h2 className="font-medium">System-Prompt</h2>
        <p className="text-sm text-muted-foreground">
          Anweisungen, die das Modell vor jedem Chat bekommt. Leer lassen für
          keinen System-Prompt.
        </p>
      </div>
      {isError ? (
        <p className="text-sm text-destructive">
          Der System-Prompt konnte nicht geladen werden.
        </p>
      ) : !data ? (
        <Skeleton className="h-40 rounded-2xl" />
      ) : (
        // A new key after saving or resetting starts the draft from the
        // server's state again.
        <SystemPromptEditor
          key={`${data.isDefault}:${data.prompt}`}
          saved={data}
        />
      )}
    </section>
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
        // The server's limit, see server/src/agent/system-prompt.ts.
        maxLength={20_000}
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
          {save.isError || reset.isError
            ? "Speichern fehlgeschlagen."
            : changed
              ? "Ungespeicherte Änderungen"
              : saved.isDefault
                ? "Standard-Prompt"
                : "Eigener Prompt"}
        </span>
      </div>
    </div>
  )
}
