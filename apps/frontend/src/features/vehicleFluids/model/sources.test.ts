import { describe, expect, it } from 'vitest'
import {
  FLUID_PRODUCT_PAGE_URLS,
  FLUID_SOURCE_LABELS,
  FLUID_SOURCE_URLS,
} from '@/features/vehicleFluids/model/types'
import { FLUID_SOURCE_ORDER, FLUID_SOURCE_REGISTRY } from '@/features/vehicleFluids/model/sources'

describe('registro de fuentes de fluidos (T-0088)', () => {
  it('el orden contiene todas las fuentes del registro, sin repetir', () => {
    expect([...FLUID_SOURCE_ORDER].sort()).toEqual(Object.keys(FLUID_SOURCE_REGISTRY).sort())
    expect(new Set(FLUID_SOURCE_ORDER).size).toBe(FLUID_SOURCE_ORDER.length)
  })

  it('Motul: etiqueta, logo, buscador, ficha, consultable y con matrícula', () => {
    const motul = FLUID_SOURCE_REGISTRY.MOTUL
    expect(motul).toMatchObject({
      label: 'Motul',
      searchUrl: 'https://www.motul.com/es-ES/lubricants',
      consultable: true,
      sendsPlate: true,
    })
    expect(motul.logo).toBeTruthy()
    expect(motul.productPageUrl?.('17724')).toBe('https://www.motul.com/es-ES/products/17724')
  })

  it('Shell: consultable con matrícula, sin ficha de producto y tras Motul', () => {
    expect(FLUID_SOURCE_REGISTRY.SHELL).toMatchObject({
      label: 'Shell',
      searchUrl: 'https://www.shell.es/conductores/aceites-de-motor-shell/lubematch.html',
      productPageUrl: null,
      consultable: true,
      sendsPlate: true,
    })
    expect(FLUID_SOURCE_REGISTRY.SHELL.logo).toBeTruthy()
    expect(FLUID_SOURCE_ORDER.indexOf('SHELL')).toBe(FLUID_SOURCE_ORDER.indexOf('MOTUL') + 1)
  })

  it('Eni: consultable sin matrícula, sin ficha de producto y tras Shell', () => {
    const eni = FLUID_SOURCE_REGISTRY.ENI
    expect(eni).toMatchObject({
      label: 'Eni',
      searchUrl: 'https://eni-ita.lubricantadvisor.com/es',
      consultable: true,
      sendsPlate: false,
    })
    expect(eni.logo).toBeTruthy()
    expect(eni.productPageUrl).toBeNull()
    expect(FLUID_SOURCE_ORDER.indexOf('ENI')).toBe(FLUID_SOURCE_ORDER.indexOf('SHELL') + 1)
  })

  it('los mapas derivados de types.ts salen del registro', () => {
    for (const source of FLUID_SOURCE_ORDER) {
      expect(FLUID_SOURCE_LABELS[source]).toBe(FLUID_SOURCE_REGISTRY[source].label)
      expect(FLUID_SOURCE_URLS[source]).toBe(FLUID_SOURCE_REGISTRY[source].searchUrl)
      expect(FLUID_PRODUCT_PAGE_URLS[source]).toBe(FLUID_SOURCE_REGISTRY[source].productPageUrl)
    }
  })

  it('cada fuente tiene logo, URL https y solo IADA y Eni no reciben la matrícula', () => {
    for (const source of FLUID_SOURCE_ORDER) {
      const info = FLUID_SOURCE_REGISTRY[source]
      expect(info.logo).toBeTruthy()
      expect(info.searchUrl).toMatch(/^https:\/\//)
      expect(info.sendsPlate).toBe(source !== 'IADA' && source !== 'ENI')
    }
  })

  it('TotalEnergies ya no es consultable y no tiene ficha de producto', () => {
    expect(FLUID_SOURCE_REGISTRY.TOTALENERGIES.consultable).toBe(false)
    expect(FLUID_SOURCE_REGISTRY.TOTALENERGIES.productPageUrl).toBeNull()
  })
})
