# Registro de cambios — VISURA TANQUES (control-de-tanques)

Versiones publicadas desde GitHub `main`. Los paquetes sellados no se modifican; cada cambio va en una versión nueva.
Las versiones 0.10.6 y 0.10.7 no se usan aquí: la línea 315 ya las empleó para sus paquetes (0.10.6 «retorno», 0.10.7-RC1), y se saltan para que no haya dos versiones con el mismo número.

## 0.10.22 — 30/12/2026 · línea 300 TANQUES

Petición de Jose (30/12): arreglar que, al pulsar «Finalizar visita» mientras la app sincroniza, la pantalla siga en «Descarga en curso».

- La sincronización ya no cambia los datos de la pantalla si hay un guardado esperando a que termine; los del servidor entran en la siguiente (1 segundo después).
- Vale también para «Registrar descarga» y el resto de guardados. Los datos ya se guardaban bien: solo fallaba lo que se veía.
- Sin cambios en la base de datos. Prueba nueva con cobertura lenta en `tests/browser-repartidor-cargas.cjs`.

## 0.10.21 — 28/12/2026 · línea 300 TANQUES

Petición de Jose (28/12): «Este informe tiene demasiada información. Quiero lo mínimo, solo cargado y descargado».

### Informe diario en PDF
- **General:** por vehículo, cargas (tanque y litros) y descargas (cliente y litros), con su total; al final, total cargado y total descargado.
- **Solo cargas:** tanque, litros, merma y acumulado; al final, total cargado, merma y lo sacado de la cisterna desde la nodriza.
- **Solo descargas:** cliente y litros, con sus totales.
- Fuera del papel: hora, operario, referencias, estado, diferencia cargas − descargas, número de movimientos, resúmenes por vehículo y notas fijas del pie. Los datos siguen en el servidor.
- Siguen marcadas, solo cuando las hay: descargas corregidas o anuladas, operaciones sin sincronizar (*) y el aviso PROVISIONAL.
- El informe del 28/12 cabe en una página.

## 0.10.20 — 28/12/2026 · línea 300 TANQUES

Petición de Jose (28/12): quitar de la previsión las entregas que ya están guardadas.

- En Planificación y en la planificación recibida por Reparto, las entregas descargadas salen de la lista, de los contadores de cada día y de los totales, que ahora son solo lo pendiente. Quedan plegadas en «Hechas (n)».
- No se borra ningún dato. Si se anula la descarga, la entrega vuelve a pendientes.
- Volver a planificar el mismo día a un cliente ya atendido crea otra entrega; no cambia la ya hecha.

## 0.10.19 — 28/12/2026 · línea 300 TANQUES

Petición de Jose (28/12): en Planificación, al pulsar un cliente del día, poder generar su descarga.

- Cada entrega del día se puede pulsar (o «Generar descarga»): se escriben los litros en el tanque del camión del que han salido (uno o varios) y se guarda la visita ya cerrada, unida a la entrega prevista. En la furgoneta, un solo campo.
- Las entregas atendidas, por Operaciones o por el repartidor, muestran litros, día y tanque, y ya no se pueden editar, quitar ni repetir.
- En entregas de días anteriores se elige el día previsto o hoy. Comprueba litros disponibles y avisa si el cliente ya tiene descarga ese día.
- Sin cambios en la base de datos.

## 0.10.18 — 24/12/2026 · línea 300 TANQUES

Petición de Jose (24/12): en las descargas se controlan solo los litros de cada cliente, sin indicar en qué tanque del cliente se descarga.

### Descargas sin tanque del cliente
- Desaparece el tanque del cliente al registrar y al corregir una descarga, en «Dictar operaciones» y en el PDF. Si se dicta «depósito 2 del cliente», se ignora y se avisa.
- El tanque de origen del camión se mantiene, porque da las existencias para rellenar. En la furgoneta, con un solo tanque, no se elige.
- Se puede iniciar una descarga aunque la ficha del cliente no tenga indicados sus depósitos.
- Las descargas ya guardadas conservan el dato en el registro; las nuevas no llevan `dest` ni `customerTanks`. Sin cambios en la base de datos.

## 0.10.17 — 24/12/2026 · línea 300 TANQUES

Petición de Jose (24/12): en el informe de cargas, llevar la suma de lo cargado hasta ese momento, contando hacia delante desde la nodriza nueva.

### Acumulado de cargas desde la nodriza
- En las tablas de cargas del PDF hay una columna **Acumulado**: litros sacados de la cisterna (camión y furgoneta juntos) desde la última nodriza, incluida esa carga.
- En el resumen general del PDF y en la pantalla de Informes: «Sacado de la cisterna desde la nodriza del dd/mm/aaaa (N cargas)».
- Nodriza nueva = ajuste de existencias en el que la cisterna sube 5.000 L o más (o que lleve `nodriza: true`). Las correcciones pequeñas, como confirmar la cifra provisional de 25.000 L, no reinician la cuenta.
- El acumulado cuenta siempre los dos vehículos, aunque el informe esté filtrado por vehículo u operario.
- Solo lectura: no cambia movimientos, saldos ni base de datos.

### Pruebas
- `tests/report.test.js`: acumulado con la nodriza del 24/12 (960, 1.920, 2.900 L), corrección pequeña que no reinicia, filtro de vehículo y PDF.

## 0.10.16 — 21/12/2026 · línea 300 TANQUES

- Petición de Jose (21/12): el logo de VISURA de la cabecera vuelve al inicio desde cualquier pantalla. Una descarga abierta o un dictado a medias se conservan.

## 0.10.15 — 21/12/2026 · línea 300 TANQUES

Petición de Jose (21/12): introducir cargas y descargas hablando.

### Dictar operaciones
- Nueva pantalla desde Inicio, Carga y Descarga. Se dicta con el micrófono del teclado del móvil (la aplicación no usa micrófono propio ni servicios externos).
- Separa las operaciones, busca el cliente en el catálogo y muestra todo para revisarlo. Nada se guarda sin pulsar «Guardar todo»; se guardan todas o ninguna.
- Lo que falta o no cuadra impide guardar; los nombres dudosos, decimales perdidos y posibles duplicadas hay que confirmarlos.
- Si Operaciones corrige un cliente, el nombre oído se guarda en su ficha (`dictado`) y vale para todos los móviles.
- Solo para operaciones de hoy. Sin cambios en la base de datos.
- `TankCloud.commit`: guardado atómico de varias operaciones sobre el estado ya sincronizado.

## 0.10.14 — 21/12/2026 · línea 300 TANQUES

Petición de Jose (21/12): informe con los consumos de cada cliente.

### Consumo por cliente
- Nueva vista en **Informes**, solo para Operaciones: litros, número de entregas y última entrega de cada cliente entre dos fechas, de mayor a menor, con el detalle de sus entregas.
- PDF con la tabla por cliente y el detalle.
- Solo cuenta descargas finalizadas y registradas en la aplicación; no incluye las anuladas.
- El informe diario y los de los operarios no cambian. Sin cambios en la base de datos.

## 0.10.13 — 21/12/2026 · línea 300 TANQUES

Petición de Jose (21/12): control de descargas duplicadas, con tolerancia en los litros (224,90 y 225 son la misma).

### Aviso de descargas duplicadas
- Al iniciar una descarga, avisa si el cliente ya tiene otra ese día. Al registrar los litros, avisa de posible duplicada si el total coincide con un margen de 5 L.
- Son avisos, no bloqueos: puede haber dos entregas reales al mismo cliente el mismo día.
- Operaciones ve en Informes las posibles duplicadas del día elegido, entre todos los usuarios y vehículos.
- Límite: cada repartidor solo ve sus propias visitas, así que en su móvil no se le avisa de lo que haya apuntado otro. Esas parejas salen en Informes.
- Sin cambios en la base de datos ni en los litros guardados.

## 0.10.12 — 21/12/2026 · línea 300 TANQUES

Petición de Jose (21/12): Nacho es repartidor y también realiza cargas; Iván solo reparte.

### Permiso «repartidor que también hace cargas»
- Nueva marca por usuario (`tanques_members.can_load`), desactivada por defecto. Se cambia en Más → Gestionar accesos.
- Con la marca, el repartidor ve **Carga** además de Descarga, y su informe incluye sus cargas y sus descargas.
- No da acceso a ajustar existencias, planificación, clientes ni accesos. El servidor lo comprueba siempre.
- Los demás repartidores, Almacén y Operaciones no cambian.
- Base de datos: `database/repartidor-con-cargas.sql` (aplicar antes de publicar).

### Pruebas
- `tests/sync-core.test.js`, `tests/role-rules.test.js`, `tests/report.test.js` y `tests/browser-repartidor-cargas.cjs`.

## 0.10.11 — 21/12/2026 · línea 300 TANQUES

Petición de Jose (21/12): planificar la semana con los clientes del catálogo, que la app tenía bloqueados como «R2 pendientes de validación».

### Planificación
- Los clientes del catálogo se pueden elegir, guardar y editar. Sin sesión, también exportar a Excel (con sesión, la planificación se sincroniza y los botones de Excel siguen ocultos).
- Las entregas planificadas en la app salen en **Descarga** con nombre, población y litros (antes no guardaban esos datos para el repartidor).
- «Iniciar descarga» en una entrega planificada pide confirmar el establecimiento y sus depósitos, y usa los depósitos de la ficha del cliente.
- Siguen bloqueados los mapas y la navegación de estos clientes: faltan direcciones comprobadas. En el Excel van en blanco.
- Sin cambios en base de datos, saldos ni sincronización.

### Pruebas
- `tests/browser-planificacion.cjs`: planificar un cliente del catálogo, verlo en otro dispositivo e iniciar y finalizar su descarga.

## 0.10.10 — 21/12/2026 · línea 300 TANQUES

Petición de Jose (21/12): poder sacar un PDF solo con las cargas y otro solo con las descargas.

### Informes de Operaciones
- Debajo de «PDF completo (cargas y descargas)» hay dos botones nuevos: **PDF solo cargas** y **PDF solo descargas**.
- Respetan la fecha y los filtros de operario y vehículo elegidos.
- El PDF de cargas solo lleva cargas y merma; el de descargas solo descargas (con su estado Corregida/Anulada). Ninguno de los dos muestra la diferencia cargas − descargas.
- Nombres de archivo: `VISURA_TANQUES_CARGAS_<fecha>[_VEHÍCULO].pdf` y `VISURA_TANQUES_DESCARGAS_<fecha>[_VEHÍCULO].pdf`. El completo mantiene `VISURA_TANQUES_MOVIMIENTOS_…`.
- Los informes de los operarios de Almacén y Reparto no cambian (ya eran solo de cargas o solo de descargas).
- Solo lectura: no toca movimientos, saldos, base de datos ni sincronización.

### Pruebas
- `tests/report.test.js`: nueva prueba de los PDF separados (contenido, totales, nombres de archivo, informe vacío y operarios sin cambios).

## 0.10.9 — 18/11/2026 · línea 300 TANQUES · PROBADO LAB

Corrección de uso diario (decisión de 000, CP014: en esta app solo correcciones; las funciones nuevas van a TANQUES 4.0).

### Instalación ligera
- La descarga inicial al instalar o actualizar pasa de **8,0 MB a 1,5 MB**.
- Mismas imágenes, nombres, formatos y proporciones, ajustadas a la resolución que se ve en el móvil:
  - Cabeceras de Cargas y Descargas: 2172×724 → 1200×400 (de 2,4 MB a 0,24 MB cada una).
  - Logo: 1254 → 600 px (de 1,4 MB a 0,12 MB).
  - Icono 512×512: misma medida, de 402 a 124 KB.
  - Imágenes de referencia: 1536 → 768 px de ancho (de ~0,4 MB a ~0,07 MB).
- Antes, si fallaba una sola de esas descargas grandes, la app no quedaba instalada para usarse sin conexión.

### Sin textos de demostración con sesión iniciada
- Nueva carga, Planificación e Historial de Reparto muestran textos de producción con sesión iniciada. Sin sesión (modo demostración) conservan sus avisos de demostración.
- «Visita ficticia guardada» pasa a «Visita guardada».
- Inicio: «saldos ficticios anteriores» pasa a «saldos locales anteriores».
- Selector de perfil (lectores de pantalla) y descripción de la página sin «demostración» ni «prototipo».
- Sin cambios en los nombres de archivos Excel ni en la base local (`cdt_demo_v1`): cambiarlos rompería el intercambio o los datos guardados.

### Pruebas
- Nueva `tests/precarga.test.js`: archivos presentes, total < 1,5 MB, ninguna imagen > 300 KB, proporciones y tamaño útil.
- Nueva `tests/browser-sin-demo.cjs`: recorre con sesión iniciada todas las pantallas de Operaciones, Almacén y Reparto buscando textos de demostración.

## 0.10.8 — 18/11/2026 · línea 300 TANQUES · PROBADO LAB

### Perfil «Operaciones»
- El perfil Gerencia se muestra como **Operaciones** en pantallas, avisos, diálogos y PDF.
- El rol interno sigue siendo `gerencia` en IndexedDB, Supabase, `cloud-sync.js` y `sync-core.js`.
- Una única fuente de etiquetas en `role-rules.js` (`ROLE_LABELS`, `roleLabel`, `relabel`).
- En «Gestionar accesos» se sigue guardando `gerencia` aunque se lea «Operaciones».

### Operaciones: Carga y Descarga completas
- Operaciones puede cargar y descargar desde su propio perfil, y lo que registra se sincroniza (antes se quedaba solo en el móvil).
- La descarga en curso es siempre la propia: Operaciones ya no hereda ni continúa la visita abierta de otro conductor, y solo reabre sus propias visitas.
- Carga y Descarga vuelven a verse en el menú de Operaciones con sesión iniciada.
- Accesos «Nueva carga» y «Nueva descarga» en Inicio.

### Informe PDF diario por vehículo
- Con el filtro de vehículo, el PDF se llama `VISURA_TANQUES_MOVIMIENTOS_AAAA-MM-DD_CAMION.pdf` o `_FURGONETA.pdf`.

### Pruebas
- Nuevas: `tests/browser-operaciones-carga-descarga.cjs`, más pruebas unitarias de sincronización, reglas y PDF.
- Corregidas esperas asíncronas en `browser-fase-a.cjs`, `browser.cjs` y `browser-carga-visita.cjs`.

### Incluido de la integración anterior (PR #15)
- «Finaliza primero la visita en curso» solo bloquea «Nueva carga» al perfil Reparto y solo en su propio vehículo.

## 0.10.5 y anteriores
Sin registro de cambios en el repositorio; ver `version.json` y el historial de Git.
