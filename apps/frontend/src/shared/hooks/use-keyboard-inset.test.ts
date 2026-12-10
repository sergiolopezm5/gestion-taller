import { describe, expect, it } from 'vitest'
import { computeKeyboardInset } from './use-keyboard-inset'

describe('computeKeyboardInset', () => {
  it('teclado abierto con offsetTop 0: devuelve el alto tapado', () => {
    expect(computeKeyboardInset({ layoutHeight: 800, vvHeight: 500, vvOffsetTop: 0 })).toBe(300)
  })

  it('teclado con offsetTop > 0 (iOS desplaza la vista): resta el offsetTop', () => {
    expect(computeKeyboardInset({ layoutHeight: 800, vvHeight: 500, vvOffsetTop: 120 })).toBe(180)
  })

  it('sin teclado devuelve 0', () => {
    expect(computeKeyboardInset({ layoutHeight: 800, vvHeight: 800, vvOffsetTop: 0 })).toBe(0)
  })

  it('en el umbral exacto devuelve 0', () => {
    expect(computeKeyboardInset({ layoutHeight: 800, vvHeight: 720, vvOffsetTop: 0 })).toBe(0)
  })

  it('por debajo del umbral (barra del navegador) devuelve 0', () => {
    expect(computeKeyboardInset({ layoutHeight: 800, vvHeight: 750, vvOffsetTop: 0 })).toBe(0)
  })

  it('un píxel por encima del umbral cuenta como teclado', () => {
    expect(computeKeyboardInset({ layoutHeight: 800, vvHeight: 719, vvOffsetTop: 0 })).toBe(81)
  })

  it('nunca es negativo aunque offsetTop sea grande', () => {
    expect(computeKeyboardInset({ layoutHeight: 800, vvHeight: 500, vvOffsetTop: 900 })).toBe(0)
    expect(computeKeyboardInset({ layoutHeight: 800, vvHeight: 900, vvOffsetTop: 0 })).toBe(0)
  })

  it('redondea los valores fraccionarios', () => {
    expect(computeKeyboardInset({ layoutHeight: 800, vvHeight: 500.4, vvOffsetTop: 0 })).toBe(300)
    expect(computeKeyboardInset({ layoutHeight: 800, vvHeight: 499.5, vvOffsetTop: 0 })).toBe(301)
  })

  it('respeta un umbral personalizado', () => {
    const input = { layoutHeight: 800, vvHeight: 700, vvOffsetTop: 0 }
    expect(computeKeyboardInset(input, 150)).toBe(0)
    expect(computeKeyboardInset(input, 50)).toBe(100)
    expect(computeKeyboardInset(input, 100)).toBe(0)
  })
})
