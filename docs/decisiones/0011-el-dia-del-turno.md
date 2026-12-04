# 0011 — El día del turno y el Panel de turnos

- **Fecha:** 4 de diciembre de 2026
- **Estado:** Aceptada
- **Afecta a:** Semana 13 en adelante. "Mi día" y "Sala de espera" en el celular (semana 14) y los ausentes automáticos (semana 15) usan estas mismas funciones.

## Contexto

El flujo [05 — El día del turno](../flujos/05-dia-del-turno.md) y la pantalla [Panel del día](../pantallas/panel-del-dia.md) piden seguir al paciente desde que confirma hasta que se va, con la hora de cada paso para calcular la espera y la duración de la consulta. Hacía falta decidir quién mueve cada paso, qué pasa con los errores de un clic y dónde empieza a trabajar Recepción.

## Decisión

1. **Cada paso guarda su hora** en el turno: `confirmed_at` y `confirmed_via` (teléfono, mostrador o WhatsApp), `arrived_at`, `started_at`, `finished_at` y `no_show_at`.
2. **Una función del servidor por paso** (`advance_appointment`): Confirmar, Marcar llegada, Hacer pasar, Finalizar y Marcar ausente. Controla el permiso, el estado de origen y las reglas del paso:
   - La llegada se marca solo el día del turno.
   - El ausente se marca solo cuando la hora del turno ya pasó.
   - Confirmar pide de dónde vino la confirmación.
   Cada paso queda en la auditoría con el estado de origen y el de destino.
3. **Quién hace qué** (flujo 05):
   - Marcar llegada: Dirección, Coordinación, Administración y Recepción.
   - Confirmar, Hacer pasar, Finalizar y Ausente: los mismos y, además, el profesional en sus turnos.
4. **Deshacer el último paso** (decidido el 04/12/2026): solo el último, solo si se hizo hoy, con motivo obligatorio y auditado. La llegada la deshace quien la puede marcar.
   - **Atendido no se deshace**, como pide el flujo 05.
   - Volver atrás solo se puede desde la función de deshacer: el trigger de estados lo rechaza en cualquier otro caso, aunque sea la base misma la que lo intente.
5. **Panel de turnos.** Es el inicio de Recepción y Administración (si no tienen además otro rol con Inicio).
   - Lista del día agrupada por dónde está el paciente: En consulta, En sala de espera, Por llegar y Ausentes. Un solo botón por fila según el estado.
   - Contadores que filtran: en sala de espera, espera de más de 15 minutos y sin confirmar.
   - Columna derecha: "Profesionales hoy" y "Para resolver hoy".
   - Botones del encabezado: "Nuevo turno" y "Bloquear horario" abren un modal en el mismo panel (decidido el 04/12/2026).
   - La espera se recalcula sola cada medio minuto y la lista se vuelve a leer cada minuto.
6. **Lo que espera a otros módulos.** La columna Cobertura muestra solo la obra social. Las etiquetas de autorización ("Sesión 5 de 12", "Vence 2 oct") y el contador de autorizaciones llegan con Autorizaciones. "Evoluciones sin escribir" llega con Historia clínica.

## Alternativas descartadas

**No deshacer nada** (el flujo 05 al pie de la letra). Un clic equivocado en "Marcar llegada" obligaría a cancelar y dar un turno nuevo, y la espera quedaría mal medida.

**Deshacer cualquier paso, cualquier día.** Permite reescribir la historia de un turno; con los indicadores de puntualidad eso no es confiable.

**Una función genérica "cambiar estado".** Más corta, pero cada paso tiene su permiso y sus reglas; con una sola función esas reglas terminan en la pantalla.

**Que "Nuevo turno" lleve a la Agenda.** Más simple, pero Recepción pierde el panel justo cuando hay gente esperando en el mostrador.
