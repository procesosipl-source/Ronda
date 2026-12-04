# 0010 — Bloqueos, feriados, cancelar y reprogramar

- **Fecha:** 4 de diciembre de 2026
- **Estado:** Aceptada
- **Afecta a:** Semana 12 en adelante. El día del turno (semana 13) y los ausentes (semana 15) usan los mismos saltos de estado.

## Contexto

Los flujos [06 — Ausente, cancelación y reprogramación](../flujos/06-ausente-cancelacion-reprogramacion.md) y [07 — Bloqueos y feriados](../flujos/07-bloqueos-y-feriados.md) piden sacar disponibilidad sin tocar los horarios del profesional y cerrar un turno sin borrarlo. Había que decidir cómo se carga el motivo de una cancelación, de dónde salen los feriados y qué pasa con los turnos que quedan adentro de un bloqueo.

## Decisión

1. **Cancelar.** Pide un **motivo en texto libre**, obligatorio, y quién canceló: el paciente o la institución (decidido el 04/12/2026). El turno queda Cancelado, con fecha, usuario y motivo, y libera el horario. No se borra.
2. **Reprogramar.** El turno original queda Reprogramado y apunta al nuevo (`rescheduled_to_id`). El nuevo se valida como cualquier turno: horario libre, feriados, bloqueos, estado del paciente. Si el nuevo no se puede dar, el original queda como estaba. En la auditoría quedan dos entradas: la reprogramación (de qué hora a qué hora) y el turno nuevo.
3. **Saltos de estado en la base.** Un trigger permite solo los saltos de los flujos 05 y 06: Programado → Confirmado, En sala de espera, Ausente, Cancelado o Reprogramado; Confirmado → los mismos salvo Confirmado; En sala de espera → En consulta; En consulta → Atendido. Los demás datos del turno (paciente, profesional, hora, sede) no cambian: para eso se reprograma. Solo se cancelan o reprograman turnos Programados o Confirmados.
4. **Feriados por institución.** Tabla `holiday`. Los **nacionales vienen precargados** por IPL según la Ley 27.399, **sin los días no laborables ni los puentes**; cada institución suma los suyos y puede quitar cualquiera (decidido el 04/12/2026). Al crear una institución se copian. Los de 2027 se cargaron antes del decreto anual: los trasladables siguen la ley y el 20 de noviembre (sábado) queda "a confirmar". Cada año, IPL suma el siguiente con una migración.
5. **Bloqueos.** Tabla `agenda_block`: de un profesional o de una sede entera, con inicio, fin y motivo obligatorio. Se quitan, no se borran.
6. **Bloquear no toca turnos.** Crear un bloqueo o un feriado devuelve los turnos que quedan adentro, y la pantalla los muestra. Alguien decide qué hacer con cada uno: cancelarlo, reprogramarlo o dejarlo. La agenda marca esos turnos con "Revisar".
7. **Disponibilidad y turnos nuevos.** `professional_availability` no ofrece franjas en feriados ni en horarios bloqueados (del profesional o de su sede). Dar un turno en esos horarios se rechaza con el motivo.
8. **Quién hace qué.**
   - Cancelar y reprogramar: quien puede dar turnos en esa agenda (Dirección, Coordinación, Administración y Recepción en todas; Profesional en la suya).
   - Bloquear la agenda de un profesional: los mismos. El profesional solo bloquea **un rato dentro de un día**: las licencias de varios días las carga la institución (flujo 07).
   - Cerrar una sede y cargar o quitar feriados: Dirección, Coordinación, Administración y Recepción. Por eso Recepción ahora ve Configuración, con solo esos dos paneles.
   - Todo por funciones del servidor, auditado. Los intentos sin permiso quedan como accesos denegados.
9. **Quién ve los bloqueos.** Los de un profesional, quien ve su agenda (el motivo puede ser "licencia por enfermedad"). Los de sede y los feriados, todos los miembros de la institución.

## Alternativas descartadas

**Catálogo cerrado de motivos de cancelación.** Ordena los reportes, pero las clínicas no se ponen de acuerdo en la lista y obliga a elegir "Otro" casi siempre. Se usa texto libre más la marca paciente / institución, que es lo que distingue "el paciente abandonó" de "la clínica no pudo atender". Si los reportes lo piden, se suma un catálogo opcional.

**Calendario de feriados único para todas las instituciones.** Más simple, pero hay feriados provinciales y días propios de cada clínica, y algunas atienden en feriados. Rompe la regla 11.

**Precargar también días no laborables y puentes.** En los no laborables cada empleador decide si trabaja; precargarlos obligaría a quitarlos en casi todas las clínicas.

**Cancelar solos los turnos que quedan dentro de un bloqueo.** Rápido, pero deja pacientes sin aviso. El flujo 07 lo prohíbe: hay gente esperando una atención.

**Editar el turno para cambiarle la hora.** Pierde la historia: no queda registro de que el paciente tenía otro horario. El flujo 06 pide que el original quede como Reprogramado.
