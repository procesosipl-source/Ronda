# Ronda — contexto para Claude Code

> Leé este archivo completo al empezar cada sesión. Si algo de lo que te pido contradice una regla de la sección "Reglas no negociables", frená y avisame antes de hacerlo.

## Qué es

Ronda (nombre provisorio) es una plataforma web SaaS **multi-institución** para gestionar centros de salud, con foco inicial en salud mental: pacientes, agenda, historia clínica, grupos, internación, medicación, autorizaciones de obras sociales y prefacturación.

La desarrolla IPL (Mendoza, Argentina). En todo texto visible, la empresa se nombra solo como "IPL", sin nombre completo. Nace de dos apps AppSheet hechas a medida para una clínica, pero **no es una copia de ellas**: es un producto genérico y configurable. Ninguna regla particular de una clínica va en el código; va en la configuración de esa institución.

Usuarios: dirección, administración, profesionales (psicología, psiquiatría, trabajo social, nutrición), enfermería y recepción. Se usa desde PC, tablet y celular.

## Estado actual

Fundaciones y datos maestros terminados (semanas 1 a 9, Hito 1): instituciones, usuarios, roles, auditoría, módulos, pacientes, obras sociales, profesionales con horarios y equipo tratante. Agenda: disponibilidad calculada (semana 10), turnos con series (semana 11) y bloqueos, feriados, cancelar y reprogramar (semana 12) Panel de turnos con el día del turno (semana 13), celular: Mi día, Sala de espera y barra de abajo (semana 14) y asistencia y ausentes, con cierre del día automático (semana 15). Agenda y turnos terminado. Registro clínico: evolución en borrador y firma (semana 16), adendas y quién ve la HC (semana 17), HC cronológica y auditoría de lectura (semana 18), documentos (semana 19), grupos y talleres (semana 20), PDF de la HC (semana 21). Coberturas y prefacturación terminado: prestaciones y tarifario (22), reglas de cobertura (23), autorizaciones y su tablero (24 y 25), prefacturación, exportación y cierre de período (26 y 27) e importador (28). Internación: camas, ingreso, prórrogas y egreso (33 a 35). Medicación: esquema versionado con horarios como filas y tomas a demanda (36 y 37), ronda de administración con hora real y corrección (38 y 39) y controles de enfermería (40). Todos los módulos del plan acelerado están construidos; el 31/12 se prepara la producción (29) y 2FA y sesiones (30). **Plan acelerado (23/12/2026):** todo construido y la producción técnica lista el 31/12/2026; el calendario día por día está al principio de `docs/plan.md`. El orden previsto es:

1. Fundaciones: estructura del proyecto, instituciones, usuarios, roles, auditoría.
2. Datos maestros: pacientes, profesionales, obras sociales, prestaciones, tarifario.
3. Agenda y turnos.
4. Registro clínico e historia clínica.
5. Autorizaciones y prefacturación.
6. Internación, enfermería y medicación.
7. Indicadores y reportes.
8. Productización (alta de nuevas instituciones, importador, configuración).

El orden de los pasos 3 a 6 se decidió en `docs/decisiones/0004-orden-de-construccion-para-di-ferro.md`, pensando en Clínica Di Ferro, el primer cliente previsto.

El contexto completo del proyecto (origen, decisiones, alcance del MVP, riesgos, aspectos legales y pendientes) está en `docs/contexto-proyecto.md`. Leelo cuando una tarea toque alcance, arquitectura o prioridades.

El plan semana a semana, con lo que se muestra cada viernes, está en `docs/plan.md`. Al empezar una sesión, mirá en qué semana estamos; al terminarla, actualizá el registro semanal.

El prototipo visual de referencia está en `docs/prototipo/ronda-demo.html`. Las pantallas diseñadas en detalle (captura, maqueta y especificación) están en `docs/pantallas/` y tienen prioridad sobre el prototipo. Usalo como guía de pantallas, textos y flujos; su código **no** se reutiliza.

## Stack

- Frontend: React + Vite + TypeScript (modo estricto), React Router, TanStack Query, react-hook-form + zod, Tailwind CSS.
- Backend: Supabase — PostgreSQL, Auth, Storage, Row Level Security, Edge Functions.
- Hosting: Vercel (frontend). Supabase (backend).
- Tests: Vitest para frontend y lógica; pgTAP (vía Supabase CLI) para la base de datos y las políticas RLS.
- Entornos: `ronda-dev-2` (desarrollo, solo datos ficticios; reemplazó a `ronda-dev`, que quedó trabado). Producción se crea más adelante.

No agregues dependencias nuevas sin explicarme para qué y qué alternativa descartaste.

## Reglas no negociables

1. **Aislamiento entre instituciones.** Toda tabla con datos de una institución tiene `institution_id uuid not null`. Las claves foráneas entre tablas de negocio son compuestas `(institution_id, id)`, para que la base impida relacionar registros de instituciones distintas.
2. **RLS siempre.** Toda tabla tiene Row Level Security habilitado y políticas explícitas. Ninguna tabla queda sin políticas. Cada tabla nueva lleva un test que verifique que un usuario de la institución A no puede leer ni escribir datos de la institución B.
3. **La seguridad vive en la base, no en la pantalla.** Ocultar un botón no es un permiso. Todo control de acceso se aplica en RLS o en funciones del servidor; el frontend solo lo refleja.
4. **Secretos.** La clave `service_role` / secret de Supabase nunca va en el frontend, en variables `VITE_*` ni en el repositorio. Los archivos `.env*` (salvo `.env.example`) están en `.gitignore`. Si detectás un secreto en el código, frená y avisame.
5. **Historia clínica inalterable.** Una evolución firmada no se modifica ni se borra: la base lo impide con un trigger. Las correcciones se agregan como adenda vinculada. Los borradores sí se editan, solo por su autor.
6. **Borrado lógico.** Los datos clínicos y administrativos no se eliminan con `DELETE`; se marcan (`deleted_at`, `deleted_by`).
7. **Auditoría.** Las acciones sobre datos sensibles (ver o exportar historia clínica, firmar, cambiar estados, cerrar períodos, cambiar permisos, accesos denegados) se registran en `audit_log`, tabla de solo inserción.
8. **Nunca datos reales en desarrollo.** Los datos de prueba (seeds) son ficticios. No importes ni pegues datos de pacientes reales en ningún archivo, test ni commit.
9. **Esquema solo por migraciones.** Todo cambio de base se hace con archivos en `supabase/migrations/`. Nunca desde el panel de Supabase a mano.
10. **Operaciones críticas en el servidor.** Firmar una evolución, cambiar el estado de un paciente, cerrar un período de facturación o registrar una administración de medicación se hacen con funciones de base de datos o Edge Functions transaccionales, no con varias escrituras sueltas desde el frontend.
11. **Configuración antes que código.** Si una regla varía entre instituciones (obras sociales, prestaciones, precios, reglas de cobertura, estados, tipos de documento, frecuencias obligatorias de evolución), va en tablas de configuración, no en `if` dentro del código.

## Convenciones

- **Idioma:** identificadores de código y base de datos en inglés (`snake_case` en SQL, `camelCase` en TypeScript). Todos los textos visibles para el usuario en español rioplatense (es-AR), en voz activa y sin tecnicismos. Comentarios y documentación en español.
- **Fechas:** en la base se guardan en UTC (`timestamptz`). Se muestran en hora de Argentina (`America/Argentina/Mendoza`).
- **Identificadores:** `uuid` como clave primaria. Nada de claves armadas con texto.
- **Columnas comunes** en tablas de negocio: `id`, `institution_id`, `created_at`, `created_by`, `updated_at`, `updated_by`, `deleted_at`, `deleted_by`.
- **Catálogos cerrados:** nada de texto libre donde debería haber una lista (estados, obras sociales, prestaciones, disciplinas).
- **Diseño visual:** toda pantalla respeta `docs/diseno.md` (paleta blanco, naranja y gris de IPL, tipografía, componentes y textos). No inventes colores ni estilos fuera de esa guía.
- **Estados:** cada entidad con ciclo de vida (paciente, autorización, internación, período) guarda su historial de cambios con fecha, usuario y motivo.

## Glosario del dominio

| Español (interfaz) | Inglés (código) | Significado |
|---|---|---|
| Institución | `institution` | Clínica o centro cliente. Es el tenant. |
| Sede | `site` | Lugar físico de una institución. |
| Usuario | `user` (Supabase Auth) | Persona que inicia sesión. Su nombre está en `user_profile`. |
| Membresía | `membership` | Relación usuario ↔ institución ↔ rol. Una fila por rol: una persona puede tener varios roles en una institución y estar en varias instituciones (ADR 0005). |
| Rol | `role` | Catálogo fijo: Dirección (`director`), Coordinación (`coordinator`), Administración (`administration`), Recepción (`reception`), Profesional (`professional`), Enfermería (`nursing`). |
| Auditoría | `audit_log` | Registro de solo inserción de acciones sensibles. Las acciones salen del catálogo `audit_action` y se escriben solo desde funciones del servidor (ADR 0006). |
| Módulo | `module` | Parte del producto que una institución tiene o no (Internación, Obras sociales…). Catálogo común; Base (`core`) siempre activa. |
| Módulos de la institución | `institution_module` | Qué módulos tiene activos cada institución, con vigencia. Los cambia solo IPL (ADR 0003). Se consulta con `module_enabled()`. |
| Profesional | `professional` | Persona que atiende. Tiene disciplina, matrícula y firma. |
| Disciplina | `discipline` | Psicología, Psiquiatría, Trabajo social, Nutrición, Enfermería, etc. |
| Paciente | `patient` | Persona atendida. Única por tipo y número de documento (DNI, Pasaporte u Otro) dentro de cada institución. Puede tener nombre elegido (Ley 26.743), que es el que muestran las pantallas. |
| Estado del paciente | `patient_status` | Preadmisión, Admisión, En tratamiento, Alta, Baja: vienen por defecto y cada institución los puede ajustar. Los saltos permitidos están en `patient_status_transition` y el historial en `patient_status_history`. |
| Equipo tratante | `care_team_member` | Profesionales asignados a un paciente, con vigencia. Define quién ve su historia clínica. |
| Referente | `patient_contact` | Familiar o contacto responsable del paciente. Uno puede ser el principal. Ojo: no es el profesional que conduce el tratamiento; ese es el **Profesional a cargo** del equipo tratante. |
| Plantilla horaria | `schedule_template` | Días y franjas en que atiende un profesional en una sede, con vigencia. |
| Duración del turno | `institution_setting.default_appointment_minutes` / `professional.appointment_minutes` | La de la clínica, salvo que el profesional tenga la suya (ADR 0008). |
| Disponibilidad | `professional_availability()` | Franjas libres calculadas en la base desde los horarios; no se guardan. |
| Turno | `appointment` | Cita de un paciente con un profesional. Fuera de los horarios es sobreturno (`is_overbook`). No se borra: se cancela o se reprograma. |
| Serie | `appointment_series` | Turnos recurrentes, cada 1 o 2 semanas hasta una fecha. |
| Cancelar / Reprogramar | `cancel_appointment()` / `reschedule_appointment()` | Cancelar pide motivo libre y si fue el paciente o la institución. Reprogramar deja el original Reprogramado y vinculado al nuevo (ADR 0010). |
| Bloqueo | `agenda_block` | Tiempo sin turnos de un profesional (reunión, licencia) o cierre de una sede. No cancela turnos: devuelve los afectados. |
| Feriado | `holiday` | Día sin turnos de la institución. Los nacionales vienen precargados; cada una suma o quita. |
| Tipo de sesión | `session_type` | Catálogo de cada institución (Terapia individual, Admisión…). |
| Pasos del día | `advance_appointment()` / `undo_appointment_step()` | Confirmar, Marcar llegada, Hacer pasar, Finalizar y Ausente, cada uno con su hora. Se deshace solo el último, el mismo día y con motivo (ADR 0011). |
| Panel de turnos | ruta `/panel` | Inicio de Recepción y Administración: quién está, quién llega y qué resolver hoy. En el celular se ve como Sala de espera. |
| Mi día | ruta `/mi-dia` | Inicio del profesional: en consulta, siguiente y más tarde (ADR 0012). |
| Asistencia | `attendance` | Presente / ausente de un encuentro grupal. En los turnos sale del estado del turno (ADR 0013). |
| Cierre del día | `private.close_day()` / `institution_setting.day_close_time` | A la hora de cada institución, los turnos que nadie marcó pasan a Ausente a nombre del sistema. Lo corre `pg_cron` cada 15 minutos. |
| Corregir ausente | `correct_no_show()` | "Corregir: sí vino": un ausente pasa a Atendido, con motivo, hasta `institution_setting.no_show_correction_days` después. |
| Evolución | `clinical_note` | Registro clínico de un profesional sobre un paciente. Borrador (solo su autor) o firmada (no cambia más). Se escribe con `save_clinical_note_draft`, `sign_clinical_note` y `discard_clinical_note_draft` (ADR 0014). |
| Huella | `clinical_note.content_hash` | SHA-256 del texto firmado y sus datos: prueba que no cambió desde la firma. |
| Adenda | `clinical_note_addendum` | Corrección o agregado a una evolución firmada, solo de quien la firmó. Borrador y firma, como la evolución (ADR 0015). |
| Abrir la ficha | `open_patient_record()` | Dice si la persona ve la ficha completa, solo las evoluciones que firmó (dejó el equipo tratante) o nada; la negativa queda en la auditoría. |
| Vio la historia clínica | `record_clinical_record_view()` / `institution_setting.record_view_audit_minutes` | Lo registra el panel Historia clínica al abrirse, una vez por rato (30 minutos por defecto). La lectura directa por la API todavía no queda registrada (ADR 0016). |
| Actividad grupal | `group_activity` | Grupo o taller estable (ej. grupo DBT), con el profesional que lo coordina. |
| Inscripción | `group_enrollment` | Paciente inscripto en una actividad, con vigencia. Inscribir suma al coordinador al equipo tratante (ADR 0018). |
| Encuentro | `group_session` | Una ocurrencia de la actividad grupal, con asistencia por paciente. Al firmarlo (`sign_group_session()`) cada presente recibe una evolución "Grupal". |
| Internación | `admission` | Episodio de internación con ingreso, egreso y días autorizados. |
| Cama | `bed` | Cama dentro de una habitación (`room`). |
| Esquema de medicación | `medication_order` | Indicación: medicamento (`medication`), dosis, vía (`medication_route`), horarios (`medication_order_time`, uno por fila) o a demanda, vigencia. No se edita: cambiarlo crea la versión siguiente (ADR 0002 y 0026). Indican Dirección y el equipo tratante de una disciplina con `can_prescribe`. |
| Administración (toma) | `medication_administration` | Registro de cada toma, de solo inserción: versión del esquema, hora prevista, de administración y de registro; administrada o no, con motivo. Corregir la hora agrega un registro que reemplaza al anterior (ADR 0027). |
| Ronda | ruta `/ronda` / `medication_round()` | Las tomas del día de los internados, por horario, para registrar desde el celular. Las tomas previstas se calculan, no se guardan. |
| Control de enfermería | `nursing_control` / `record_nursing_control()` | Signos vitales y nota de un internado. Es una evolución firmada de Enfermería; los valores fuera de los rangos de la institución (`vital_sign_range`) se marcan y avisan (ADR 0028). |
| Obra social | `payer` | Obra social, prepaga o Particular. Catálogo propio de cada institución, con código RNOS opcional. |
| Cobertura | `patient_coverage` | Obra social y número de afiliado del paciente, con vigencia. Una sola vigente; cambiarla cierra la anterior. |
| Prestación | `service` | Lo que se factura (consulta, módulo, día de internación). |
| Tarifario | `price_list_item` | Precio de una prestación para una obra social, con vigencia desde/hasta. |
| Regla de cobertura | `coverage_rule` | Regla ordenada que define qué prestación se presenta según obra social, estado y modalidad. Sin coincidencia → "No definido". |
| Autorización | `payer_authorization` | Pedido mensual a una obra social por paciente y prestación: Solicitada → Autorizada / No autorizada → Presentada → Cobrada, con historial (ADR 0022). |
| Período de facturación | `billing_period` | Mes que se prefactura y se cierra. Cerrado = no modificable. |
| Documento | `patient_document` | Archivo asociado a un paciente, en el bucket privado `patient-documents`. Se anula, no se borra. Se abre con `open_patient_document()`, que da un pase de dos minutos (ADR 0017). |
| Tipo de documento | `document_type` | Catálogo de la institución. Dice si los documentos de ese tipo forman parte de la historia clínica. |

## Estructura del repositorio

```
/src
  /app          rutas, layout, proveedores
  /features     un directorio por módulo (patients, appointments, clinical-notes…)
  /components   componentes de interfaz reutilizables
  /lib          cliente de Supabase, utilidades, tipos generados
/public
  /brand        archivos del logo y los íconos
/supabase
  /migrations   migraciones SQL versionadas
  /functions    Edge Functions
  /tests        tests pgTAP de base y RLS
  seed.sql      datos ficticios
/docs
  /competencia  análisis de productos competidores
  /decisiones   una nota por decisión de arquitectura (ADR)
  /flujos       un diagrama por proceso de la clínica (Mermaid)
  /pantallas    pantallas diseñadas en detalle: captura, maqueta y especificación
  /prototipo    demo navegable de referencia
  /web          borrador de la web pública del producto
  modulos.md    catálogo de módulos para vender (propuesta en revisión)
  plan.md       plan de trabajo semanal y registro de avance
```

Los procesos de la clínica están diagramados en `docs/flujos/` (índice en su `README.md`). Antes de modelar una tabla con ciclo de vida o de escribir un trigger, mirá el flujo correspondiente: de ahí salen los estados, las transiciones válidas y los bloqueos.

## Cómo trabajamos

- Antes de escribir código en una tarea no trivial, proponé un plan corto y esperá mi aprobación.
- Hacé cambios chicos y enfocados. Una tarea, un conjunto de cambios coherente.
- Después de cada cambio, corré los tests y el chequeo de tipos. No des una tarea por terminada si fallan.
- Explicá en lenguaje simple qué hiciste y por qué. El equipo viene de AppSheet y Apps Script, no de desarrollo de software tradicional.
- Si falta información o hay dos caminos razonables, preguntá antes de asumir.
- Cuando tomemos una decisión de arquitectura, registrala en `docs/decisiones/` con número, contexto, decisión y alternativas descartadas.
- Si una tarea te lleva a romper una regla de este archivo, no la rompas: avisame y proponé alternativas.
- Mantené este archivo actualizado cuando cambie algo de lo que describe (etapa actual, stack, convenciones).
