# Fluidos, más marcas: análisis de viabilidad (2026-12-16)

Buscadores por matrícula pedidos por el usuario. Se hicieron solo las peticiones que hacen las propias webs, sin saltar captchas ni retos antibot. Base: `../E-08-fluidos-por-matricula/analisis.md`.

## Resumen

| Marca | Desde nuestro servidor | Enlace a su web | Datos de | Qué se hace |
|---|---|---|---|---|
| Motul | Sí (matrícula y detalle, sin clave) | Por id de ficha, no por matrícula | Olyslager (mismos ids que Castrol) | **Proveedor completo** (permiso, D-475) |
| Shell | Sí (matrícula y detalle, sin clave) | La matrícula en la URL no funciona | OATS (mismos ids que TotalEnergies) | **Proveedor completo** (permiso, D-476) |
| TotalEnergies, Elf, Gulf | Matrícula sí; detalle 403 (AWS WAF) | Sí, con matrícula (probado por el usuario) | OATS, por los ids | Enlace |
| Repsol | No: 418 de Akamai en la primera página | Sí, con matrícula (URL dada por el usuario) | Sin determinar | Enlace |
| Eni | Detalle sí, con el id de Castrol; la matrícula pide reCAPTCHA Enterprise | Sí, con matrícula (URL dada por el usuario) | Olyslager | **Proveedor de datos sin búsqueda por matrícula** (licencia, D-477) |
| Petronas | No: reto AWS WAF en la primera página | Sí, con matrícula (URL dada por el usuario) | Sin determinar | Enlace |

No se sortean el WAF, los captchas ni los bloqueos (tampoco con un navegador automatizado en el servidor). La licencia que afirma tener el usuario no cambia esto: para las marcas bloqueadas hay que pedirles clave de API o que admitan la IP del servidor. Comprobado otra vez el 2026-12-16: Repsol 418 (Akamai) también con la URL con matrícula; Petronas 202 con `x-amzn-waf-action: challenge`.

## Enlaces (abren la web oficial en el navegador del mecánico)

- TotalEnergies: `https://lubconsult.totalenergies.com/TOTALSPAIN/plate/<matrícula>?configuration=68`
- Elf: `https://lubconsult.totalenergies.com/ELFSPAIN/plate/<matrícula>?configuration=356`
- Gulf: `https://lubconsult.totalenergies.com/GULFSPAIN/plate/<matrícula>?configuration=355`
- Repsol: `https://lubricants.repsol.com/es/productos/buscador-por-matricula/?licensePlate=<matrícula>&country=ES&vehicleType=car`
- Eni: `https://eni-ita.lubricantadvisor.com/es/search/<matrícula>#plate`
- Petronas: `https://es.pli-petronas.com/es/lubricantes#/spain?searchMode=vrn&searchType=input&inputSearch=<matrícula>` (URL dada por el usuario; sin probar aquí)

Las URL de buscadores oficiales van como constantes del front (D-432).

## Motul

- Matrícula: `GET https://gateway-apim.motul.com/oil-advisor/search-license-plate?licensePlate=<m>&locale=es-ES&BU=Spain` → `{vehicles:[{id,categoryId,brand,model,type,startYear,endYear,modelCode}]}`. Probado con 5502NCV (1 variante) y 1234BCD (4).
- Recomendación: `GET https://www.motul.com/es-ES/lubricants/recommendations/{id}` → HTML; los datos están en `__NEXT_DATA__.props.pageProps` en formato «flatted». Un rediseño de su web lo rompe.
- Sin autenticación ni `Origin`/`Referer`; funciona con `User-Agent` genérico.
- Datos: capacidades (motor, caja, diferenciales, a veces refrigerante), productos con alternativas, id `emg`, imagen, normas; intervalos a veces.
- Los `id` son los de Castrol (144886, 7034…).
- **Límite diario de búsquedas por matrícula** (solo leído en sus textos: 403 «vuelve en 24 h»; cifra desconocida). En SaaS lo compartirían los talleres.
- Su pie prohíbe reproducir o almacenar sin permiso escrito «del editor» (`muestras/motul-terms-disclaimer.txt`).

## Shell

- Base: `https://d126xd59kaz5rr.cloudfront.net/api/proxy/oats/shell-lmc-es`.
- Matrícula: `GET /vrm_search?language=es&vrm_type=spa:vrm:chatham&q=<m>` → `equipment_list{total_matches, equipment[{@id,@href,manufacturer,model,yearfrom,yearto,fueltype}]}`; sin resultado: 200 con `total_matches:"0"`.
- Detalle: `GET /equipment/{id}?language=es` → `equipment{application[{name, display_capacity, product[{name,@tier,external_id,resource[tds,msds,packshot]}]}], app_note[], change_intervals[]}`.
- Sin autenticación, captcha ni cabeceras de límite (CloudFront + API Gateway).
- Datos: capacidades y productos Helix con alternativas, imagen (`packshot`) y ficha técnica. En el A4 da refrigerante (7,0 L) pero no caja manual ni frenos.
- Condiciones de shell.es: prohíben copiar o usar el material sin consentimiento escrito.

## Total, Elf y Gulf

- Una sola app (`lubconsult.totalenergies.com`); cambian la ruta y la configuración.
- `vrm` responde en las tres; `equipment` da 403 (`awselb`), y la propia app lo llama con token de AWS WAF.
- El proveedor `TOTALENERGIES` del backend está apagado por entorno en producción (D-472). No se retira el código.

## Eni

- Matrícula: `types(licensePlate, countryCode)` en `api.olyslager.com/data` con `X-Recaptcha-Token` (ES está en `recaptchaCountries`).
- El detalle `type(id)` responde sin captcha con los ids de Castrol. Flujo: `GET api.olyslager.com/auth/authentication/token` (cabeceras `x-oly-customer` y `x-oly-subscription`) → `POST api.olyslager.com/data` (GraphQL, `Authorization: Bearer`, `x-oly-dataset: default`).
- El usuario afirma tener licencia (D-477). La clave va por entorno; lo correcto es pedir a Eni u Olyslager una propia en lugar de usar la de su web.
- Datos (ids 144886 y 7034): capacidades, aceites por temperatura, a veces intervalo y refrigerante, imagen PNG y PDF. Muestras: `muestras/eni-*`.

## Riesgos

- **Quién puede dar el permiso:** los datos de Motul son de Olyslager y los de Shell de OATS. Conviene que el permiso escrito cubra guardar datos por matrícula, copiar imágenes (se comparten entre talleres) y el uso en SaaS, y que lo dé quien sea «el editor».
- **Fuentes ya integradas:** los términos generales de Olyslager (cl. 7.3, obligan a sus suscriptores, no a visitantes) prohíben copiar, almacenar o hacer scraping de sus datos y matrículas. Castrol e IADA usan datos de Olyslager. Una licencia de Olyslager daría una vía con contrato (D-413).
- Los ids indican que TotalEnergies usa OATS, no Olyslager como decía el análisis de E-08.
- Son APIs internas sin contrato; la matrícula sale a más terceros.

## Tareas (épica E-11; ver `README.md`)

| Orden | ID | Tarea | Depende de | Lanzamiento |
|---|---|---|---|---|
| 1 | T-0087 | Botones a los buscadores oficiales con la matrícula puesta: TotalEnergies, Elf, Gulf, Repsol y Petronas. Separados de las fuentes que traen datos. Solo front | — | sonnet/medium/plan |
| 2 | T-0088 | Motul como proveedor (backend, imágenes, límite diario, logo y botón). Deja el alta de una fuente en un solo sitio por capa. `security` al final | — | opus/high/plan |
| 3 | T-0089 | Shell como proveedor (backend, imágenes, logo y botón). `security` al final | T-0088 | opus/high/plan |
| 4 | T-0090 | Eni como proveedor, resolviendo el vehículo con el id de Castrol (sin su búsqueda por matrícula). `security` al final | T-0088 | opus/high/plan |

## Muestras

`muestras/motul-*`, `muestras/shell-*` y `muestras/eni-*`: respuestas reales recortadas, sin tokens; sirven de fixtures. `muestras/eni-query-getType.json` es la consulta GraphQL de Eni. De las demás marcas no se guardan.
