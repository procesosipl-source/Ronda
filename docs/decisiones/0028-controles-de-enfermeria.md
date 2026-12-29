# 0028 — Controles de enfermería

Fecha: 29/12/2026 · Estado: aceptada · Flujo: [16](../flujos/16-control-de-enfermeria.md) · Sigue a: [0014](0014-evolucion-borrador-y-firma.md), [0027](0027-ronda-de-administracion.md)

## Contexto

Enfermería registra los signos vitales y el estado general del paciente internado varias veces por turno, desde el celular. En AppSheet los controles vivían en tablas aparte, que un script consolidaba después en una "historia clínica unificada", y quedaban filas sin origen claro. El flujo 16 pide un solo modelo de registro clínico. También pide que los rangos de alerta sean configuración de cada institución.

## Decisión

1. **Un control es una evolución.** Firmar un control (`record_nursing_control`) hace todo en una sola operación (regla 10):
   - crea una `clinical_note` ya firmada, con la disciplina de quien firma (Enfermería) y la huella de siempre;
   - el texto incluye los signos vitales y los fuera de rango, así que la huella también los cubre;
   - guarda en `nursing_control` los valores, para poder marcarlos y listarlos.

   Las dos filas no cambian más. Una corrección se hace con una adenda, que Enfermería puede agregar a sus propios controles: `written_by_me` ahora incluye el rol Enfermería. El control aparece en la HC cronológica con la franja de Enfermería, sin pasos extra.
2. **Quién firma:**
   - Enfermería, y solo de pacientes internados. Con otro paciente, la base lo rechaza y lo registra como acceso denegado.
   - Hace falta una ficha de profesional vinculada al usuario, de disciplina Enfermería, para que la firma tenga nombre y matrícula como cualquier otra evolución. Si no la tiene, el mensaje le pide a Dirección que la cargue.
   - Dirección y los profesionales ven los controles, pero no los firman.
3. **Ven los controles** quienes leen la historia clínica de ese paciente: Dirección, Coordinación, el equipo tratante y Enfermería con los internados. Administración no.
4. **Rangos de alerta** (`vital_sign_range`, regla 11): TA máxima y mínima, temperatura, frecuencia cardíaca y saturación.
   - Cada institución nace con valores por defecto y Dirección los cambia en Configuración, con el antes y el después en la auditoría.
   - El control guarda qué signos quedaron fuera de rango con los rangos de ese momento: cambiar un rango después no reescribe los controles anteriores.
5. **El aviso a la guardia:**
   - un control fuera de rango queda en la auditoría como `vital_sign_alert`;
   - al firmarlo, la pantalla avisa en el momento;
   - la pestaña Controles de la ronda muestra arriba los fuera de rango de las últimas 24 horas.
6. **Hora del control:** la carga Enfermería; por defecto es la hora actual. No puede ser futura ni de hace más de 12 horas.
7. **El control va en el módulo Enfermería y medicación** (`medication`).
8. **Pantallas:**
   - Ronda → pestaña Controles: los internados con su último control y Cargar control.
   - Ficha del paciente: Controles de enfermería de los últimos 7 días.
   - Configuración: Rangos de alerta de enfermería.

## Alternativas descartadas

- **Una tabla de controles separada de la HC:** repite el problema de AppSheet y obliga a juntar dos historias.
- **Un control como borrador y firma en dos pasos, como la evolución:** el control se carga con el paciente adelante y se firma en el momento. No hay texto largo que redactar.
- **Rangos fijos en el código:** cada institución usa otros umbrales (regla 11).

## Pendiente

- Avisar a la guardia por notificación, además de la pantalla.
- Gráfico de la evolución de los signos vitales.
