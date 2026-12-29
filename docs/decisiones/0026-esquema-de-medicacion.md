# 0026 — Esquema de medicación versionado, horarios como filas y tomas a demanda

Fecha: 29/12/2026 · Estado: aceptada · Flujo: [14](../flujos/14-esquema-de-medicacion.md) · Sigue a: [0002](0002-versionado-de-esquemas-de-medicacion.md), [0025](0025-internacion.md)

## Contexto

En la app de AppSheet el esquema se editaba directamente: al cambiar una dosis no quedaba registro de cuál regía antes, y los horarios eran columnas fijas (8, 12, 17 y 22). El ADR 0002 ya había decidido versionar los esquemas. Faltaba definir:

- quién indica la medicación;
- qué pasa el día del cambio;
- cómo se guardan los horarios y las tomas a demanda;
- qué pasa con los esquemas al egreso.

## Decisión

1. **Catálogos de la institución, nada de texto libre** (regla 11):
   - `medication`: nombre y presentación.
   - `medication_route`: las vías. Cada institución nace con cinco: VO, SL, IM, EV y SC.
   - El catálogo lo cargan Dirección y los profesionales que indican medicación.
2. **`medication_order` no se edita.** Cambiar un esquema (`change_medication_order`) hace todo en una sola operación:
   - cierra el esquema vigente con motivo "reemplazado";
   - crea la versión siguiente, con el mismo `lineage_id` y `replaces_id` apuntando a la anterior;
   - guarda en la auditoría el antes y el después.

   Un trigger rechaza cualquier otro cambio sobre la fila: solo se puede cerrar la vigencia, una vez. Hay una sola versión vigente por indicación.
3. **La vigencia es un instante (`timestamptz`), no un día.** Si la dosis cambia a las 15:00, las tomas de la mañana fueron de la versión anterior y las de la noche son de la nueva. `valid_to` es exclusivo, como en el ADR 0002. Con fechas, el día del cambio quedaría ambiguo.
4. **Horarios:**
   - `medication_order_time` guarda una fila por horario, con cualquier hora. No cambian: cambiar un horario es una versión nueva.
   - Una toma **a demanda** (`is_prn`) no lleva horarios y sí su indicación, por ejemplo "ante insomnio". La base exige las dos cosas.
5. **Quién indica:**
   - Indican Dirección y los profesionales del equipo tratante cuya disciplina tiene `discipline.can_prescribe`. Por defecto la tiene Psiquiatría, y cada institución puede configurarlo.
   - Cuando indica Dirección, elige el profesional que firma la indicación, que tiene que ser de una de esas disciplinas.
   - Enfermería administra pero no indica: la base lo rechaza y lo registra como acceso denegado.
6. **Quién ve:** Dirección, el equipo tratante y Enfermería mientras el paciente está internado (ADR 0025). Administración y Recepción, no.
7. **Internación:**
   - El esquema queda vinculado a la internación abierta, si la hay.
   - El egreso suspende los esquemas de esa internación con motivo "egreso", desde `private.on_discharge`.
   - La vista previa del egreso avisa cuántos esquemas quedan vigentes.
   - Un esquema ambulatorio sigue vigente hasta que alguien lo cambia o lo suspende, siempre con motivo.

## Alternativas descartadas

- **Editar la fila y guardar el historial aparte:** el registro "real" sería editable, y la ronda de administración (semana 38) tendría que reconstruir qué regía en cada toma.
- **Vigencia por día:** no resuelve un cambio a la tarde.
- **Horarios como arreglo en una columna:** se descartó para que la ronda pueda unir cada horario con su toma registrada sin desarmar arreglos.
- **Dejar indicar a cualquier profesional del equipo:** psicología o trabajo social no indican medicación. Con la marca en la disciplina, cada institución decide sin tocar código.

## Pendiente

- La ronda de administración y el registro de cada toma (semanas 38 y 39) se apoyan en las versiones y en los horarios de este ADR.
- El conteo de dosis pendientes al egreso (`pendingDoses`) llega con la ronda.
