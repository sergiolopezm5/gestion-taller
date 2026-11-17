import { LoginForm } from '@/features/auth/components/login-form'
import { Wrench } from 'lucide-react'

export function LoginPage() {
  return (
    <section className="min-w-0 space-y-7">
      <div className="space-y-5">
        <div className="grid h-10 w-10 place-items-center rounded-control bg-brand text-brand-foreground shadow-control">
          <Wrench className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-tight">Gestión Taller</h1>
          <p className="text-sm text-muted-foreground">Accede a tu taller</p>
        </div>
      </div>

      <LoginForm />
    </section>
  )
}
