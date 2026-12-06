import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(__dirname, '../../..')

// E-04: el favicon por defecto del taller es /icons/*; /vite.svg ya no existe.
describe('sin /vite.svg', () => {
  it('no hay fichero en public ni referencia en index.html, manifiesto o servidores', () => {
    expect(existsSync(join(root, 'public/vite.svg'))).toBe(false)
    for (const f of ['index.html', 'server.cjs', 'nginx.conf']) {
      expect(readFileSync(join(root, f), 'utf8')).not.toContain('vite.svg')
    }
    expect(readdirSync(join(root, 'public/icons')).length).toBeGreaterThan(0)
  })

  it('el index.html enlaza el favicon por defecto bajo /icons/', () => {
    const html = readFileSync(join(root, 'index.html'), 'utf8')
    expect(html).toMatch(/rel="icon"[^>]*href="\/icons\//)
  })
})
