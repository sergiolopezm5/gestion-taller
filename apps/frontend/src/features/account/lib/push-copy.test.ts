import { describe, expect, it } from 'vitest'
import { ApiError } from '@/shared/api/http-client'
import { pushErrorMessage, pushStateMessage, testResultMessage } from './push-copy'

describe('textos de los avisos (spec §4.4)', () => {
  it('estados que no dejan activar', () => {
    expect(pushStateMessage('unsupported')).toBe('Este navegador no permite avisos.')
    expect(pushStateMessage('ios-needs-install')).toBe(
      'Instala la app y ábrela desde el icono para activar los avisos.',
    )
    expect(pushStateMessage('denied')).toBe(
      'Has bloqueado los avisos. Actívalos en los ajustes del navegador o del móvil.',
    )
    expect(pushStateMessage('default')).toBeNull()
    expect(pushStateMessage('subscribed')).toBeNull()
  })

  it('503 y 429 del aviso de prueba con mensaje claro', () => {
    expect(pushErrorMessage(new ApiError('x', 503), 'test')).toBe('Los avisos no están configurados en el servidor.')
    expect(pushErrorMessage(new ApiError('x', 429), 'test')).toMatch(/Espera un minuto/)
  })

  it('400 al activar → servicio no admitido', () => {
    expect(pushErrorMessage(new ApiError('Servicio de avisos no admitido', 400), 'enable')).toBe(
      'Este navegador usa un servicio de avisos no admitido.',
    )
  })

  it('resultado del aviso de prueba', () => {
    expect(testResultMessage(0)).toMatch(/ningún dispositivo/)
    expect(testResultMessage(1)).toBe('Aviso de prueba enviado a 1 dispositivo.')
    expect(testResultMessage(3)).toBe('Aviso de prueba enviado a 3 dispositivos.')
  })
})
