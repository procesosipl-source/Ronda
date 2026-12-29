# 0025 — Internación: camas, ingreso, días autorizados, prórrogas y egreso

Fecha: 29/12/2026 · Estado: aceptada · Flujos: [11](../flujos/11-ingreso-a-internacion.md), [12](../flujos/12-dias-autorizados-y-prorroga.md), [13](../flujos/13-egreso-de-internacion.md)

## Contexto

Es el módulo que separa a Ronda de los productos para profesionales independientes. Los flujos piden:

- habitaciones y camas, donde una cama tiene una sola ocupación abierta;
- un ingreso que cambie varias cosas a la vez (modalidad, acceso de Enfermería, turnos);
- días autorizados calculados, con aviso y prórroga;
- un egreso que libere la cama y avise lo pendiente sin bloquear.

## Decisión

1. **Sede → habitación (`room`) → cama (`bed`).** Las mantienen Dirección y Administración desde Internación, con el módulo `inpatient`. Se dan de baja, no se borran. Una cama ocupada no se da de baja.
2. **`admission`** es el episodio: ingreso, tipo (voluntaria o involuntaria), motivo, quién la indicó, obra social al ingresar, días autorizados y egreso. Hay una sola abierta por paciente. **`bed_occupancy`** guarda quién estuvo en cada cama: se cierra al cambiar de cama o al egreso, nunca se borra. Un trigger impide cerrar una ocupación fuera de esas dos funciones ("liberar la cama sin registrar el egreso" se rechaza).
3. **Ingresar es una operación** (`admit_patient`, Dirección y Administración, regla 10): verifica que el paciente no esté internado y que la cama esté libre (con bloqueo), crea la internación y la ocupación, y lo registra en la auditoría. Sin días autorizados y con una obra social que no es Particular, queda **pendiente de autorización**, que es la urgencia del flujo 11.
4. **Los efectos salen de la internación abierta, no se copian:**
   - `patient_modality` da Internación (ADR 0021), así que las reglas de cobertura ya distinguen la modalidad.
   - `can_read_patient` y `can_read_clinical_notes` suman a Enfermería mientras el paciente está internado. Al egresar deja de verlo solo, sin pasos extra.
   - Un trigger no deja dar turnos ambulatorios a un internado.
   - `patient_inpatient_days` cuenta los días del mes para la prefacturación (ADR 0023): el de ingreso cuenta y el de egreso no.
5. **Días (flujo 12), calculados:**
   - transcurridos = hoy (o el egreso) − ingreso;
   - autorizados = los del ingreso + las prórrogas aprobadas;
   - aviso con `institution_setting.inpatient_days_warning` días o menos (5 por defecto);
   - rojo al agotarse.

   Exceder no bloquea nada. El aviso se ve en el mapa de camas y en la ficha. `inpatient_alerts()` queda lista para mostrar el aviso también en el Panel de turnos.
6. **Prórroga** (`admission_extension`): se pide con días y motivo clínico, y se responde aprobada (con los días) o rechazada (con motivo). No hay dos pedidos abiertos a la vez. Una respondida no cambia. El informe que la respalda lo escribe el profesional como evolución.
7. **Internación involuntaria (Ley 26.657):** el tipo queda en el ingreso, y cada comunicación obligatoria se registra en `involuntary_communication` (a quién, cuándo, detalle; solo inserción). **El encuadre normativo exacto sigue pendiente de validar con especialistas** (contexto-proyecto §8). Por eso no se fijaron plazos ni destinatarios en el código.
8. **Egreso** (`discharge_patient`, regla 10). Lo registran Dirección, Administración y el equipo tratante; Enfermería solo un retiro voluntario (flujo 13). Primero muestra lo pendiente (evoluciones sin firmar; la semana 36 suma los esquemas de medicación) y no bloquea. Cierra la ocupación y la internación, y lo registra en la auditoría. `private.on_discharge` es el punto donde la semana 36 suspende los esquemas con motivo "egreso". La epicrisis se escribe y se firma como una evolución (ADR 0014), sin una tabla aparte.
9. **Quién ve qué:**
   - Mapa de camas: Dirección, Coordinación, Administración y Enfermería lo ven entero.
   - Profesional: ve sus pacientes; del resto, "Ocupada".
   - Cambio de cama: Dirección, Administración y Enfermería.
10. Internación suma a Administración en el menú, porque registra los ingresos (flujo 11). La ficha del paciente muestra la internación abierta o la última.

## Alternativas descartadas

- **Guardar la modalidad en el paciente y cambiarla al ingresar y al egresar.** Son dos datos que pueden quedar desfasados. Calculada desde la internación, siempre coincide.
- **Sumar a Enfermería al equipo tratante al ingresar.** Habría que acordarse de sacarla al egreso, y Enfermería no es un profesional asignado: es el turno de guardia.
- **Bloquear el egreso si hay evoluciones sin firmar.** El flujo 13 lo descarta: un retiro voluntario a las tres de la mañana no se puede frenar.
- **Cargar los días a mano.** En las planillas se desactualizaban (flujo 12).
