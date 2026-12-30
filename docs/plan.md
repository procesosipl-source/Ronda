# Ronda — Plan de trabajo semanal

> Creado el 25 de noviembre de 2026. Se revisa cada viernes.
> Primer cliente previsto: **Clínica Di Ferro**, la institución que usa la app AppSheet principal. Interna pacientes.
> Orden de los módulos: **Agenda → Historia clínica → Coberturas → Internación** ([ADR 0004](decisiones/0004-orden-de-construccion-para-di-ferro.md)).

## Plan acelerado: todo construido el 31/12/2026

> Decidido el 23/12/2026. Reemplaza las fechas de los hitos de abajo. Los números de semana siguen siendo el nombre de cada ítem.

**Objetivo:** el 31/12/2026, todos los módulos construidos y probados (ítems 19 a 28 y 33 a 40) y la producción técnica lista (29 y 30: producción, backups, 2FA). Lo que depende de Di Ferro y de la consulta legal pasa a enero: 31 alta de Di Ferro, 32 capacitación, 41 pruebas con enfermería y 42 uso en paralelo.

**Lo que no se negocia por apurarse:** cada ítem cierra con migración, RLS, tests pgTAP de aislamiento, Vitest, typecheck, ADR, registro y push. Si un día se atrasa, lo que pasa a enero es lo último (38 a 40); medicación no se achica.

| Día | Ítems | Necesita de Lucas |
|---|---|---|
| Mié 23/12 | 19 Documentos · 20 Grupos | — |
| Jue 24/12 (corto) | 21 PDF de la HC · 22 Prestaciones y tarifario | — |
| Vie 25/12 | Feriado | — |
| Sáb 26/12 | 23 Reglas de cobertura · 24 Autorizaciones · 25 Tablero de autorizaciones | — |
| Dom 27/12 | 26 Prefacturación y exportación · 27 Cierre de período | — |
| Lun 28/12 | 28 Importador (con un archivo de ejemplo ficticio propio) · 33 Camas · 34 Ingreso a internación | — |
| Mar 29/12 | 35 Prórrogas y egreso · 36 Esquema de medicación versionado · 37 Horarios de toma | — |
| Mié 30/12 | 38 Ronda de administración · 39 Hora real y corrección · 40 Controles de enfermería (los tres adelantados al 29/12) | — |
| Jue 31/12 (corto) | 29 Producción preparada (instructivo, backup y restauración probados sobre una copia de desarrollo) · 30 2FA y sesiones · cerrar el pendiente del ADR 0016 · documentación al día | Mail con el dominio de IPL, si se quiere antes de enero |

**Supabase Pro y Vercel Pro (decidido el 29/12/2026):** Lucas los contrata cuando la app esté lista para usarse con pacientes, no antes. El 31/12 la producción queda preparada para encenderla en alrededor de una hora: instructivo, migraciones verificadas y backup y restauración probados sobre una copia de desarrollo.

## Supuestos (plan original del 25/11/2026)

- **Dedicación:** 2 horas por día hábil, unas **10 horas por semana**, una persona trabajando con Claude Code.
- **Cada semana termina con algo que se puede mostrar** ("Demo del viernes"). Si una semana no llega, la demo se achica, pero no se saltea. Se termina lo empezado antes de abrir algo nuevo.
- **Pausa de fin de año:** se cuentan 2 semanas sin avance entre diciembre y enero.
- **Margen:** las fechas de los hitos ya llevan un 20 % extra para imprevistos. Las semanas de la tabla no.
- La semana 1 empieza el **lunes 30 de noviembre de 2026**.

## Cómo se trabaja cada semana

1. **Lunes:** se elige la tarea de la semana de esta lista y se arma el plan corto con Claude.
2. **Martes a jueves:** se construye, con tests.
3. **Viernes:** se prueba la demo, se hace el commit y el push, y se marca la semana en esta lista. Si algo se corrió, se ajustan las semanas siguientes.

Regla práctica: **ninguna sesión termina sin push.** El código que queda solo en la computadora no existe.

## Semana 0 — Ordenar (esta semana)

- [x] Subir a GitHub todo lo pendiente. La carpeta de trabajo es `C:\Proyectos\IPL\Ronda`; la del Escritorio quedó vieja y se puede borrar.
- [x] Decidir el orden de los módulos (ADR 0004).
- [x] Confirmar si Di Ferro interna pacientes: sí.
- [ ] Reactivar `ronda-dev` en Supabase.

## Fase A — Fundaciones (semanas 1 a 5)

| Sem. | Qué se construye | Demo del viernes |
|---|---|---|
| 1 | El esqueleto ya está hecho (19/10/2026). Falta conectarlo: Docker Desktop, vincular la Supabase CLI a `ronda-dev`, importar el repo en Vercel con sus variables, y pantalla de ingreso con el logo | Un link en internet que abre la pantalla de ingreso de Ronda |
| 2 | Inicio de sesión real: entrar, salir y recuperar la contraseña | Entrar con un usuario de prueba y salir |
| 3 | Instituciones, sedes, membresías y roles en la base, con RLS, tests de aislamiento y dos instituciones ficticias | Un usuario de la institución A no ve nada de la B (tests en verde) |
| 4 | Auditoría (`audit_log`), elegir institución al entrar, menú según el rol | Entrar como Recepción y como Dirección: cada uno ve su menú, y Auditoría muestra los ingresos |
| 5 | Menú en tres bloques, versión para celular, invitar usuarios y asignarles un rol. Módulos activables por institución (ADR 0003) | Dirección invita a una persona nueva y le da un rol desde el celular |

## Fase B — Datos maestros (semanas 6 a 9)

| Sem. | Qué se construye | Demo del viernes |
|---|---|---|
| 6 | Pacientes: alta, listado y búsqueda. DNI único por institución | Dar de alta pacientes ficticios y encontrarlos |
| 7 | Ficha del paciente: datos personales, estados con historial y motivo, referentes | Pasar un paciente de Admisión a En tratamiento y ver el historial |
| 8 | Obras sociales (catálogo) y cobertura del paciente con número de afiliado | Cargar la cobertura de un paciente desde la lista de obras sociales |
| 9 | Profesionales: disciplina, matrícula, horarios. Equipo tratante con vigencia | Asignar profesionales a un paciente |

**Hito 1 (fines de febrero de 2027):** Ronda real con usuarios, roles, pacientes y profesionales. Ya se puede mostrar a Di Ferro funcionando, aunque todavía no reemplace nada.

## Fase C — Módulos (semanas 10 a 28)

### Agenda y turnos (semanas 10 a 15)

| Sem. | Qué se construye | Demo del viernes |
|---|---|---|
| 10 | Disponibilidad calculada desde los horarios del profesional | La agenda semanal armada sola |
| 11 | Nuevo turno y turnos recurrentes | Dar un turno semanal por tres meses |
| 12 | Bloqueos, feriados, cancelar y reprogramar | Bloquear un día y ver qué turnos quedan afectados |
| 13 | Panel del día de recepción (pantalla de `docs/pantallas/`) | Marcar llegada → Hacer pasar → Finalizar |
| 14 | Mi día y Sala de espera en el celular | Lo mismo desde el teléfono |
| 15 | Asistencia y ausentes, ajustes con usuarios | Registrar un ausente y verlo en la ficha |

### Registro clínico e historia clínica (semanas 16 a 21)

| Sem. | Qué se construye | Demo del viernes |
|---|---|---|
| 16 | Evolución en borrador y firma (función en la base, trigger que impide modificarla) | Firmar una evolución e intentar editarla |
| 17 | Adendas y quién ve la HC según el equipo tratante | Un profesional fuera del equipo no puede abrir la HC |
| 18 | Historia clínica cronológica y auditoría de lectura | Abrir una HC y verlo en Auditoría |
| 19 | Documentos: subir, ver y anular (almacenamiento privado) | Subir una foto desde el celular a la ficha |
| 20 | Actividades grupales y encuentros con asistencia | Cargar un encuentro grupal y ver las evoluciones |
| 21 | Exportar la HC a PDF con fecha y huella | Bajar el PDF de una HC |

### Coberturas y prefacturación (semanas 22 a 28)

| Sem. | Qué se construye | Demo del viernes |
|---|---|---|
| 22 | Prestaciones y tarifario con vigencias | Cambiar un precio desde una fecha y ver el historial |
| 23 | Reglas de cobertura ordenadas, con "No definido" | Ver qué prestación le toca a cada paciente |
| 24 | Autorizaciones: pedido, estados y vencimientos | Llevar una autorización de Solicitada a Autorizada |
| 25 | Tablero de autorizaciones mes por mes y alertas | El tablero con meses pasados y "A pedir" |
| 26 | Prefacturación del mes y exportación | La prefacturación de un mes, bajada a Excel |
| 27 | Cierre de período (bloquea con "No definido", queda la foto) | Cerrar un mes e intentar modificarlo |
| 28 | Importador de pacientes y autorizaciones, con reporte de conflictos | Importar un archivo de ejemplo ficticio y ver los errores |

## Fase D — Salida a producción (semanas 29 a 32)

| Sem. | Qué se construye | Demo del viernes |
|---|---|---|
| 29 | Entorno de producción, backups y prueba de restauración | Restaurar un backup en una copia |
| 30 | 2FA para Dirección y Administración, vencimiento de sesiones | Entrar con doble factor |
| 31 | Alta de Di Ferro: configuración, catálogos, importación en producción | Di Ferro configurada con sus datos |
| 32 | Capacitación y uso en paralelo con AppSheet | Primer día de uso real |

**Hito 2 (septiembre de 2027 aprox.):** agenda, historia clínica y coberturas en uso en Di Ferro. Internación, enfermería y medicación siguen en AppSheet.

Se puede poner la agenda en uso real antes, hacia **mayo de 2027**, adelantando lo mínimo de esta fase (producción y backups).

## Fase E — Internación, enfermería y medicación (semanas 33 a 42)

| Sem. | Qué se construye | Demo del viernes |
|---|---|---|
| 33 | Habitaciones y camas | El mapa de camas con ocupación |
| 34 | Ingreso a internación (asignar cama, días autorizados) | Internar a un paciente ficticio |
| 35 | Prórrogas y egreso | Pedir una prórroga y dar el alta |
| 36 | Esquema de medicación versionado (lo indica psiquiatría) | Cambiar una dosis y ver la versión anterior |
| 37 | Horarios de toma como filas, tomas a demanda | Un esquema con horarios fuera de los habituales |
| 38 | Ronda de administración en el celular (función en la base) | Registrar una toma desde el teléfono |
| 39 | Hora real de la toma y corrección con registro anterior visible | Corregir una hora y ver el historial |
| 40 | Controles de enfermería | Cargar signos vitales en el celular |
| 41 | Pruebas con enfermería de Di Ferro (datos ficticios) | Ajustes según lo que digan |
| 42 | Puesta en producción y uso en paralelo | Primera guardia usando Ronda |

Medicación se construye con cuidado, no rápido (riesgo clínico).

**Hito 3 (diciembre de 2027 aprox.):** Di Ferro operando completa en Ronda y AppSheet retirado, con los históricos en solo lectura.

## En paralelo, sin horas de desarrollo

- **Consulta legal** (HC digital, firma de evoluciones, datos alojados en Brasil, AAIP). Conviene empezarla en diciembre: puede frenar el Hito 2 aunque el código esté listo.
- Relevar con Di Ferro qué usan hoy, qué les molesta y qué no quieren perder.
- Pedirles un ejemplo de los archivos que usan, armado con **datos inventados** (regla 8), para diseñar el importador.

## Registro semanal

| Sem. | Fecha | Hecho | Pendiente / notas |
|---|---|---|---|
| 0 | 25/11/2026 | Plan creado. Se detectó que el esqueleto ya estaba hecho en `C:\Proyectos\IPL\Ronda`. Orden de módulos decidido (ADR 0004) | — |
| 1 | 25/11/2026 | `ronda-dev` reactivado, `.env.local`, publicado en Vercel (https://ronda-liart.vercel.app), pantalla de ingreso | Vincular la Supabase CLI (falta permiso de la cuenta personal en la organización). Docker: reinstalar como "All-users" |
| 2 | 25/11/2026 | Ingreso real, inicio protegido con Salir, recuperar contraseña, contraseña nueva de 10 caracteres o más | En el panel de Supabase: apagar el registro libre, largo mínimo 10, direcciones permitidas, usuario de prueba. Probar en el celular. Vercel Hobby no es para uso comercial: pasar a Pro antes de la Fase D |
| 3 | 26/11/2026 | Docker y Supabase local funcionando. Migración con instituciones, sedes, roles (catálogo fijo), perfiles y membresías (varios roles por persona), RLS en todas las tablas, ADR 0005. 30 tests pgTAP de aislamiento en verde. Seed con dos instituciones ficticias. Migración aplicada en `ronda-dev`. Confirmado en el panel: registro libre apagado y contraseña mínima de 10 |
| 4 | 27/11/2026 | `audit_log` de solo inserción (ni un administrador de la base la modifica), catálogo de acciones, `enter_institution` y `leave_institution` en el servidor, ADR 0006. Elegir institución al entrar, menú lateral según el rol (tabla acordada), barra superior con selector de institución, pantalla de Auditoría. 47 tests pgTAP y 39 de Vitest en verde. `npm run dev:local` para probar contra la base local | Los accesos que RLS rechaza no pueden registrarse; se registran en las funciones del servidor (ADR 0006). Íconos del menú y versión para celular: semana 5 | `ronda-dev` no tiene membresías: el usuario de prueba de la semana 2 no ve ninguna institución hasta la semana 5 (invitar usuarios). Los tests pgTAP no corren contra `ronda-dev` con `--linked`; se corren en la base local. Vitest falla si la terminal abre la carpeta como `c:\` en minúscula: correrlo desde `C:\` |
| 5 | 27/11/2026 | Módulos activables (ADR 0003 aceptado): catálogo, requisitos con alternativas, `module_enabled()`, solo IPL los cambia. Invitar usuarios (Edge Function `invite-user`), cambiar roles y dar de baja con motivo, todo en la auditoría; la institución nunca queda sin Dirección. Menú en tres bloques con íconos, versión para celular, Configuración con Usuarios y Módulos. 84 tests pgTAP y 48 de Vitest en verde | Mails de invitación en inglés y con límite de pocos por hora (Supabase por defecto): pasar a un servicio de mails con el dominio de IPL antes de la Fase D. Reinvitar a alguien que no aceptó todavía no reenvía el mail |
| 6 | 30/11/2026 | Pacientes: estados configurables por institución (cinco por defecto), historial de estados de solo inserción, alta con `create_patient` en el servidor (queda en Preadmisión y en la auditoría), documento con tipo y único por institución, nombre elegido y sexo registral opcionales, búsqueda sin acentos por nombre o documento. Pantallas: lista con buscador, alta con aviso de documento repetido y ficha mínima. 110 tests pgTAP y 62 de Vitest | Profesional y Enfermería todavía no ven pacientes: se abre con el equipo tratante (semana 9) y la internación (semana 34). La obra social se suma al alta en la semana 8 |
| 7 | 30/11/2026 | Ficha del paciente: transiciones de estado configurables por institución (las ocho del flujo 02 por defecto), `change_patient_status` con motivo (Dirección y Administración), `update_patient` con auditoría campo por campo (antes y después), domicilio, referentes con un único principal. Ficha con paneles editables e historial de estados. 140 tests pgTAP y 65 de Vitest | Recepción no cambia estados (decidido; flujo 01 corregido). "Profesional a cargo" reemplaza a "Referente" en el equipo tratante (flujo 03). Las consecuencias de cambiar de estado (turnos, prefacturación, internación) se suman con cada módulo |
| 8 | 30/11/2026 | Obras sociales: catálogo propio de cada institución ("Particular" por defecto, código RNOS opcional), sección nueva en el menú para Dirección y Administración. Cobertura del paciente con vigencia e historial, `set_patient_coverage` auditado, número de afiliado obligatorio si la obra social lo pide. El alta ahora pide la cobertura. Panel Cobertura en la ficha. 164 tests pgTAP y 70 de Vitest | Los pacientes cargados antes de esta semana quedan "Sin cobertura cargada" hasta que alguien la complete. Varias coberturas a la vez: se suma si hace falta |
| 9 | 04/12/2026 | Profesionales: disciplinas por institución (cinco por defecto, con su color), matrícula con tipo y número (MN o MP con provincia), usuario vinculado desde la ficha con función auditada. Horarios por día, franja y sede, con vigencia; la base impide superposiciones del mismo profesional aunque sean en sedes distintas. Equipo tratante con un solo Profesional a cargo, auditado, nadie se suma a sí mismo. Profesional ve solo a los pacientes de sus equipos (RLS). Pantallas: lista y ficha del profesional, panel Equipo tratante en la ficha del paciente. ADR 0007. 209 tests pgTAP y 79 de Vitest | Coordinación también arma equipos (flujo 03 actualizado). El catálogo de disciplinas todavía no tiene pantalla: se agregan por migración o desde el editor SQL. Aplicar la migración en `ronda-dev` y probar en el celular. Hito 1 alcanzado en código |
| 10 | 04/12/2026 | Duración de los turnos: de la clínica (45 minutos al empezar, la cambia Dirección en Configuración, auditado) y, opcional, propia de cada profesional. `professional_availability` calcula las franjas en la base desde los horarios vigentes de cada día, sin generar nada de antemano. Agenda semanal: profesional, semana anterior/siguiente, franjas libres por día con sede y color de la disciplina. Dirección, Coordinación, Administración y Recepción ven todas; Profesional, la suya. ADR 0008. 228 tests pgTAP y 85 de Vitest | La migración de la semana 9 (y ahora la de la 10) sigue sin aplicarse en `ronda-dev`: la CLI no se puede conectar después de la reactivación (falla la clave de `supabase_admin`). Todavía no se restan turnos ni bloqueos: semanas 11 y 12 |
| 11 | 04/12/2026 | Tipos de sesión por institución (los siete de Di Ferro por defecto, editables por Dirección, Coordinación y Administración en Configuración). Estados del paciente que permiten turnos (Alta y Baja no). Turnos con la base impidiendo superposiciones del profesional y del paciente; sobreturno marcado con motivo opcional; turnos recurrentes cada 1 o 2 semanas hasta 12 meses, que dan los libres y avisan los ocupados. Dar un turno suma al profesional al equipo tratante (auditado). Agenda: tocar un horario libre para dar turno, "Agendar fuera de horario", turnos dados con paciente y tipo. Ficha del paciente: Próximos turnos. ADR 0009. 261 tests pgTAP y 92 de Vitest | Las migraciones de las semanas 9, 10 y 11 siguen sin aplicarse en `ronda-dev`. Se detectó y corrigió a tiempo que reescribir los estados por defecto borraba las transiciones (lo atrapó el test de la semana 7) |
| 12 | 04/12/2026 | Cancelar con motivo libre y quién canceló (paciente o institución); reprogramar deja el original Reprogramado y vinculado al nuevo. La base solo permite los saltos de estado de los flujos 05 y 06 y no deja cambiar hora ni paciente de un turno. Feriados por institución con los nacionales de la Ley 27.399 precargados (sin no laborables ni puentes) y los propios. Bloqueos de profesional (el propio profesional, solo un rato de un día) y cierres de sede. Bloquear o cargar un feriado no toca turnos: devuelve los afectados. La disponibilidad y los turnos nuevos respetan feriados y bloqueos. Agenda: feriados y bloqueos en la grilla, turnos con detalle, Cancelar y Reprogramar, "Bloquear horario" y marca "Revisar". Configuración: Feriados y Cierres de sede (también Recepción). Ficha del paciente: cancelar o reprogramar sus próximos turnos. ADR 0010. 304 tests pgTAP y 97 de Vitest | Las migraciones de las semanas 9 a 12 siguen sin aplicarse en `ronda-dev`. Los feriados de 2027 se cargaron antes del decreto anual: revisar cuando salga (el 20/11 queda a confirmar). El flujo 07 pedía que el profesional no cargue licencias: se agregó el límite de un día |
| 13 | 04/12/2026 | El turno guarda la hora de cada paso (confirmó y por qué medio, llegó, pasó, terminó, ausente). Una función del servidor por paso, con su permiso y sus reglas: la llegada solo el día del turno y solo desde el mostrador; el ausente, pasada la hora. Deshacer el último paso el mismo día, con motivo (Atendido no). Panel de turnos: inicio de Recepción y Administración, día anterior/siguiente, contadores que filtran, lista agrupada por dónde está el paciente con un botón por fila, espera en vivo, Profesionales hoy y Para resolver hoy, Nuevo turno y Bloquear horario en un modal. ADR 0011. 331 tests pgTAP y 107 de Vitest | Sin etiquetas de autorización ni evoluciones pendientes: llegan con sus módulos. El contador de autorizaciones de la maqueta queda para la semana 24. Migraciones 9 a 13 sin aplicar en `ronda-dev` |
| 14 | 04/12/2026 | Celular: barra fija abajo (inicio del rol, Agenda, Pacientes y Más) y encabezado chico; `docs/diseno.md` actualizado. Mi día: inicio del profesional en celular y PC, con En consulta (Finalizar, Ver ficha), Siguiente (Hacer pasar) y Más tarde con bloqueos. Sala de espera: el Panel de turnos en tarjetas debajo de 900 px, con buscador por nombre o DNI, Esperando/Por llegar/En consulta y Nuevo turno fijo. Cada rol empieza en su pantalla. Capturas revisadas en 390 px y 1440 px. ADR 0012. 331 tests pgTAP y 111 de Vitest | Sin cambios en la base. Evolución y evoluciones pendientes en Mi día llegan con la historia clínica. `ronda-dev` trabado en "Coming up": no se pudo aplicar nada |
| 15 | 09/12/2026 | `ronda-dev-2` reemplaza a `ronda-dev` (trabado): todas las migraciones y el seed aplicados, Vercel apuntando ahí, demo en internet. Cierre del día con `pg_cron` cada 15 minutos: los turnos que nadie marcó pasan a Ausente a nombre del sistema, a la hora de cada institución (23:00 al empezar). "Corregir: sí vino" pasa un ausente a Atendido con motivo, hasta los días que fije la institución (7 al empezar). Dirección cambia hora y plazo en Configuración. Ficha del paciente: bloque Asistencia de los últimos 6 meses con contadores que filtran y porcentaje. Agenda: corregir desde el turno. Seed con turnos pasados. ADR 0013. 367 tests pgTAP y 121 de Vitest | El ausente sin aviso descuenta de la autorización (decidido): se programa con Autorizaciones, como ajuste por obra social. Las pruebas en el celular las hace IPL; los ajustes, cuando lleguen. Se corrigió un error de la semana 10: la validación de la duración rechazaba cualquier número |
| 16 | 09/12/2026 | Evoluciones: borrador (solo lo ve su autor, queda hasta que lo firme o lo descarte), firma en una función del servidor con copia del nombre, disciplina y matrícula del momento y huella SHA-256 del texto. Un trigger impide modificar o borrar una firmada, aunque lo intente la base. Escribe y firma el profesional del equipo tratante vigente; leen el equipo, Dirección y Coordinación; Administración y Recepción, nunca. Evolución con turno (una por profesional) o sin turno. Ficha del paciente: panel Evoluciones a todo el ancho. Mi día: botón Evolución en consulta y aviso "Faltan evoluciones" de los últimos 7 días. Firmar pide confirmación. ADR 0014. 406 tests pgTAP y 126 de Vitest | Leer evoluciones todavía no queda en la auditoría: semana 18. Adendas: semana 17. La firma es electrónica (usuario + huella); el certificado digital queda para la consulta legal |
| 17 | 09/12/2026 | Adendas con borrador y firma, solo del autor de la evolución (aunque haya dejado el equipo tratante), debajo de la original y a la vista. Su huella incluye la de la evolución; un trigger impide tocar una firmada. Quien deja el equipo ve solo las evoluciones que firmó, en "Pacientes que atendiste antes"; su borrador ya no se firma, solo se descarta. Abrir la ficha pasa por una función del servidor: a un profesional ajeno le avisa que no integra el equipo y lo registra como acceso denegado. ADR 0015. 454 tests pgTAP y 128 de Vitest | Leer evoluciones todavía no queda en la auditoría: semana 18. Enfermería (solo internados) llega con Internación |
| 18 | 15/12/2026 | Abrir el panel Historia clínica de un paciente queda en la auditoría como "Vio la historia clínica", con el paciente y si vio todo o solo lo que firmó. Lo registra una función del servidor antes de cargar las evoluciones; no se repite si la misma persona la vuelve a abrir dentro de 30 minutos (configurable por institución). Quien no puede verla queda como acceso denegado, también desde otra institución. La ficha muestra la HC cronológica: evoluciones firmadas por día de sesión, con la franja de su disciplina y sus adendas, y los cambios de estado; borradores aparte, arriba; filtro por disciplina. Auditoría: filtros por persona y por paciente, con el paciente en cada fila; Dirección llega desde la ficha. ADR 0016. 476 tests pgTAP y 138 de Vitest | **Pendiente antes de usar Ronda con pacientes reales:** una lectura por fuera de la pantalla (llamando a la API) no queda registrada (ADR 0016). El rato de 30 minutos todavía no tiene pantalla. Tipos de documento por defecto decididos para la semana 19. Prueban en el celular Lucas y Cristian |
| 19 | 23/12/2026 | Plan acelerado al 31/12 (arriba). Documentos: tipos por institución (cinco por defecto, todos de la HC; los configura Dirección, auditado), subir desde la PC o con una foto del celular a un bucket privado, `register_patient_document` verifica el archivo real y el permiso según el tipo, fecha del papel no futura, anular con motivo (quien lo subió o Dirección). Abrir pasa por `open_patient_document`: registra los de la HC y da un pase de dos minutos, sin el cual el bucket no deja firmar el enlace. Aviso "Hay N documentos de la HC que tu rol no puede ver". Documentos de la HC en la HC cronológica, por la fecha del papel, con filtro. Configuración → Tipos de documento. ADR 0017. 511 tests pgTAP y 147 de Vitest. Probado contra la API de Storage local | Cambio sobre el plan del 15/12: el pase en la base reemplaza a la Edge Function (ADR 0017). Los archivos subidos sin registrar quedan sin poder abrirse; si se acumulan, se limpian con una tarea |
| 20 | 23/12/2026 | Grupos y talleres: actividades con coordinador, día y hora; inscripción con vigencia que suma al coordinador al equipo tratante (auditado; nadie se suma solo); encuentro con "Todos presentes" y corrección individual, tema y observación; la base no deja marcar a alguien no inscripto. Firmar el encuentro crea en la misma transacción una evolución firmada por cada presente (disciplina Grupal) y el encuentro no cambia más. HC: "Encuentro grupal" con su franja. Mi día: "Tus grupos de hoy". Sección Grupos y talleres en el menú (también Administración). ADR 0018. 541 tests pgTAP y 153 de Vitest. Probado contra la API local | El tema y la observación los ven el coordinador, Dirección y Coordinación; otro profesional ve la asistencia de sus pacientes |
| 21 | 23/12/2026 | Exportar la HC a PDF: `start_clinical_record_export` controla el permiso y registra en la auditoría antes de generar, con cuántas evoluciones, adendas y documentos incluye. La Edge Function `export-clinical-record` lee con la sesión de quien pide y arma el PDF cronológico (evoluciones con firma y huella, adendas, encuentros grupales, imágenes adentro y PDF como anexos), lo guarda como foto nueva con su huella en un bucket privado y lo entrega con un enlace de dos minutos. Botón "Bajar PDF" en la HC. Dependencia nueva: `pdf-lib`, solo en la función. ADR 0019. 553 tests pgTAP y 161 de Vitest. Probado en `ronda-dev-2` (PDF revisado) | El entorno local de funciones no baja `pdf-lib` (certificados en Docker): se prueba en `ronda-dev-2`. WebP va como referencia |
| 22 | 23/12/2026 | Prestaciones y tarifario: catálogo de prestaciones por institución (código opcional y unidad), precio por prestación y obra social con vigencia. `set_price` cierra el precio vigente el día anterior; la base impide dos precios a la vez y no deja cambiar ni borrar el historial. `price_on` da el precio de una fecha para la prefacturación. Los mantienen y los ven Dirección y Administración, con el módulo Obras sociales; todo en la auditoría con el antes y el después. Sección nueva "Prestaciones y tarifario": precio de hoy, próximo precio e historial por obra social. ADR 0020. 573 tests pgTAP y 168 de Vitest | Adelantado: estaba previsto para el 24/12. El tarifario quedó en una sección propia en lugar de la ficha de cada obra social (ADR 0020) |
| 23 | 29/12/2026 | Reglas de cobertura ordenadas: por obra social (cualquiera, igual o distinta), estado del paciente, modalidad y frecuencia semanal mínima; dan una prestación o la del estado. Sin coincidencia → "No definido". Una regla no se edita: se reemplaza; se reordenan con flechas. Excepción por paciente con vigencia. Estados que se facturan, con su prestación. Ficha: "Qué se presenta" con la regla que aplicó. ADR 0021. 595 tests pgTAP | Atrasado del 26/12 (no se trabajó el 26 al 28): se recuperó el 29 |
| 24 y 25 | 29/12/2026 | Autorizaciones por mes, paciente y prestación (la prestación sale de las reglas; Particular y "No definido" se rechazan), con los saltos de estado en la base, historial con motivo y auditoría. Consumo: atendidos, más los ausentes si la obra social los descuenta (configurable). Tablero mes por mes (5 atrás, 3 adelante) con "A pedir", por vencer, excedidas y agotadas; contador en el Panel de turnos. ADR 0022. 619 tests pgTAP | — |
| 26 y 27 | 29/12/2026 | Prefacturación del mes por obra social, con estimación para meses futuros, bajada a Excel (CSV con coma decimal). Cerrar el mes guarda la foto, pasa las autorizaciones a Presentada y queda bloqueado en la base (turnos, autorizaciones salvo el cobro, precios). No cierra con "No definido", sin precio o sin cobertura. Reabrir: solo Dirección, con motivo. ADR 0023. 645 tests pgTAP y 183 de Vitest | — |
| 28 | 29/12/2026 | Importador de pacientes y autorizaciones desde CSV: primero un reporte (crear, actualizar, conflictos) y después aplicar todo o nada, hasta 5.000 filas; mapeo de obras sociales y estados que se recuerda. Solo Dirección, en Configuración. Archivos de ejemplo ficticios en `docs/importador/`. ADR 0024. 661 tests pgTAP. Probado contra la base local | — |
| 33 a 35 | 29/12/2026 | Habitaciones y camas; mapa de camas. Ingreso en una operación (cama libre, una internación abierta, pendiente de autorización sin días). Al ingresar: modalidad Internación, Enfermería ve al paciente y su HC, no se dan turnos ambulatorios. Días transcurridos, autorizados y aviso; prórroga pedida y respondida; cambio de cama; comunicaciones de la internación involuntaria; egreso con vista previa de pendientes (Enfermería solo retiro voluntario). Ficha: Internado. ADR 0025. 689 tests pgTAP | Aviso de días en el Panel de turnos (30/12): filas en "Para resolver hoy" que llevan a Internación, para los roles que ven internación |
| 36 y 37 | 29/12/2026 | Medicación: catálogo de medicamentos y vías por institución. El esquema no se edita: cambiar cierra el vigente y crea la versión siguiente en una operación, con el antes y el después en la auditoría; vigencia por instante. Horarios como filas (cualquier hora) o a demanda con su indicación. Indican Dirección y el equipo tratante de una disciplina que indica (Psiquiatría por defecto); Enfermería no. Al egreso se suspenden los esquemas de la internación. Ficha: Medicación con versión, horarios y anteriores; sección Medicación con los internados y el catálogo. ADR 0026. 722 tests pgTAP y 197 de Vitest | Las dosis pendientes al egreso llegan con la ronda (38) |
| 38 y 39 | 29/12/2026 | Ronda de administración en el celular (`/ronda`, en la barra de abajo de Enfermería): horarios del día con pendientes, Administrada con un toque, Atrasada pasados 30 minutos (pide la hora real), "Desde las 07:00" antes de la ventana, No administrada con motivo, tomas a demanda. Cada toma guarda la versión del esquema, la hora prevista, la de administración y la de registro; tabla de solo inserción. Corregir hora: registro nuevo con motivo, el anterior tachado y a la vista. Ventanas configurables por institución. Ficha: tomas de los últimos 7 días. El egreso avisa las tomas de hoy sin registrar. ADR 0027. 749 tests pgTAP y 208 de Vitest | Adelantados del 30/12. Pendiente: las tomas en la HC cronológica y el aviso al médico de una toma no administrada |
| 40 | 29/12/2026 | Controles de enfermería: un control es una evolución firmada de Enfermería (con huella) que lleva los signos vitales (TA, temperatura, FC, saturación) y la nota; los valores quedan aparte para marcarlos. Solo Enfermería y solo con internados (si no, acceso denegado). Se corrige por adenda, que Enfermería agrega a sus controles. Rangos de alerta por institución (Configuración, Dirección); fuera de rango, aviso al firmar, en la auditoría y arriba de la ronda por 24 horas. Ronda con pestañas Medicación y Controles. Ficha: Controles de enfermería. ADR 0028. 775 tests pgTAP y 214 de Vitest | Adelantado del 30/12. Enfermería necesita su ficha de profesional (disciplina Enfermería) para firmar |
| Recorrido | 29/12/2026 | Datos ficticios de internación, medicación y enfermería en el seed local (Los Álamos: dos internados, cinco medicamentos, un esquema con dos versiones, tomas de ayer y hoy con un rechazo y una corrección, controles con uno fuera de rango; Ramiro Ozán con ficha de Enfermería). Recorrido en el navegador como Enfermería (390 px), Dirección y Psiquiatría (1440 px): registrar una toma, firmar un control fuera de rango y cambiar una dosis funcionan sin errores. Arreglos: Enfermería ve el panel Historia clínica de los internados (la base ya lo permitía), los controles se titulan "Control de enfermería" en la HC, "Internación en curso" en la ficha, botón Agregar del catálogo y orden de los esquemas. 775 tests pgTAP y 215 de Vitest | Los mismos datos se cargaron en `ronda-dev-2` con `supabase/demo/inpatient_demo.sql` (se corre una sola vez; las horas quedan relativas al 29/12 a las 12) |
| Aviso de internación | 30/12/2026 | El Panel de turnos muestra en "Para resolver hoy" las internaciones que pasaron los días autorizados, las que tienen pocos días y las que no tienen días cargados; cada fila lleva a Internación. Lo ven Dirección, Coordinación, Administración y Enfermería (Recepción no). 778 tests pgTAP, 217 Vitest | — |
| Ronda y demo | 30/12/2026 | La Ronda entra en el menú de los profesionales: ven las tomas y los controles de sus pacientes internados, sin registrar (la base ya lo limitaba). Seed: los turnos de hoy del Panel pasan a dos pacientes ficticios nuevos (Hernán Sosa y Graciela Videla), porque Rosa y Vale están internados. En ronda-dev-2 no hacía falta: sus turnos son anteriores a la internación | — |
