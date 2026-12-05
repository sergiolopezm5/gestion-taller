import { describe, expect, it } from 'vitest'
import { dictationOutcome } from './speech-recognition'

describe('dictationOutcome (Parar dictado interpreta solo)', () => {
  it('envía lo dictado, sin espacios de sobra', () => {
    expect(dictationOutcome('', '  empieza fichaje en la 1234 BCD ')).toEqual({ send: true, text: 'empieza fichaje en la 1234 BCD' })
  })

  it('con texto escrito antes, envía el conjunto si se oyó algo nuevo', () => {
    expect(dictationOutcome('en la 1234 BCD', 'en la 1234 BCD añade media hora')).toEqual({
      send: true,
      text: 'en la 1234 BCD añade media hora',
    })
  })

  it('no envía si no se oyó nada', () => {
    expect(dictationOutcome('', '')).toEqual({ send: false })
    expect(dictationOutcome('', '   ')).toEqual({ send: false })
  })

  it('no envía solo lo que ya estaba escrito', () => {
    expect(dictationOutcome('cambia el aceite', 'cambia el aceite ')).toEqual({ send: false })
  })
})
