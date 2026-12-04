# 0007 — Profesionales, horarios y equipo tratante

- **Fecha:** 4 de diciembre de 2026
- **Estado:** Aceptada
- **Afecta a:** Semana 9 en adelante. La agenda (semana 10) sale de los horarios; la historia clínica (semana 16) se abre según el equipo tratante.

## Contexto

En la app AppSheet, los profesionales eran columnas del paciente y la agenda se armaba con miles de turnos generados de antemano. El flujo [03 — Equipo tratante](../flujos/03-equipo-tratante.md) pide que integrar el equipo de un paciente sea lo que da acceso a su historia clínica, y el flujo [21 — Usuarios y permisos](../flujos/21-usuarios-y-permisos.md) separa al **usuario** (quien entra a Ronda) del **profesional** (quien atiende). Hacía falta decidir cómo se guardan los profesionales, su matrícula, sus horarios y el equipo, y quién puede cambiar cada cosa.

## Decisión

1. **Disciplinas por institución.** `discipline` es un catálogo de cada institución (regla 11). Arranca con Psicología, Psiquiatría, Trabajo social, Nutrición y Enfermería. Las que vienen por defecto tienen un código que las une con su color de `docs/diseno.md`; las que agregue la institución se muestran en gris.
2. **Matrícula: tipo y número.** Nacional (MN) o Provincial (MP, con la provincia como código ISO 3166-2:AR). Es opcional, porque hay disciplinas sin matrícula. La misma matrícula no se repite en una institución.
3. **El profesional puede no tener usuario.** `professional.user_id` es opcional. Se vincula desde la ficha del profesional, eligiendo a alguien que tenga el rol Profesional en la institución. Un usuario es, como mucho, un profesional en cada institución. Vincular o desvincular **es un cambio de permisos**: se hace solo con `link_professional_user`, que lo registra en la auditoría. La aplicación no puede escribir `user_id` directo.
4. **Horarios con vigencia.** `schedule_template` guarda día de la semana (1 = lunes), franja, sede, desde y hasta. Un horario no se edita: se quita desde una fecha y se carga uno nuevo. Así se puede responder "¿cuándo atendía en marzo?". Nada se carga ni se quita con fecha pasada.
5. **Sin superposiciones, en la base.** Una restricción de exclusión (`btree_gist`) impide que un mismo profesional tenga dos franjas que se pisen el mismo día mientras las dos rigen, **aunque sean en sedes distintas**: una persona no está en dos lugares a la vez.
6. **Equipo tratante con vigencia y un solo Profesional a cargo.** `care_team_member` tiene rol (Profesional a cargo, Tratante, Interconsulta), desde y hasta. Se suma y se quita solo con `add_care_team_member` y `end_care_team_member`, que quedan en la auditoría. Quitar cierra la vigencia: la fila no se borra. Nadie se suma a sí mismo.
7. **Quién puede.** Profesionales, horarios y equipos los mantienen **Dirección, Coordinación y Administración** (`private.can_manage_professionals`). Se sumó Coordinación respecto del flujo 03 original, porque en salud mental suele ser quien arma los equipos.
8. **Acceso por relación.** Profesional ve a un paciente (ficha, cobertura, referentes, historial y equipo) solo si hoy integra su equipo tratante, tiene el rol Profesional activo y su ficha no está dada de baja (`private.is_on_care_team`). Lo aplica RLS: la búsqueda de pacientes no cambió y ya devuelve solo los suyos.
9. **Baja de un profesional.** La base no deja darlo de baja si todavía integra equipos (hay que reasignar a sus pacientes primero). Sus horarios vigentes se cierran solos.

## Alternativas descartadas

**Disciplinas como catálogo común de IPL.** Más simple, pero cada institución nombra distinto a sus disciplinas (por ejemplo, "Acompañamiento terapéutico") y la regla 11 pide que eso sea configuración.

**Matrícula como un único texto libre.** Es lo que tenía el prototipo. No se sabe de qué jurisdicción es, y las recetas y la firma lo van a necesitar.

**Vincular el usuario al invitarlo.** Es el flujo 21 al pie de la letra, pero obliga a tocar la Edge Function de invitación y a decidir todo en un solo paso. Desde la ficha es más simple y también queda auditado.

**Horarios editables en el lugar.** Es más cómodo, pero se pierde con qué horarios se armó la agenda de meses pasados.

**Controlar la superposición solo en la pantalla.** No cumple la regla 3: la base es la que tiene que impedirlo.
