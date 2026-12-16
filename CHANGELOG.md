# Novedades y cambios

Fuente de las notas de versión ("Novedades") para los clientes, la plataforma y la vista de actualizaciones.
- **Cuándo se escribe.** Al cerrar cada tarea, una línea en **Sin publicar**. Al publicar, `/release-check` propone convertir ese bloque en `## vX.Y.Z · fecha`.
- **Formato:** `- AAAA-MM-DD · T-NNNN · F-XXX · <texto para el usuario del taller>`.
  - En Novedades, Mejoras y Correcciones, el texto es el que leerá el taller: qué puede hacer ahora, no cómo está programado.
  - **Interno** no se muestra a los clientes: refactors, tests, docs y herramientas.
- Secciones (solo las que tengan entradas): **Novedades** (funciones nuevas) · **Mejoras** · **Correcciones** · **Seguridad** · **Interno**.

## Sin publicar

## v0.6.5 · 2026-12-16

### Correcciones
- 2026-12-16 · T-0092 · F-WO · Los selectores de vehículo, cliente y material se abren a pantalla completa en el móvil y la tablet, por encima del teclado, y la lista ya no se queda tapada ni se mueve al arrastrar.

### Interno
- 2026-12-16 · — · — · Interno: en el Docker local, `CORS_ALLOWED_ORIGINS` se puede fijar desde el `.env` de la raíz, para entrar desde el móvil por la IP del PC (con una IP privada fuera de la lista, el login falla).

## v0.6.4 · 2026-12-16

### Novedades
- 2026-12-16 · T-0087 · F-FLUIDS · Nuevo: desde «Fluidos y capacidades» se abre el buscador oficial de TotalEnergies, Elf, Gulf, Repsol y Petronas con la matrícula ya puesta; TotalEnergies deja de consultarse desde la app.
- 2026-12-16 · T-0088 · F-FLUIDS · Nuevo: los fluidos se pueden consultar también en Motul, con la imagen de sus botes.
- 2026-12-16 · T-0089 · F-FLUIDS · Nuevo: los fluidos se pueden consultar también en Shell, con la imagen de sus botes.
- 2026-12-16 · T-0090 · F-FLUIDS · Nuevo: los fluidos se pueden consultar también en Eni, con la imagen de sus botes, a partir del vehículo ya identificado en Castrol o Motul.

### Mejoras
- 2026-12-16 · T-0091 · F-FLUIDS · Los botones de proveedor de «Fluidos y capacidades» van en una sola fila, sin textos: primero los que faltan por consultar, después las webs de otras marcas y al final los ya consultados, en gris y con el icono de recargar.

### Correcciones
- 2026-12-16 · T-0091 · F-FLUIDS · Shell sale en un solo bloque por fluido, con sus alternativas dentro (y la condición o el motor de cada una), y ya no llena la cabecera del fluido con notas sin marca.

### Interno
- 2026-12-15 · T-0086 · F-FLUIDS · Interno: la guía de despliegue en VPS documenta cómo activar «Fluidos y capacidades» a un taller (`tenant:features --fluids-lookup`) y sus variables `FLUIDS_*`.

## v0.6.3 · 2026-12-15

### Novedades
- 2026-12-15 · T-0085 · F-FLUIDS · Nuevo: «Fluidos y capacidades» muestra la imagen del bote de cada aceite de motor y refrigerante (se amplía al pulsarla), con el nombre enlazado a su ficha en Castrol o IADA; la tarjeta enseña capacidad, cambio y motor una sola vez y ordena los proveedores según el fluido.

### Mejoras
- 2026-12-15 · T-0082 · F-FLUIDS · «Vehículo» y «Fluidos y capacidades» van juntos en una misma tarjeta de la OT, con cada fluido plegable, el producto recomendado primero y sus alternativas aparte; botones con el logo de Castrol, TotalEnergies e IADA para consultar en otro proveedor, y un botón de acceso rápido a los fluidos junto al vehículo.
- 2026-12-15 · T-0083 · F-FLUIDS · Los fluidos se consultan eligiendo el proveedor (Castrol, TotalEnergies o IADA) y, si uno falla, quedan los demás a mano; IADA permite elegir turismos o comerciales de menos de 7,5 t (furgonetas).

### Correcciones
- 2026-12-15 · T-0085 · F-FLUIDS · Los desplegables de marca, modelo y tipo de IADA ya permiten desplazarse por la lista, en el móvil y en el ordenador.

### Interno
- 2026-12-15 · T-0074 · F-FLUIDS · Interno: revisión de seguridad de la consulta de fluidos por matrícula y correcciones.
- 2026-12-15 · T-0081 · F-FLUIDS · Interno: los fluidos distinguen producto recomendado y alternativas, y IADA admite vehículos comerciales ligeros (aún sin pantalla).
- 2026-12-15 · T-0084 · F-FLUIDS · Interno: el servidor guarda la imagen de los botes de aceite de motor, una vez para todos los talleres (aún sin pantalla).

## v0.6.2 · 2026-12-15

### Novedades
- 2026-12-14 · T-0073 · F-FLUIDS · Nuevo: «Fluidos y capacidades» en la OT y en la ficha del vehículo: aceite, capacidades, refrigerante, caja, frenos y dirección a partir de la matrícula (se activa por plan; el taller lo enciende en Ajustes → Integraciones).

### Mejoras
- 2026-12-15 · T-0078 · F-APPT · Citas: los servicios ya no muestran "Añadir descripción". En iPhone, los campos de fecha y hora vacíos indican el formato.
- 2026-12-15 · T-0077 · F-APPT · Al recibir el vehículo de una cita ya puedes crear el cliente y el vehículo desde el mismo formulario.
- 2026-12-14 · T-0080 · F-WO · Nueva OT y Recibir vehículo guardan un borrador mientras escribes, firma incluida: si la app se cierra, se recarga o caduca la sesión, al volver a abrir el formulario recuperas lo que tenías. Al actualizar la app con un formulario a medias, te avisa antes.

### Correcciones
- 2026-12-15 · T-0077 · F-APPT · Selectores de vehículo, cliente y material: si pulsas crear y cancelas, lo que habías escrito (por ejemplo la matrícula) se conserva.
- 2026-12-14 · T-0076 · F-TIME · Fichajes: el selector de OT y el fichaje activo vuelven a mostrar la matrícula y el vehículo aunque el vehículo no esté dado de alta.
- 2026-12-14 · T-0079 · F-WO · Nueva OT y Recibir vehículo: girar el móvil ya no borra lo escrito ni la firma, el formulario no se vacía solo, el gesto atrás pide confirmación y, si algo impide crear la orden, se indica qué es.
- 2026-12-14 · T-0075 · F-AUTH · La sesión ya no se cierra a los pocos minutos: sin "Recordarme" dura una semana sin usar la app, también si cierras el navegador; en la app instalada del iPhone se mantiene abierta.

### Interno
- 2026-12-14 · T-0071 · F-FLUIDS · Interno: base para consultar los fluidos y capacidades de un vehículo por su matrícula (aún sin pantalla; se activa por plan).
- 2026-12-14 · T-0072 · F-FLUIDS · Interno: se añade IADA a la consulta de fluidos (capacidad del filtro y refrigerante) con cruce automático del vehículo.

## v0.6.1 · 2026-12-14

### Correcciones
- 2026-12-14 · T-0070 · F-APPT · Editar una cita: al añadir o cambiar servicios, la duración de la visita en «¿Cuándo?» se actualiza con la suma de los tiempos; si no cuadra, se avisa de lo que falta o sobra con un botón para ajustarlo.
- 2026-12-14 · T-0070 · F-AGENDA · Agenda en el móvil: al abrir el detalle de una cita ya no se despliega solo el selector de mecánico.

## v0.6.0 · 2026-12-13

### Novedades
- 2026-12-12 · T-0055 · F-SRV · Nueva pestaña «Trabajos» en la OT: los fichajes, las inspecciones y el material van primero. Con un solo servicio la tarjeta no se pliega y el título es opcional; con varios servicios hay además líneas generales de la OT, se pueden mover entre servicios y reordenar desde el menú. Las líneas sin precio, tiempo o cantidad se marcan en amarillo y los totales de la OT salen arriba. Se quitan las pestañas M.O. y Materiales.

### Mejoras
- 2026-12-13 · T-0064 · F-AUTH · La sesión dura más, sobre todo en la app instalada: con "Recordarme" no tendrás que volver a entrar mientras la uses.
- 2026-12-12 · T-0061 · F-CFG · Ajustes del taller, usuarios, integraciones, pantallas TV y elevadores marcan el error en el campo, enseñan los caracteres que quedan y te llevan al primer error al guardar. Todos los formularios de la app siguen ya el mismo comportamiento.
- 2026-12-12 · T-0060 · F-PROC · Los formularios de compras, facturas de proveedor, inventario, materiales, proveedores y plantillas marcan el error en el campo, enseñan los caracteres que quedan y te llevan al primer error al guardar.
- 2026-12-12 · T-0059 · F-CFG · Los formularios de órdenes, vehículos, agenda y fichajes marcan el error en el campo, enseñan los caracteres que quedan y te llevan al primer error al guardar.
- 2026-12-12 · T-0058 · F-CFG · Formularios: cada campo marca su error en el momento, y al guardar te lleva al primero que falla.
- 2026-12-12 · T-0063 · F-CAL · Importar calendario: eliges con una casilla qué eventos importar y se detectan los ya importados, los movidos y los que ya tenías en la agenda.
- 2026-12-12 · T-0055 · F-PARTS · El formulario de material pone primero la venta y deja la compra y los tags en «Más opciones». Si buscas un material que no está en el inventario, el texto se usa como nombre del material sin inventariar.
- 2026-12-12 · T-0055 · F-WO · Al pulsar un selector (material, cliente, vehículo…) se escribe directamente en la búsqueda.
- 2026-12-12 · T-0055 · F-TIME · El término «Ticajes» pasa a «Fichajes» en toda la app.
- 2026-12-10 · T-0050 · F-WO · Los formularios y paneles ya no se cierran al deslizar ni al pulsar fuera: solo con la X o con sus botones. Si has cambiado algo, se pide confirmación antes de descartar.
- 2026-12-10 · T-0052 · F-WO · Cabecera de la OT más compacta en móvil y escritorio, con los datos clave a la vista y «Más información» para ver las fichas completas. Facturar y Asistente pasan al menú ⋮ y la flecha de volver al menú superior. El nivel de combustible se marca en amarillo.
- 2026-12-10 · T-0053 · F-SIGN · La firma pendiente ocupa una sola línea y se despliega al pulsarla. Las fichas de la OT avisan en amarillo de los datos que faltan (cliente, teléfono, vehículo, marca, modelo, VIN, km y firma) y se pueden plegar. La cabecera compacta aprovecha mejor el espacio: cliente y vehículo en la misma línea en escritorio y los tags junto a la fecha de entrega, del mismo tamaño que el resto de botones.
- 2026-12-11 · T-0054 · F-SRV · Cada OT tiene un servicio principal donde va todo por defecto: ya no hace falta elegir servicio para apuntar mano de obra, material o fichajes. Con varios servicios se pueden apuntar líneas generales de la OT. La mano de obra nueva se llama «Mano de obra» (se puede renombrar), necesita tiempo para guardarse y se puede eliminar también desde el móvil.

### Correcciones
- 2026-12-12 · T-0059 · F-WO · Pulsar Esc al editar el título de una orden ya no lo guarda; al fichar, un error en el servicio elegido ahora se ve.
- 2026-12-12 · T-0062 · F-VOICE · Asistente: separa varios trabajos dictados juntos y ya no inventa un cliente cuando dices que no lo tienes.
- 2026-12-12 · T-0057 · F-APPT · Citas: si no pones hora se guarda como cita del día sin hora, el nombre del servicio enseña cuántos caracteres quedan y ya no sale el error "slots.0.label".
- 2026-12-12 · T-0056 · F-AUTH · Cuando la sesión caduca, la app te lleva a la pantalla de entrada y, al volver a entrar, te devuelve donde estabas.
- 2026-12-10 · T-0051 · F-WO · Una OT facturada queda totalmente bloqueada (también inspecciones, fichajes, estantería y visitas). Al facturar se avisa de los fichajes en marcha y se cierran automáticamente.
- 2026-12-10 · T-0049 · F-WO · Móvil: la barra superior y la inferior ya no desaparecen ni dejan huecos al escribir o desplazarse, el final de las pantallas ya no queda tapado y los formularios en panel se quedan pegados al teclado.

### Seguridad
- 2026-12-13 · T-0042 · F-AUTH · Tras varios intentos fallidos de inicio de sesión, la cuenta y el equipo esperan unos minutos antes de volver a intentarlo.
- 2026-12-13 · T-0064 · F-AUTH · Sesión con renovación automática en cookie httpOnly, con detección de reutilización y cierre de sesión en el servidor; el token de acceso dura 15 min y vive en memoria. Tras actualizar, cada dispositivo vuelve a iniciar sesión una vez.
- 2026-12-13 · T-0046 · F-AUTH · Al quitar o cambiar el acceso de un usuario, el cambio se aplica al momento en todos sus dispositivos.

### Interno
- 2026-12-13 · T-0044 · F-DASH · Límites en el widget de alertas y validación de marca y modelo del vehículo temporal.
- 2026-12-13 · T-0041 · F-SAAS · Tests del backend en verde (aislamiento entre talleres, capacidad, clientes, vehículos y avisos).
- 2026-12-13 · T-0040 · F-SAAS · Lint de backend y frontend en verde; `pnpm lint` ya no reformatea; notas de release con ids de subtarea.
- 2026-12-12 · T-0061 · F-CFG · Contraseña de usuario limitada a 128 caracteres, igual que el login.
- 2026-12-12 · T-0060 · F-PROC · Ajuste de stock unificado en un solo formulario.
- 2026-12-12 · T-0059 · F-CFG · Formularios del taller diario (órdenes de trabajo, vehículos, agenda, recepción, fichajes y visitas) migrados al patrón común; límites de texto en sus DTO (D-380).
- 2026-12-10 · T-0050 · — · Tests de componentes con jsdom y Testing Library en el frontend del taller; icono ⋮ para «más acciones».

## v0.5.0 · 2026-12-06

### Novedades
- 2026-12-06 · T-0038 · F-PWA · Avisos en el móvil: aprobaciones del asistente, trabajos asignados y alertas de tiempo en estado; cada uno se puede desactivar.
- 2026-12-06 · T-0036 · F-PWA · La app se puede instalar en el móvil y en el ordenador con el nombre y el logo del taller (menú de usuario > Instalar app).
- 2026-12-05 · T-0035 · F-PWA · Ajustes > Empresa: el taller puede subir su logo, que aparece en la app y en la TV.
- 2026-12-05 · T-0033 · F-WF · Alertas por tiempo en estado: configura en los ajustes de cada estado cuánto puede estar una OT (p. ej. «Recibida: 3 h»). Al superarlo, la tarjeta se marca, sube al principio de su columna y aparece en Inicio.
- 2026-12-05 · T-0032 · F-VOICE · Asistente de voz: si dictas una cita para un día sin decir la hora («cita el viernes»), la crea de día sin hora; puedes elegir un hueco desde la tarjeta o pasarla a una hora diciendo «pásala a las 10».
- 2026-12-05 · T-0031 · F-APPT · Citas de día sin hora: si el cliente no sabe la hora, crea la cita solo para el día. Sale en la franja «Día» del calendario, cuenta en la carga del día y se le puede poner hora arrastrándola o desde su ficha.
- 2026-12-04 · T-0029 · F-VEH · El vehículo temporal admite marca y modelo opcionales además de la matrícula, en órdenes y citas; el asistente de voz los rellena si los dices.

### Mejoras
- 2026-12-05 · T-0027 · F-VOICE · El asistente de voz marca en tu frase los datos que ha entendido (matrícula, día, trabajo, cantidad…) y puedes cambiar cada uno con un toque.
- 2026-12-05 · T-0027 · F-VOICE · Al parar el dictado del navegador, el asistente interpreta la orden sin pulsar nada más.

### Correcciones
- 2026-12-06 · T-0039 · F-PWA · En las instalaciones en red local con IP fija, la app no abría por HTTPS.

### Seguridad
- 2026-12-06 · T-0039 · F-PWA · Dependencias del servidor actualizadas y subida del logo más protegida frente a abusos.

### Interno
- 2026-12-06 · — · — · Variables de los avisos push documentadas en `.env.prod.example`.
- 2026-12-06 · T-0039 · F-PWA · Interno: revisión de seguridad y prueba en dispositivos de la app instalable.
- 2026-12-06 · T-0037 · F-PWA · Interno: avisos push en el servidor (asistente por aprobar, asignaciones al mecánico y alerta de tiempo en estado).
- 2026-12-06 · T-0036 · F-PWA · Cabeceras de caché del front (sw.js, index.html y offline.html sin caché; /assets inmutable y 404 si no existe) y cámara permitida en el proxy.
- 2026-12-05 · T-0034 · F-PWA · Diseño de la app instalable (PWA) por taller, con logo y avisos push (spec de E-04 y ADR 0008).
- 2026-12-05 · T-0027 · F-VOICE · El asistente de voz devuelve los datos extraídos de la frase con su posición (base de los badges editables).
- 2026-12-05 · T-0031 · F-APPT · Tests unitarios del frontend con Vitest.
- 2026-12-05 · T-0030 · F-APPT · Las citas pueden guardarse para un día sin hora (API y capacidad).

## v0.4.1 · 2026-12-04

### Mejoras
- 2026-12-04 · T-0028 · F-VOICE · Si la IA no puede estimar el tiempo de un trabajo, el asistente pone 1 h y deja crear la cita.
- 2026-12-04 · T-0028 · F-VOICE · Al confirmar, el panel del asistente se cierra y un aviso en verde confirma lo que se ha hecho.

### Correcciones
- 2026-12-04 · T-0028 · F-VOICE · El asistente reintenta cuando la IA está saturada y, si sigue sin responder, lo dice claramente.
- 2026-12-04 · T-0028 · F-VOICE · En el móvil ya se ve la tarjeta entera del asistente; los botones no tapan «Editar datos».

## v0.4.0 · 2026-12-04

### Novedades
- 2026-12-03 · T-0025 · F-VOICE · El asistente de voz crea, mueve, anula y reactiva citas, añade trabajos y asigna mecánico; y todas sus tarjetas se pueden corregir sin volver a hablar.
- 2026-12-02 · T-0022 · F-CFG · Tarifa de mano de obra por defecto del taller en Ajustes > Empresa; rellena la tarifa al añadir mano de obra.
- 2026-12-02 · T-0022 · F-VOICE · El asistente de voz crea órdenes sin vehículo dado de alta (matrícula y contacto temporales) y sin trabajos, calcula el importe de la mano de obra, permite buscar la orden y el vehículo y pregunta a qué trabajo va el material.
- 2026-12-02 · T-0019b · F-VOICE · El asistente de voz apunta mano de obra y material y crea órdenes de trabajo; lo que dicta quien no es administrador queda en la nueva sección «Asistente» para que un administrador lo corrija, apruebe o rechace.
- 2026-12-02 · T-0019a · F-VOICE · El asistente de voz permite fichar y parar hablando o escribiendo, desde el micrófono de la barra inferior (móvil) o del menú lateral (escritorio); en producción necesita HTTPS.

### Mejoras
- 2026-12-04 · T-0020 · F-VOICE · Asistente: entiende matrículas dictadas como "un 234 BCD".
- 2026-12-04 · T-0020 · F-VOICE · Asistente: las OT creadas por voz con matrícula o contacto temporales lo indican en sus notas.
- 2026-12-03 · T-0024 · F-VOICE · El asistente de voz acepta matrículas sin el formato español habitual (extranjeras o antiguas) como matrícula temporal al crear una orden, igual que el formulario manual, y avisa para que se compruebe.

### Correcciones
- 2026-12-02 · T-0022 · F-VOICE · El asistente de voz guardaba el material en la unidad del catálogo en vez de la dictada («500 ml» salía como 500 L); ahora convierte la cantidad (0,5 L) o avisa si no se puede.

### Seguridad
- 2026-12-04 · T-0020 · F-VOICE · Las llamadas a la IA ya no siguen redirecciones, y los ajustes ya no devuelven las claves cifradas.
- 2026-12-04 · T-0020 · F-VOICE · Límite de búsquedas en el asistente.
- 2026-12-03 · T-0021 · F-CFG · La app del taller funciona con HTTPS (conexión cifrada); necesario para el asistente de voz.

### Interno
- 2026-12-04 · T-0020 · F-VOICE · Revisión de seguridad y regresión del asistente de voz.
- 2026-12-03 · T-0021 · F-CFG · Proxy Caddy con modos de TLS por entorno, cabeceras de seguridad, CORS estricto en producción y guía de paso a HTTPS (`deployment-vps.md` §10).
- 2026-12-03 · T-0024 · F-VOICE · El asistente de voz mueve, anula, reactiva y asigna mecánico o trabajos a citas en el backend (sin pantalla todavía).
- 2026-12-03 · T-0023 · F-VOICE · El asistente de voz crea citas en el backend (sin pantalla todavía): fechas habladas calculadas por el backend, nombre y teléfono protegidos antes de la IA, minutos dictados o estimados y huecos de la capacidad; crear OT por voz admite el contacto dictado.
- 2026-12-01 · T-0018b · F-VOICE · Asistente de voz: voz a texto en la nube (Groq, OpenAI, Gemini), interpretación con la IA del taller sin datos personales, y mano de obra, material y crear OT con aprobación del ADMIN (todavía sin interfaz). Nueva feature de plan `voiceAi` en la plataforma.
- 2026-12-01 · T-0018a · F-VOICE · Núcleo del asistente de voz (fichajes por texto), sin interfaz todavía.
- 2026-12-01 · T-0017 · F-VOICE · Diseño del asistente de voz: spec, ADR 0005 y decisiones D-092 a D-103.
- 2026-12-01 · T-0007 · F-PLATFORM · Las releases se publican por tag con imágenes firmadas y un manifiesto de versión (cadena de releases).
- 2026-11-28 · T-0006 · F-PLATFORM · La plataforma ya gestiona planes y features por taller o instancia y las firma en el estado deseado.
- 2026-11-27 · T-0013 · F-PLATFORM · El panel muestra el estado de cada instancia, sus alertas y sus talleres por asignar, y permite rotar y revocar claves.
- 2026-11-26 · T-0012 · F-PLATFORM · La plataforma ya acepta el registro y el latido de las instalaciones, con estado deseado firmado.
- 2026-11-26 · T-0005 · F-PLATFORM · La plataforma ya gestiona clientes, instancias y talleres con sus estados y secretos de alta.
- 2026-11-26 · T-0004 · F-PLATFORM · Esqueleto de la plataforma de gestión: acceso del equipo con verificación en dos pasos y auditoría.
- 2026-11-26 · T-0003 · F-PLATFORM · Diseño de la plataforma de gestión y de las actualizaciones (ADR 0004).

## v0.3.3 · 2026-12-04

### Correcciones
- 2026-12-04 · T-0011 · — · El taller ya no se queda sin pantalla si alguien abre una dirección mal formada.

### Interno
- 2026-12-04 · T-0011 · — · Test de regresión del servidor del front del taller (`pnpm test`, SEC-22).

## v0.3.2 · 2026-11-25

### Correcciones
- 2026-11-25 · T-0002 · F-PLATE · La búsqueda automática de matrícula vuelve a funcionar en producción: la clave del proveedor se configura en el entorno del servidor.

### Interno
- 2026-11-25 · T-0002 · F-PLATE · La clave de la API de matrículas sale del docker-compose y se lee del entorno (SEC-13).

## v0.3.1 · 2026-11-25

### Seguridad
- 2026-11-25 · T-0001 · F-AUTH · El registro público de talleres queda desactivado; las altas las hace el proveedor.

### Interno
- 2026-11-25 · T-0001 · F-SAAS · Scripts de alta de talleres y de features por tenant; se retira el endpoint /admin y se añaden tests de aislamiento entre tenants.
- 2026-11-24 · T-0000 · — · Sistema de desarrollo multiagente: documentación del proyecto, agentes, flujo de tareas y ramas, registro de decisiones y este changelog.

## v0.3.0 · 2026-11-17

### Novedades
- 2026-11-17 · — · F-MAINT · Borrado forzado de órdenes de trabajo y documentos, con aviso de lo que se va a borrar, y limpieza de datos.
- 2026-11-17 · — · F-APPT · Se pueden borrar las citas anuladas.

## v0.2.0 · 2026-11-17

### Novedades
- 2026-11-17 · — · F-PLAN · Planificación del taller por mecánico y elevador, con vista Hoy y organizador.
- 2026-11-17 · — · F-AGENDA · Agenda con citas y eventos internos.
- 2026-11-17 · — · F-TV · Modo TV para las pantallas del taller.

### Mejoras
- 2026-11-17 · — · F-WF · Rediseño del tablero de órdenes de trabajo y de su ciclo de vida.
