# 0018 — Actividades grupales y encuentros

- **Fecha:** 23 de diciembre de 2026
- **Estado:** Aceptada
- **Afecta a:** Semana 20. Flujo [09](../flujos/09-encuentro-grupal.md). Usa las evoluciones de la [0014](0014-evolucion-borrador-y-firma.md) y el equipo tratante de la [0007](0007-profesionales-horarios-y-equipo-tratante.md).

## Contexto

En la app AppSheet cada grupo era una columna (`GRUPO DBT Martes 18 hs`), y sumar un grupo obligaba a tocar la estructura. La historia clínica es por paciente: si el encuentro quedara solo en el grupo, la HC de cada uno tendría un agujero los días de grupo.

## Decisión

1. **Cuatro tablas:** `group_activity` (el grupo, con quien lo coordina, día, hora y sede opcionales), `group_enrollment` (paciente ↔ grupo con vigencia), `group_session` (un encuentro por grupo y por día) y `attendance` (presente o ausente de cada inscripto). Todo detrás del módulo "Grupos y talleres".
2. **Quién hace qué:**
   - Crean actividades e inscriben Dirección, Coordinación y Administración; inscribe también quien coordina el grupo.
   - Toma asistencia y firma solo quien coordina el grupo.
   - El tema y la observación los ven el coordinador, Dirección y Coordinación. Otro profesional ve el grupo, la inscripción y la asistencia solo de sus pacientes.
3. **Inscribir suma al coordinador al equipo tratante**, como dar un turno (ADR 0009), y queda en la auditoría con el origen. Nadie se suma solo: si el coordinador no integra el equipo del paciente, lo inscribe otra persona.
4. **No se marca asistencia de alguien no inscripto en la fecha del encuentro.** Lo impide un trigger.
5. **Firmar el encuentro** (`sign_group_session`) exige tema y la asistencia de todos los inscriptos. En la misma transacción crea una evolución firmada por cada presente, con disciplina "Grupal", el coordinador como firmante y su huella. El encuentro firmado y su asistencia no cambian más (trigger). Las correcciones van como adenda en cada evolución, como siempre.
6. **La asistencia no se borra** (regla 6): guardar el borrador cambia la marca de cada uno.
7. En la HC, la evolución grupal se ve como "Encuentro grupal" con la franja Grupal. En Mi día, el coordinador ve "Tus grupos de hoy".

## Alternativas descartadas

- **Una sola evolución del grupo, enlazada a cada paciente.** Rompe que la HC sea por paciente y mezcla datos de varios pacientes en un registro.
- **Que el coordinador lea la HC de los inscriptos sin integrar su equipo.** Abriría una segunda regla de acceso a la HC; sumarlo al equipo reusa la que ya existe.
- **Borrar y recargar la asistencia al guardar.** Iría contra la regla 6.
