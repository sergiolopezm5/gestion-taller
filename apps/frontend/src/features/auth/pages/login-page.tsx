import { LoginForm } from '@/features/auth/components/login-form'

export function LoginPage() {
  return (
    <section className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Login</h1>
        <p className="text-sm text-muted-foreground">Access your workshop dashboard.</p>
      </div>

      <LoginForm />
    </section>
  )
}
