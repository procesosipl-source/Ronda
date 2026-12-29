# 0021 — Reglas de cobertura

Fecha: 29/12/2026 · Estado: aceptada · Flujo: [17](../flujos/17-que-prestacion-se-presenta.md)

## Contexto

Qué prestación se le presenta a la obra social por cada paciente. En AppSheet eran fórmulas anidadas. El flujo 17 pide una tabla de reglas ordenadas, con "No definido" cuando ninguna coincide y una excepción por paciente con motivo.

## Decisión

1. **`coverage_rule`**, ordenada por `position`. Gana la primera que coincide. Cada regla mira:
   - la obra social (cualquiera, es igual a o es distinta de una);
   - uno o varios estados, en `coverage_rule_status` (si no tiene ninguno, vale cualquier estado);
   - la modalidad;
   - la frecuencia semanal mínima.

   El resultado es una prestación o "la prestación del estado del paciente".
2. **Una regla no se edita: se reemplaza.** Guardar una regla existente da de baja la vieja y crea otra en la misma posición, con `replaces_id`. Así queda la historia completa, sin `UPDATE` sobre las condiciones ni `DELETE` de los estados. Un trigger impide editarla en el lugar. Mover una regla solo cambia la posición.
3. **"La prestación del estado"** sale de `patient_status.service_id`, que se configura por estado. Si una regla con ese resultado coincide y el estado no tiene prestación, el resultado es No definido. No se sigue con la regla siguiente: la regla coincidió y lo que falta es configuración.
4. **`patient_status.is_billable`** dice qué estados se facturan y piden autorización. Por defecto son Admisión y En tratamiento. Lo usan "A pedir" (semana 25) y la prefacturación (semana 26). Es configuración y no un código fijo en las funciones (regla 11).
5. **Frecuencia semanal:** los turnos que no se cancelaron ni se reprogramaron en las 4 semanas que terminan en la fecha, dividido 4 y redondeado hacia arriba. Con una sola semana, un feriado cambiaría la prestación.
6. **Modalidad:** por ahora es siempre Ambulatorio. La semana 34 (ingreso a internación) reescribe `private.patient_modality` para mirar las internaciones.
7. **Datos a una fecha:** la obra social, el estado y la excepción se miran en la fecha que se consulta, no hoy. Así la prefacturación de un mes pasado usa lo que regía ese mes.
8. **Excepción** (`coverage_exception`): una prestación para un paciente, con motivo obligatorio y vigencia desde una fecha. Cargar otra cierra la anterior el día antes. Se termina con motivo y nunca se borra. Siempre se muestra con la etiqueta "Excepción" y con lo que habría dado la regla. Queda en la auditoría.
9. **Permisos (flujo 17):**
   - Editar las reglas y los estados: Dirección.
   - Cargar excepciones: Dirección y Administración.
   - Ver la prestación de un paciente: Dirección, Administración y su equipo tratante (`patient_service_on`).
   - Las reglas las ven todos los miembros: son configuración, no datos de pacientes.
10. Las reglas se ven en Prestaciones y tarifario, debajo del tarifario. La prestación que corresponde se ve en la ficha del paciente, debajo de la cobertura.

## Alternativas descartadas

- **Editar la regla en el lugar.** Se pierde qué regla regía cuando se facturó un mes, y los estados de la regla habría que borrarlos.
- **Guardar los estados en un arreglo `uuid[]`.** No admite claves foráneas compuestas (regla 1).
- **Frecuencia de la semana de la fecha.** Un feriado o una cancelación cambiaría la prestación de todo el mes.
- **Seguir con la regla siguiente cuando el estado no tiene prestación.** Escondería un error de configuración detrás de otra prestación.
