# 0008 — Duración de los turnos y disponibilidad calculada

- **Fecha:** 4 de diciembre de 2026
- **Estado:** Aceptada
- **Afecta a:** Semana 10 en adelante. Los turnos (semana 11) y los bloqueos y feriados (semana 12) se restan de esta disponibilidad.

## Contexto

La app AppSheet tenía miles de franjas de agenda generadas de antemano. El flujo [04 — Agendar un turno](../flujos/04-agendar-un-turno.md) pide lo contrario: que la disponibilidad se calcule a partir de los horarios del profesional, y que cambiar un horario cambie la agenda al instante. Para partir un horario en franjas hace falta saber cuánto dura un turno, y la regla 11 dice que eso es configuración.

## Decisión

1. **La duración es de la clínica, y cada profesional puede tener la suya.** `institution_setting.default_appointment_minutes` arranca en 45 minutos. `professional.appointment_minutes` es opcional: vacío significa que usa la de la clínica. Las dos van de 5 a 480 minutos.
2. **`institution_setting`** es la tabla de configuración general de cada institución, con una fila por institución que la base crea sola. La aplicación no la escribe directo: la duración se cambia con `set_default_appointment_minutes`, solo Dirección, y queda en la auditoría con el valor anterior y el nuevo.
3. **Disponibilidad calculada en la base.** `professional_availability(institución, profesional, desde, hasta)` toma los horarios que rigen cada día y los parte en franjas de la duración que corresponde. Si un horario no es múltiplo de la duración, el último pedazo no se ofrece. Devuelve día, hora de inicio y de fin, el instante exacto (en hora de Mendoza) y la sede. Consulta hasta 6 semanas por vez.
4. **Quién ve qué agenda.** Dirección, Coordinación, Administración y Recepción ven la de cualquier profesional. Profesional ve solo la suya (la ficha vinculada a su usuario). Lo decide la función en la base (`private.can_view_agenda`); a quien no puede ver, le devuelve la agenda vacía.

## Alternativas descartadas

**Duración por disciplina.** Era una opción razonable (psiquiatría suele hacer controles más cortos), pero en la práctica la diferencia es de cada profesional. Si hace falta, se puede sumar más adelante como un nivel intermedio.

**Duración en cada horario.** Más flexible (por ejemplo, admisiones largas a la mañana), pero complica la carga de horarios y nadie lo pidió. Se puede sumar sin romper nada.

**Generar las franjas en una tabla.** Es lo que hacía AppSheet. Hay que regenerarlas con cada cambio de horario o de duración, y se desincronizan.

**Calcular la disponibilidad en la pantalla.** Es posible, pero la misma cuenta la van a necesitar el alta de turnos y los recordatorios, y la seguridad tiene que vivir en la base (regla 3).
