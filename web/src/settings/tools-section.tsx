import { queryOptions, useQuery } from "@tanstack/react-query"
import type { ToolState } from "dante-server/contract"

import { listTools, setToolEnabled } from "@/lib/api"
import { useOptimisticMutation } from "@/lib/query-client"
import { SettingsSection } from "@/settings/section"
import { Checkbox } from "@/ui/checkbox"
import { Skeleton } from "@/ui/skeleton"

const toolsQuery = queryOptions({ queryKey: ["tools"], queryFn: listTools })

function useTools() {
  return useQuery(toolsQuery)
}

// Flips the checkbox right away and rolls back if the request fails.
function useSetToolEnabled() {
  return useOptimisticMutation<ToolState[], { id: string; enabled: boolean }>({
    queryKey: toolsQuery.queryKey,
    mutationFn: ({ id, enabled }) => setToolEnabled(id, enabled),
    update: (tools, { id, enabled }) =>
      tools.map((tool) => (tool.id === id ? { ...tool, enabled } : tool)),
  })
}

export function ToolsSection() {
  const { data: tools, isError } = useTools()
  const setEnabled = useSetToolEnabled()

  return (
    <SettingsSection
      title="Tools"
      description="Eingeschaltete Tools werden dem Modell in jedem Chat angeboten."
      error={
        isError
          ? "Die Tools konnten nicht geladen werden. Lade die Seite neu."
          : undefined
      }
      loading={!tools ? <Skeleton className="h-14 rounded-lg" /> : undefined}
    >
      <ul className="divide-y rounded-lg border">
        {(tools ?? []).map((tool) => (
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
    </SettingsSection>
  )
}
