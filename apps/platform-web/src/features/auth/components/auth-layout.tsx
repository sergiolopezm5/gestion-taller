import type { ReactNode } from 'react'

export function AuthLayout({
  title,
  description,
  children,
}: {
  title: string
  description?: string
  children: ReactNode
}) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-sidebar px-3 py-6">
      <section className="w-full max-w-md rounded-surface border bg-card p-6 shadow-card">
        <p className="text-sm font-medium text-muted-foreground">Plataforma · Gestión Taller</p>
        <h1 className="mt-1 text-xl font-semibold tracking-tight">{title}</h1>
        {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
        <div className="mt-5">{children}</div>
      </section>
    </main>
  )
}
