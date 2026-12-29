# Archivos de ejemplo del importador

Son datos **ficticios** (regla 8), armados para mostrar el reporte de conflictos del importador (flujo 23, ADR 0024). Ninguno corresponde a una persona real.

## `pacientes-ejemplo.csv`

| Fila | Qué muestra |
|---|---|
| Ana Ficticia | "O.S.E.P." se reconoce sola como OSEP: no importan los puntos ni las mayúsculas |
| Bruno Ejemplo | La obra social escrita de otra forma y el estado "PREADMISON": hay que mapearlos |
| Ana María Ficticia | Documento repetido en el archivo: se unifica antes de cargar |
| Carla Prueba | DNI inválido y fecha de nacimiento imposible |
| Darío Inventado | Particular, sin afiliado: entra bien |

Para que entre todo, se mapean los dos textos de Bruno y se borran la fila repetida y la de Carla. Si se corre de nuevo, los que ya están se saltean.

## `autorizaciones-ejemplo.csv`

Se importa después de los pacientes y usa la prestación "Consulta psicológica", que tiene que existir en Prestaciones y tarifario. Muestra cuatro casos:

- una autorizada que entra bien;
- una solicitada que entra bien;
- un documento sin paciente, que da conflicto;
- una de Particular, que da conflicto porque Particular no lleva autorización; además figura autorizada sin cantidad.
