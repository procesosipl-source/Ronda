# 0020 — Prestaciones y tarifario con vigencias

- **Fecha:** 23 de diciembre de 2026
- **Estado:** Aceptada
- **Afecta a:** Semana 22. Primer paso de Coberturas y prefacturación. Lo usan las reglas de cobertura (semana 23) y la prefacturación (semana 26).

## Contexto

La app de Conexión tenía módulos con precios por obra social y su historial, pero los precios se pisaban en la misma fila. Para prefacturar un mes pasado hay que saber qué precio regía ese mes, aunque después haya cambiado. Precios y prestaciones varían entre instituciones (regla 11).

## Decisión

1. **Prestaciones** (`service`): catálogo de cada institución, con nombre, código opcional (el del nomenclador) y unidad: por sesión, por módulo, por día de internación u otra. Se dan de baja, no se borran.
2. **Tarifario** (`price_list_item`): precio de una prestación para una obra social, vigente desde una fecha.
   - `set_price()` carga el precio nuevo y cierra el vigente el día anterior, en un solo paso del servidor.
   - El precio nuevo tiene que regir después que el actual. Se puede cargar con fecha futura: la pantalla lo muestra como próximo precio.
   - La base impide dos precios vigentes a la vez (restricción de exclusión) y no deja cambiar un precio ni borrar el historial.
   - `private.price_on()` da el precio de una fecha, para la prefacturación.
3. **Quién:** prestaciones y precios los mantienen Dirección y Administración, con el módulo Obras sociales. Los precios los ven solo esos roles; el catálogo de prestaciones, toda la institución. Cada cambio queda en la auditoría, con el precio anterior y el nuevo.
4. **Pantalla:** sección nueva "Prestaciones y tarifario" en el bloque Administración del menú. Se elige la obra social y se ve cada prestación con su precio de hoy, el próximo si ya está cargado y el historial.

## Alternativas descartadas

- **Editar el precio en su fila.** Se pierde qué regía antes, y eso es justo lo que pide la prefacturación de meses pasados.
- **El tarifario dentro de la ficha de cada obra social** (lo que decía el plan). Para comparar o actualizar precios, es más cómodo ver todas las prestaciones de una obra social en una sola pantalla y pasar de una obra social a otra con un selector.
- **Un precio general de la prestación más ajustes por obra social.** Las obras sociales negocian cada precio por separado: un solo precio por prestación y obra social es más simple de leer y de auditar.
