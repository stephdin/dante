import type { ReactNode } from "react"

export function SettingsSection({
  title,
  description,
  error,
  loading,
  children,
}: {
  title: string
  description: string
  error?: string
  loading?: ReactNode
  children: ReactNode
}) {
  let content = children
  if (error) content = <p className="text-sm text-destructive">{error}</p>
  else if (loading !== undefined) content = loading

  return (
    <section className="flex flex-col gap-2">
      <div>
        <h2 className="font-medium">{title}</h2>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {content}
    </section>
  )
}
