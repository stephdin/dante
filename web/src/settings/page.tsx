import { ModelSection } from "@/settings/model-section"
import { SystemPromptSection } from "@/settings/system-prompt-section"
import { ThemeSection } from "@/settings/theme-section"
import { ToolsSection } from "@/settings/tools-section"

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
