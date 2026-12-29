# 0027 — Ronda de administración, hora real de la toma y corrección

Fecha: 29/12/2026 · Estado: aceptada · Flujo: [15](../flujos/15-ronda-de-administracion.md) · Sigue a: [0026](0026-esquema-de-medicacion.md)

## Contexto

Es el proceso con más riesgo clínico, y el más apurado: si registrar una toma cuesta más que anotarla en un papel, enfermería vuelve al papel. El flujo 15 pide:

- un toque para el caso normal;
- la hora real cuando se registra tarde, sin obligar a mentirla;
- tres horas distintas: la prevista, la de administración y la de registro;
- un motivo cuando la toma no se administró;
- corregir una hora mal cargada sin borrar lo anterior.

## Decisión

1. **`medication_administration` es de solo inserción** (reglas 5 y 7). Un trigger rechaza cualquier cambio o borrado.
   - Una corrección es un registro nuevo con `replaces_id` y motivo. El anterior sigue, y la pantalla lo muestra tachado con quién lo registró.
   - Las correcciones forman una cadena sin ramas: cada registro se corrige una sola vez, y lo que se corrige es siempre el vigente.
2. **Cada toma apunta a la versión del esquema** que regía en el horario previsto (ADR 0026). Si el esquema cambia después, el registro no se mueve.
3. **Las tomas previstas se calculan, no se guardan.** Salen de los esquemas vigentes, sus horarios y las internaciones abiertas, para cada día (`private.scheduled_doses`). Una toma prevista se registra una sola vez: lo garantiza un índice único.
4. **Ventanas, en la configuración de cada institución** (regla 11):
   - se registra desde 60 minutos antes del horario previsto (`medication_early_minutes`);
   - pasados 30 minutos, la toma figura **Atrasada** y se pide la hora real (`medication_late_minutes`);
   - la hora de administración no puede ser futura ni anterior a 120 minutos antes del horario (`medication_backdate_minutes`).

   La base vuelve a controlar todo lo que la pantalla avisa.
5. **A demanda:** se registra cuando hace falta, sin horario previsto, con una hora de las últimas 24 horas que sea posterior a la indicación.
6. **No administrada:** se registra con un motivo de una lista fija: rechazo del paciente, permiso de salida, suspendida por la guardia u otro. "Otro" pide escribirlo. La lista sale del flujo 15 y es igual para todas las instituciones; si alguna necesita otra, se pasa a un catálogo.
7. **Permisos:**
   - registran y corrigen la hora Dirección y Enfermería;
   - ven la ronda Dirección, Enfermería y el equipo tratante;
   - Psiquiatría indica, pero no registra tomas;
   - Administración no ve la ronda.

   La ronda es solo de internación: un paciente sin internación abierta no admite registros.
8. **Pantalla para el celular (`/ronda`).** Está en la barra de abajo de Enfermería.
   - Arriba, los horarios del día con los pendientes de cada uno. La pantalla se abre en el horario con tomas abiertas.
   - Para cada toma: Administrada (un toque) o Administrada… (pide la hora, si está atrasada), No administrada y Otra hora.
   - Antes de la ventana, el botón dice "Desde las 07:00".
   - Si la carga fue bastante después de la toma, se lee "Administrada 08:05 · registrada 09:40".
9. **La ficha muestra las tomas de los últimos 7 días**, con las no administradas resaltadas y las corregidas tachadas. El egreso avisa las tomas de hoy que ya pasaron y no se registraron.

## Alternativas descartadas

- **Generar de antemano las filas de cada toma del día:** obliga a regenerarlas cuando cambia un esquema y deja filas "pendientes" que nadie pidió. Calcularlas da siempre lo que rige.
- **Corregir editando la hora con historial aparte:** viola el criterio de registro clínico (regla 5).
- **Permitir cambiar el estado (administrada ↔ no administrada) en la corrección:** el flujo 15 lo deja para más adelante. Por ahora solo se corrige la hora.

## Pendiente

- Mostrar las tomas en la HC cronológica, además del panel de la ficha.
- Avisar al médico que indicó cuando una toma no se administró.
