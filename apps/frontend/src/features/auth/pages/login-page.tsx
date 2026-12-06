import { LoginBrand } from '@/features/auth/components/login-brand'
import { LoginForm } from '@/features/auth/components/login-form'

export function LoginPage() {
  return (
    <section className="min-w-0 space-y-7">
      <LoginBrand />
      <LoginForm />
    </section>
  )
}
