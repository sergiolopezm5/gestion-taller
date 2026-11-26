// @vitest-environment node
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { afterAll, beforeAll, expect, it } from 'vitest'

const require = createRequire(import.meta.url)

let server: http.Server
let port: number
let tmp: string

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'platform-web-'))
  const dist = path.join(tmp, 'dist')
  fs.mkdirSync(dist)
  fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>ok</title>')
  fs.writeFileSync(path.join(tmp, 'secreto.txt'), 'no debe salir')
  process.env.DIST_DIR = dist
  server = (require('./server.cjs') as { server: http.Server }).server
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  port = (server.address() as AddressInfo).port
})

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve))
  fs.rmSync(tmp, { recursive: true, force: true })
})

// http.get con path crudo: fetch normalizaría la URL y no enviaría estos casos.
function get(rawPath: string): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    http
      .get({ host: '127.0.0.1', port, path: rawPath }, (res) => {
        let body = ''
        res.on('data', (chunk) => (body += chunk))
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body }))
      })
      .on('error', reject)
  })
}

it('sirve index.html y responde 400 a URIs malformadas sin caerse', async () => {
  expect((await get('/')).status).toBe(200)
  expect((await get('/%E0%A4%A')).status).toBe(400)
  expect((await get('/%00')).status).toBe(400)
  const after = await get('/ruta-de-spa')
  expect(after.status).toBe(200)
  expect(after.body).toContain('<title>ok</title>')
})

it('no sirve ficheros fuera de dist con ".." codificado', async () => {
  for (const raw of ['/..%2fsecreto.txt', '/%2e%2e/secreto.txt', '/..%2f..%2f..%2fetc%2fpasswd', '/../secreto.txt']) {
    const res = await get(raw)
    expect(res.body).not.toContain('no debe salir')
    expect(res.body).not.toContain('root:')
  }
})
