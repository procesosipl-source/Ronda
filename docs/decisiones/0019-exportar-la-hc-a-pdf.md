# 0019 — Exportar la historia clínica a PDF

- **Fecha:** 23 de diciembre de 2026
- **Estado:** Aceptada
- **Afecta a:** Semana 21. Flujo [10](../flujos/10-consultar-y-exportar-hc.md). Usa la [0016](0016-hc-cronologica-y-auditoria-de-lectura.md) y la [0017](0017-documentos-del-paciente.md).

## Contexto

En la app AppSheet el PDF de la HC se regeneraba y reemplazaba, y eso le quitaba valor probatorio. El flujo 10 pide una foto fechada: cada exportación es un documento nuevo, con quién la pidió, cuántos registros incluye y la huella de cada uno, registrada en la auditoría antes de generarse. Los documentos de la HC van adentro: las imágenes en su fecha y los PDF como anexos al final.

## Decisión

1. **Exporta quien lee la HC completa**: Dirección, Coordinación y el equipo tratante vigente. Quien dejó el equipo (ve solo lo que firmó) no exporta.
2. **`start_clinical_record_export()` registra antes de generar.** Controla el permiso, cuenta evoluciones, adendas y documentos, crea la fila en `clinical_record_export` y escribe "Exportó la historia clínica" en la auditoría. El intento sin permiso queda como acceso denegado.
3. **El PDF lo arma la Edge Function `export-clinical-record`.** Lee todo con la sesión de quien pide, así que el PDF tiene exactamente lo que la base le deja ver. Orden del más viejo al más nuevo:
   - la evolución, en el día de la sesión, con disciplina, matrícula, hora de firma, huella y adendas debajo;
   - el documento, en la fecha del papel (si se cargó ese día, a la hora de carga; si no, al principio del día);
   - imágenes JPG y PNG adentro; los PDF como "Anexo N" con carátula, y sus páginas al final;
   - no salen borradores ni documentos anulados.
4. **Foto fechada:** el PDF se guarda en el bucket privado `clinical-record-exports` con la huella SHA-256 del archivo, y no se reemplaza nunca. Lo entrega la función con un enlace de dos minutos. La aplicación no tiene políticas sobre ese bucket.
5. **Dependencia nueva: `pdf-lib`**, solo dentro de la Edge Function (`npm:pdf-lib@1.17.1`). Genera el PDF y además une PDF existentes, que es lo que piden los anexos. Las reglas de orden y de texto están en `supabase/functions/_shared/recordExport.ts` y se prueban con Vitest.

## Alternativas descartadas

- **Armar el PDF en el navegador.** No une PDF de forma confiable, y el registro tiene que pasar en el servidor.
- **`jsPDF`.** No une PDF existentes.
- **Guardar la HC consolidada en una tabla.** Es lo que hacía AppSheet; la HC es una consulta, no una copia.

## Consecuencias y pendientes

- Las imágenes WebP no se pueden poner dentro del PDF: van como referencia ("se puede ver en Ronda").
- En esta PC, el entorno local de funciones (Docker) no puede bajar `pdf-lib` por un problema de certificados. La función se prueba en `ronda-dev-2`, desplegada con `supabase functions deploy --use-api`.
- Notas de enfermería y controles se suman a la exportación cuando lleguen (semanas 38 a 40).
