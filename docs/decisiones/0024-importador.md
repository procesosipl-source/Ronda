# 0024 — Importador de pacientes y autorizaciones

Fecha: 29/12/2026 · Estado: aceptada · Flujo: [23](../flujos/23-alta-de-institucion.md)

## Contexto

Para dar de alta a una institución que viene de otro sistema (Di Ferro viene de AppSheet) hay que traer sus pacientes y sus autorizaciones. El flujo 23 pide un importador **repetible**: se corre, se mira el reporte de conflictos, se corrige el origen y se vuelve a correr, nunca a mitad de camino. Los conflictos que siempre aparecen son:

- DNI duplicados o inválidos;
- obras sociales escritas de muchas formas;
- estados con variantes ("PREADMISON");
- registros huérfanos.

## Decisión

1. **El archivo lo lee la pantalla; valida la base.** La pantalla lee el CSV (punto y coma o coma, con comillas), reconoce las columnas por nombre ("DNI", "Documento", "Nro. documento"…) y manda las filas como JSON a `import_patients` o `import_authorizations`. Toda la validación es de la base y usa las mismas reglas que el alta a mano (`validate_patient_fields`).
2. **Primero el reporte, después la carga.** "Revisar" corre sin cargar y devuelve, por fila, si se va a crear, si ya está o qué conflictos tiene. "Cargar" aparece solo cuando no queda ningún conflicto.
3. **Todo o nada:** si una sola fila tiene error, no se carga ninguna, aunque se pida cargar.
4. **Repetible:** lo que ya está (el mismo documento, o el mismo paciente, mes y prestación) se saltea y se informa. Correrlo dos veces no duplica nada.
5. **Mapeos guardados** (`import_mapping`). Un texto que no coincide con el catálogo se muestra en una lista y se le dice a qué corresponde. Queda guardado para las corridas siguientes, que es lo que hace repetible el proceso. Antes de pedir un mapeo, la base compara sin acentos, puntos, espacios ni mayúsculas ("O.S.E.P." = "OSEP"), y para las obras sociales también por código RNOS.
6. **Autorizaciones importadas:** entran con su estado (Solicitada, Autorizada, No autorizada o Presentada) y el historial dice "Importado". Las cobradas se importan como Presentada y el cobro se registra en Ronda, porque el importador no trae fechas ni importes de cobro. Un mes cerrado no recibe autorizaciones nuevas, como en el uso normal.
7. **Cada corrida queda registrada** en `import_run`, con el reporte completo, y en la auditoría, aplique o no. La tabla es de solo inserción.
8. **Lo corre Dirección**, desde Configuración → Importar datos. Es parte del alta de la institución.
9. **Límite de 5.000 filas por corrida.** Un archivo más grande se parte.
10. **Archivos de ejemplo ficticios** en `docs/importador/`, con un conflicto de cada tipo. El test de pantalla lee el de pacientes.
11. **Las evoluciones históricas** ("histórico no firmado", flujo 23) no entran en esta semana. Se suman si Di Ferro las trae, con su marca de importadas y sin firma en nombre de nadie.

## Alternativas descartadas

- **Cargar las filas buenas y reportar las malas.** Deja la institución a medio importar y el segundo intento duplica o choca (flujo 23: "nunca a mitad de camino").
- **Leer Excel (.xlsx) en el navegador.** Suma una dependencia pesada. AppSheet y Google Sheets exportan CSV.
- **Una Edge Function que reciba el archivo.** No agrega seguridad, porque la validación ya está en la base, y suma una pieza más.
- **Mapear con una lista fija de variantes en el código.** Las variantes son de cada institución (regla 11).
