# 0023 — Prefacturación del mes, exportación y cierre de período

Fecha: 29/12/2026 · Estado: aceptada · Flujo: [19](../flujos/19-prefacturacion-y-cierre.md)

## Contexto

A fin de mes hay que saber qué se le presenta a cada obra social y por cuánto, y después cerrar el mes para que nadie lo modifique. El flujo 19 pide:

- calcular la prefacturación por paciente: la prestación de las reglas, la cantidad consumida y el precio vigente;
- bloquear el cierre con "No definido";
- guardar una foto al cerrar;
- que la base rechace los cambios en un mes cerrado;
- que reabrir sea explícito, solo Dirección y con motivo.

## Decisión

1. **El cálculo vive en la base** (`private.billing_lines`). Entra cada paciente que tuvo un turno atendido en el mes o que estaba en un estado que se factura (`is_billable`) a la fecha de referencia. La fecha de referencia es el último día si el mes terminó, hoy si está en curso y el primero si es futuro. Por cada paciente se toman:
   - la prestación, con las reglas de cobertura (ADR 0021) a esa fecha;
   - la cantidad: sesiones atendidas; para un módulo, 1 si hubo atención; para un día de internación, los días internado. Esto último lo completa la semana 34; hoy da 0;
   - el precio vigente a esa fecha (ADR 0020).
2. **Mes futuro = estimación.** Se calcula frecuencia semanal × semanas del mes, con los precios de hoy. Se muestra "Estimado, no es una prefacturación" y "Total estimado". No se exporta ni se cierra.
3. **Qué bloquea el cierre:** No definido (como pide el flujo), y también la **falta de precio** o de **cobertura**. Es una decisión nuestra que va un poco más allá del texto del flujo, aplicando su propio criterio: bloquear solo lo que hace perder plata sin aviso. Un paciente sin precio se facturaría en $0 y nadie se enteraría.
4. **Cerrar es una sola operación** (`close_billing_period`, regla 10). En la misma transacción:
   - verifica que el mes terminó y que no hay nada para resolver;
   - pasa las autorizaciones Autorizadas del mes a Presentada ("cerrar es presentar");
   - guarda la foto en `billing_snapshot_line`: paciente, documento, afiliado, obra social, código, prestación, cantidad, precio e importe;
   - registra el evento con los totales y lo deja en la auditoría.

   Desde ahí, un mes cerrado muestra la foto, aunque después cambien los turnos, las reglas o los precios.
5. **Lo que la base rechaza en un mes cerrado:**
   - crear o cambiar turnos de ese mes;
   - pedidos nuevos o cambios en sus autorizaciones, salvo registrar el cobro (Presentada → Cobrada);
   - precios nuevos que rijan desde una fecha de un mes cerrado.

   Lo hacen tres triggers. Ningún camino puede saltearlos.
6. **Reabrir:** solo Dirección y con motivo. Las Presentadas que no se cobraron vuelven a Autorizada. La foto anterior no se borra: queda atada a su cierre en `billing_period_event`. Al volver a cerrar se guarda una foto nueva.
7. **Exportar:** la pantalla arma un archivo CSV que Excel abre directo: punto y coma, coma decimal y BOM. Se baja por obra social o todo junto. Cada exportación queda antes en la auditoría (`record_billing_export`). No hace falta ninguna dependencia nueva. El formato propio de cada obra social se configura más adelante (regla 11).
8. **Permisos:** ver, exportar y cerrar, Dirección y Administración; reabrir, solo Dirección (flujo 19). Las tres tablas tienen RLS de solo lectura para esos roles.
9. **Pantalla `/prefacturacion`:**
   - Abre en el mes pasado, que es el que se prefactura, con el mismo selector de mes de Autorizaciones.
   - Arriba, un aviso con el estado del mes.
   - "Para resolver": los pacientes con problema, con un enlace a su ficha y lo que hay que hacer.
   - Una tabla por obra social con su subtotal y el estado de la autorización, y el total del mes.

## Alternativas descartadas

- **Calcular en el navegador.** El cierre tiene que usar exactamente el mismo cálculo, y en el servidor (regla 10).
- **Bloquear solo con No definido.** Dejaría pasar pacientes en $0 sin aviso.
- **Una dependencia para generar .xlsx** (SheetJS o ExcelJS). Pesan en el navegador y un CSV bien armado alcanza para "bajado a Excel". Si una obra social pide .xlsx con un formato propio, se arma en una Edge Function, como el PDF de la HC.
- **Borrar la foto al reabrir.** Rompe la regla 6 y se pierde qué se presentó la primera vez.
