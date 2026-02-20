import { Outlet } from 'react-router-dom'

export function PublicLayout() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md items-center px-4 py-10">
      <div className="w-full rounded-xl border bg-card p-6 shadow-sm">
        <Outlet />
      </div>
    </main>
  )
}
