import castrolLogo from '@/features/vehicleFluids/assets/castrol.svg'
import eniLogo from '@/features/vehicleFluids/assets/eni.png'
import iadaLogo from '@/features/vehicleFluids/assets/iada.png'
import motulLogo from '@/features/vehicleFluids/assets/motul.png'
import shellLogo from '@/features/vehicleFluids/assets/shell.png'
import totalEnergiesLogo from '@/features/vehicleFluids/assets/totalenergies.png'
import type { FluidProfileSource } from '@/features/vehicleFluids/model/types'

export type FluidSourceInfo = {
  label: string
  /** Buscador oficial (página pública de terceros). */
  searchUrl: string
  /** Ficha pública del producto por su `productId`, o `null` si la fuente no la ofrece. */
  productPageUrl: ((productId: string) => string) | null
  logo: string
  /** Se puede consultar desde la app (TotalEnergies ya no: D-478; sus perfiles guardados se ven). */
  consultable: boolean
  /** Recibe la matrícula del vehículo (IADA no: se elige el vehículo a mano). */
  sendsPlate: boolean
}

/** Orden de las fuentes en botones y tarjetas; el refrigerante pone IADA primero (T-0085). */
export const FLUID_SOURCE_ORDER: FluidProfileSource[] = ['CASTROL', 'MOTUL', 'SHELL', 'ENI', 'TOTALENERGIES', 'IADA']

const CASTROL_URL = 'https://www.castrol.com/es_es/spain/home/product-finder.html'

/**
 * Registro único de fuentes de fluidos (T-0088). Añadir una fuente: su tipo en `types.ts`, una
 * entrada aquí y su logo.
 */
export const FLUID_SOURCE_REGISTRY: Record<FluidProfileSource, FluidSourceInfo> = {
  CASTROL: {
    label: 'Castrol',
    searchUrl: CASTROL_URL,
    productPageUrl: (id) => `${CASTROL_URL}?page=product&id=${encodeURIComponent(id)}`,
    logo: castrolLogo,
    consultable: true,
    sendsPlate: true,
  },
  MOTUL: {
    label: 'Motul',
    searchUrl: 'https://www.motul.com/es-ES/lubricants',
    productPageUrl: (id) => `https://www.motul.com/es-ES/products/${encodeURIComponent(id)}`,
    logo: motulLogo,
    consultable: true,
    sendsPlate: true,
  },
  SHELL: {
    label: 'Shell',
    searchUrl: 'https://www.shell.es/conductores/aceites-de-motor-shell/lubematch.html',
    productPageUrl: null,
    logo: shellLogo,
    consultable: true,
    sendsPlate: true,
  },
  ENI: {
    label: 'Eni',
    searchUrl: 'https://eni-ita.lubricantadvisor.com/es',
    // Sin ficha: los PDF `_ESN` no existen para todos los productos (decisión del usuario, T-0090).
    productPageUrl: null,
    logo: eniLogo,
    consultable: true,
    sendsPlate: false,
  },
  TOTALENERGIES: {
    label: 'TotalEnergies',
    searchUrl:
      'https://services.totalenergies.es/nuestros-productos/gamas-de-aceites-y-lubricantes/que-aceite-lleva-mi-vehiculo/aceite-motor-TotalEnergies',
    productPageUrl: null,
    logo: totalEnergiesLogo,
    consultable: false,
    sendsPlate: true,
  },
  IADA: {
    label: 'IADA',
    searchUrl: 'https://www.iada.es/buscador-de-lubricantes/',
    productPageUrl: (slug) => `https://www.iada.es/product/${encodeURIComponent(slug)}/`,
    logo: iadaLogo,
    consultable: true,
    sendsPlate: false,
  },
}
