# 0009 — Turnos y turnos recurrentes

- **Fecha:** 4 de diciembre de 2026
- **Estado:** Aceptada
- **Afecta a:** Semana 11 en adelante. Cancelar y reprogramar (semana 12) y el día del turno (semana 13) cambian el estado de estos turnos.

## Contexto

El flujo [04 — Agendar un turno](../flujos/04-agendar-un-turno.md) pide dar turnos sobre la disponibilidad calculada (ADR 0008), permitir el sobreturno marcado y dar turnos recurrentes. Hacía falta decidir qué tipos de sesión hay, qué pasa con las fechas ocupadas de una serie y cómo se relaciona dar un turno con el equipo tratante, que es lo que da acceso a la ficha (ADR 0007).

## Decisión

1. **Tipos de sesión por institución.** `session_type` arranca con la lista de Di Ferro: Terapia individual, Terapia individual cada 15 días, Orientación familiar, Consulta psiquiátrica, Admisión, Control nutricional y Cursando internación. Cada institución agrega, renombra o da de baja. Los editan **Dirección, Coordinación y Administración**, desde Configuración.
2. **Estados del paciente que permiten turnos.** `patient_status.allows_appointments`, configurable. Por defecto, Alta y Baja no permiten (flujo 04).
3. **El turno (`appointment`)** guarda paciente, profesional, sede, tipo de sesión, inicio y fin, estado y, si es recurrente, la serie. La tabla ya trae todos los estados de los flujos 05 y 06; esta semana solo se crean en Programado. Dura lo que dice el profesional o la clínica. No se borra.
4. **Sin superposiciones.** Una restricción de exclusión impide dos turnos activos del mismo profesional a la vez (los cancelados y reprogramados no cuentan). La función que da turnos también rechaza que el paciente tenga otro turno a la misma hora.
5. **Sobreturno.** Si el turno cae fuera de los horarios del profesional, se permite, se pide la sede y queda marcado. El motivo es **opcional** (decidido el 04/12/2026).
6. **Turnos recurrentes.** Cada semana o cada 2 semanas, hasta una fecha (máximo 12 meses). Si una fecha está ocupada, **se dan las demás y se informan las que faltaron**, con el motivo. Si no se puede dar ninguna, no se crea nada.
7. **Dar un turno suma al equipo tratante.** Si el profesional no integra el equipo del paciente, entra como Tratante, y queda en la auditoría con el origen "Se sumó al darle un turno". Para no romper la regla del flujo 03 (nadie se suma solo a un equipo), un profesional no puede darse a sí mismo un turno con un paciente cuyo equipo no integra.
8. **Quién da turnos.** Dirección, Coordinación, Administración y Recepción, en cualquier agenda. Profesional, solo en la suya. Todo por funciones del servidor: la aplicación no escribe la tabla de turnos.

## Alternativas descartadas

**Rechazar toda la serie si una fecha choca.** Obliga a buscar otro horario por un solo día ocupado; en la práctica recepción prefiere resolver esa fecha aparte.

**Exigir que el profesional ya integre el equipo.** Más estricto, pero obliga a armar el equipo antes de cada primera consulta.

**Mostrarle al profesional solo el nombre del paciente, sin sumarlo al equipo.** Deja turnos con pacientes cuya ficha no puede abrir, justo cuando tiene que atenderlos.

**Tipos de sesión fijos en el código.** Rompe la regla 11: cada clínica los nombra distinto.
