import { ExternalLink } from 'lucide-react'
import { useId } from 'react'
import { Button } from '@/components/ui/button'
import elfLogo from '@/features/vehicleFluids/assets/elf.png'
import gulfLogo from '@/features/vehicleFluids/assets/gulf.png'
import petronasLogo from '@/features/vehicleFluids/assets/petronas.png'
import repsolLogo from '@/features/vehicleFluids/assets/repsol.png'
import totalEnergiesLogo from '@/features/vehicleFluids/assets/totalenergies.png'
import { webLookupUrl } from '@/features/vehicleFluids/lib/providers'
import {
  FLUID_WEB_BRAND_LABELS,
  FLUID_WEB_BRANDS,
  type FluidWebBrand,
} from '@/features/vehicleFluids/model/types'

/** Logos de las marcas: solo identifican la web que se abre (marcas de sus dueños). */
const WEB_BRAND_LOGOS: Record<FluidWebBrand, string> = {
  TOTALENERGIES: totalEnergiesLogo,
  ELF: elfLogo,
  GULF: gulfLogo,
  REPSOL: repsolLogo,
  PETRONAS: petronasLogo,
}

/**
 * «Abrir en su web» (T-0087, D-477): enlaces reales al buscador oficial de cada marca con la
 * matrícula en la dirección. Se abren en otra pestaña al pulsar; no llaman al backend ni gastan cupo.
 */
export function FluidsWebLinks({ plate }: { plate: string }) {
  const titleId = useId()
  return (
    <div className="min-w-0 space-y-1" data-testid="fluids-web-links">
      <div className="flex min-w-0 flex-wrap items-center gap-2" role="group" aria-labelledby={titleId}>
        <span id={titleId} className="text-xs text-muted-foreground">
          Abrir en su web
        </span>
        {FLUID_WEB_BRANDS.map((brand) => {
          const label = `Abrir ${FLUID_WEB_BRAND_LABELS[brand]} en su web`
          return (
            <Button key={brand} asChild variant="outline" className="h-11 gap-1.5 px-3 lg:h-9">
              <a
                href={webLookupUrl(brand, plate)}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={label}
                title={label}
                data-testid={`fluids-web-${brand}`}
              >
                <img src={WEB_BRAND_LOGOS[brand]} alt="" className="h-6 w-auto max-w-24 object-contain" />
                <ExternalLink className="size-3.5 text-muted-foreground" aria-hidden="true" />
              </a>
            </Button>
          )
        })}
      </div>
      <p className="text-xs text-muted-foreground" data-testid="fluids-web-privacy">
        Al pulsar un enlace, la matrícula va en la dirección a la web de esa marca.
      </p>
    </div>
  )
}
