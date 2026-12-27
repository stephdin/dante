import { useTheme } from "@/layout/theme"
import { SettingsSection } from "@/settings/section"
import { Button } from "@/ui/button"

const themes = [
  { value: "light", label: "Hell" },
  { value: "dark", label: "Dunkel" },
  { value: "system", label: "System" },
] as const

export function ThemeSection() {
  const { theme, setTheme } = useTheme()

  return (
    <SettingsSection
      title="Darstellung"
      description="Hell, dunkel oder wie der Systemmodus."
    >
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
    </SettingsSection>
  )
}
