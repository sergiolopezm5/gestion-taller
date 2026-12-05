import { describe, expect, it } from 'vitest'
import { segmentTranscript } from './entity-segments'
import type { DraftAction, DraftEntity } from '@/features/assistant/model/types'

const entity = (id: string, start: number | null, end: number | null, over: Partial<DraftEntity> = {}): DraftEntity => ({
  id,
  kind: 'PLATE',
  field: null,
  start,
  end,
  source: start === null ? 'INFERRED' : 'SAID',
  label: 'x',
  status: 'OK',
  edited: false,
  ...over,
})
const action = (key: string, entities?: DraftEntity[]) => ({ key, entities }) as unknown as DraftAction
const shape = (transcript: string, actions: DraftAction[]) =>
  segmentTranscript(transcript, actions).map((s) => (s.type === 'text' ? s.text : `[${s.text}]`))

describe('segmentTranscript', () => {
  it('sin frase o sin datos, nada o la frase entera', () => {
    expect(segmentTranscript('', [action('a', [entity('a.plate', 0, 1)])])).toEqual([])
    expect(shape('hola mundo', [action('a')])).toEqual(['hola mundo'])
    expect(shape('hola mundo', [action('a', [])])).toEqual(['hola mundo'])
  })

  it('marca cada dato en su sitio, sin perder texto', () => {
    const text = 'Empieza fichaje en la 1234 BCD ya'
    const segments = shape(text, [action('a', [entity('a.plate', 22, 30)])])
    expect(segments).toEqual(['Empieza fichaje en la ', '[1234 BCD]', ' ya'])
    expect(segments.join('').replace(/[[\]]/g, '')).toBe(text)
  })

  it('ordena por posición aunque lleguen desordenados', () => {
    const text = 'el lunes a las 9'
    expect(shape(text, [action('a', [entity('a.time', 8, 16), entity('a.day', 3, 8)])])).toEqual(['el ', '[lunes]', '[ a las 9]'])
  })

  it('descarta lo que se pisa y lo que cae fuera de la frase', () => {
    const text = 'abcdefghij'
    const segments = shape(text, [
      action('a', [entity('a.x', 0, 5), entity('a.y', 3, 7), entity('a.z', 8, 40), entity('a.w', -1, 2), entity('a.v', 6, 6)]),
    ])
    expect(segments).toEqual(['[abcde]', 'fghij'])
  })

  it('ignora los inferidos aunque traigan posición', () => {
    expect(shape('hola', [action('a', [entity('a.x', 0, 2, { source: 'INFERRED' })])])).toEqual(['hola'])
  })

  it('deduplica el mismo trozo en dos acciones y se queda con la primera', () => {
    const text = 'Añade horas en la 1234 BCD'
    const first = action('a', [entity('a.plate', 18, 26)])
    const second = action('b', [entity('b.plate', 18, 26)])
    const segments = segmentTranscript(text, [first, second])
    const marked = segments.filter((s) => s.type === 'entity')
    expect(marked).toHaveLength(1)
    expect(marked[0].type === 'entity' && marked[0].entity.id).toBe('a.plate')
  })

  it('respeta tildes y mayúsculas del original', () => {
    const text = 'Cambio de ACEITE con Ángel'
    expect(shape(text, [action('a', [entity('a.job', 10, 16), entity('a.mechanic', 21, 26)])])).toEqual([
      'Cambio de ',
      '[ACEITE]',
      ' con ',
      '[Ángel]',
    ])
  })

  it('aguanta una frase de 1.000 caracteres', () => {
    const text = 'a'.repeat(1000)
    const segments = segmentTranscript(text, [action('a', [entity('a.x', 990, 1000), entity('a.y', 0, 10)])])
    expect(segments.map((s) => s.text.length)).toEqual([10, 980, 10])
    expect(segments.map((s) => s.text).join('')).toBe(text)
  })

  it('descarta posiciones no enteras o nulas', () => {
    const bad = [entity('a.x', 1.5, 4), entity('a.y', Number.NaN, 4), entity('a.z', 2, null as unknown as number)]
    expect(shape('abcdefgh', [action('a', bad)])).toEqual(['abcdefgh'])
  })

  it('un dato puede cubrir toda la frase y dos datos pegados no se pisan', () => {
    expect(shape('1234 BCD', [action('a', [entity('a.p', 0, 8)])])).toEqual(['[1234 BCD]'])
    expect(shape('abcdef', [action('a', [entity('a.x', 0, 3), entity('a.y', 3, 6)])])).toEqual(['[abc]', '[def]'])
  })

  it('con el mismo inicio gana el que llegó primero', () => {
    const segments = segmentTranscript('abcdef', [action('a', [entity('a.x', 0, 2)]), action('b', [entity('b.y', 0, 4)])])
    const marked = segments.filter((s) => s.type === 'entity')
    expect(marked).toHaveLength(1)
    expect(marked[0].text).toBe('ab')
  })

  it('una frase nula no rompe', () => {
    expect(segmentTranscript(null as unknown as string, [action('a')])).toEqual([])
  })
})
