import { Outlet } from 'react-router-dom'
import { useServiceWorkerNavigate } from '@/shared/pwa/use-sw-navigate'

export function PublicLayout() {
  // Un aviso tocado con el login abierto: la ruta protegida manda al login y se vuelve tras entrar.
  useServiceWorkerNavigate()
  return (
    <main className="flex min-h-dvh w-full items-stretch bg-sidebar sm:items-center sm:justify-center sm:px-4 sm:py-10">
      <div className="flex min-w-0 w-full flex-col justify-center bg-card px-5 py-10 sm:max-w-[360px] sm:rounded-surface sm:border sm:p-6 sm:shadow-card">
        <Outlet />
      </div>
    </main>
  )
}
