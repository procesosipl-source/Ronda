# 0022 — Autorizaciones de obras sociales y tablero mes por mes

Fecha: 29/12/2026 · Estado: aceptada · Flujo: [18](../flujos/18-autorizacion.md), [06](../flujos/06-ausente-cancelacion-reprogramacion.md)

## Contexto

La autorización es el pedido a la obra social para poder cobrar la atención de un paciente en un mes. Reemplaza a la "App de Conexión" de AppSheet. El flujo 18 define:

- los estados: Solicitada → Autorizada o No autorizada → Presentada → Cobrada;
- que el consumo se calcula, no se carga;
- el aviso 15 días antes del vencimiento;
- un tablero de un mes por vez, de 5 meses atrás a 3 adelante, con una columna "A pedir".

## Decisión

1. **`payer_authorization`**: la tabla no se llama `authorization` porque es una palabra reservada de PostgreSQL. Hay un pedido por paciente, mes y prestación (`period` es siempre el día 1). No se borra.
2. **Estados con control de la base.** Un trigger rechaza los saltos que no corresponden; por ejemplo, Solicitada → Cobrada da error. Los saltos válidos son:
   - Solicitada → Autorizada o No autorizada.
   - No autorizada → Solicitada (se vuelve a pedir, con el respaldo como motivo).
   - Autorizada → Presentada y Presentada → Autorizada: solo los usan el cierre y la reapertura del período (semana 27).
   - Presentada → Cobrada.

   Una Presentada no cambia cantidad, vencimiento ni número.
3. **Historial y auditoría desde el trigger.** Cada cambio de estado inserta una fila en `payer_authorization_history` y otra en `audit_log`. El motivo lo pasa la función con `set_config('app.authorization_reason')`. Así ningún camino puede saltearse el registro.
4. **La prestación sale de las reglas de cobertura** (ADR 0021), resueltas a la fecha del mes. Si da No definido, no se puede pedir: primero hay que resolverlo. La obra social es la del paciente en ese mes, y Particular no lleva autorización.
5. **Consumo calculado** (`private.authorization_consumed`): son los turnos atendidos del mes, más los ausentes si la obra social los descuenta. `payer.no_show_consumes_authorization` vale sí por defecto, que es lo decidido el 09/12/2026 (ADR 0013). La cancelación con aviso nunca descuenta. Exceder lo autorizado se permite y se marca como "Excedida, a resolver".
6. **Avisos:**
   - "Vence en menos de 15 días" o "Vencida".
   - "Agotada" o "Excedida".
   - "Sin respuesta": una Solicitada del mes en curso o de uno pasado. Los pedidos hechos con anticipación no son urgentes.
7. **A pedir:** pacientes en un estado que se factura (`patient_status.is_billable`), con una obra social que no es Particular y sin pedido para ese mes. Se muestra en el mes en curso y en los futuros; en los meses que terminaron ya no se pide. Si un paciente da No definido, aparece marcado y no se puede pedir.
8. **Permisos:**
   - Pedir, avanzar y cobrar: Dirección y Administración.
   - Ver una autorización: ellas y el equipo tratante del paciente, por RLS y `patient_authorizations`.
   - El historial y el tablero: solo Dirección y Administración.
   - Enfermería no las ve.
9. **Pantalla `/autorizaciones`:** selector de mes ‹ › (es el mismo que va a usar Prefacturación) y una columna por estado más "A pedir". En el celular, las columnas van una debajo de otra. Tocar una tarjeta abre el detalle con las acciones de su estado y el historial.
10. **Panel de turnos:** se suma el cuarto contador de la especificación, "autorizaciones por vencer", que lleva al tablero. Es el pendiente de la semana 13.

## Alternativas descartadas

- **Guardar el consumo.** Era una de las fuentes de error de las planillas. Se calcula de los turnos.
- **Bloquear el exceso.** En la práctica pasa; esconderlo sería peor (flujo 18).
- **Pasar a Presentada a mano.** Presentar es cerrar el período (flujo 19). Si se pudiera a mano, habría autorizaciones presentadas sin una prefacturación cerrada que las respalde.
- **Vincular cada turno con una autorización.** El consumo por mes, paciente y obra social alcanza para "N de M" sin pedirle a Recepción un dato más al dar el turno. Si una obra social pide el vínculo por turno, se suma después.
