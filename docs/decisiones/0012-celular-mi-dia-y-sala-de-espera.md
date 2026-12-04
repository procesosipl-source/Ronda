# 0012 — El celular: barra de abajo, Mi día y Sala de espera

- **Fecha:** 4 de diciembre de 2026
- **Estado:** Aceptada
- **Afecta a:** Toda la aplicación en pantallas de menos de 900 px. Mi día suma la evolución cuando llegue la historia clínica (semanas 16 a 21).

## Contexto

Las maquetas `mi-dia-celular-profesional` y `sala-de-espera-celular-recepcion` ([docs/pantallas](../pantallas/panel-del-dia.md)) muestran una barra fija abajo. `docs/diseno.md` decía que en el celular el menú pasaba a una barra horizontal desplazable arriba. Profesionales y recepción usan el celular parados, con una mano y entre pacientes: lo importante tiene que quedar al alcance del pulgar.

## Decisión

1. **Barra fija abajo en el celular** (decidido el 04/12/2026). Cuatro accesos:
   - la pantalla de inicio de la persona (Panel, Mi día o Inicio),
   - Agenda y Pacientes, si los ve,
   - **Más**: una hoja desde abajo con el resto del menú, el usuario, la institución y Salir.

   Arriba queda un encabezado chico, con el símbolo y la institución. Se actualizó `docs/diseno.md`.
2. **Con qué pantalla empieza cada persona:**
   - Dirección, Coordinación y Enfermería, en Inicio.
   - Recepción y Administración, en el Panel de turnos.
   - Profesional, en **Mi día**.

   Con varios roles gana el primero de esa lista.
3. **Mi día es el inicio del profesional en el celular y en la PC** (decidido el 04/12/2026). En la PC se ve en una columna centrada. Muestra:
   - la tarjeta "En consulta", con Finalizar y Ver ficha,
   - la tarjeta "Siguiente": primero quien ya espera; si nadie espera, el próximo turno, con Hacer pasar si llegó,
   - la lista "Más tarde", con los bloqueos de su agenda.

   "Semana" lleva a su Agenda. El botón Evolución y el aviso de evoluciones sin escribir llegan con la historia clínica.
4. **Sala de espera = el Panel de turnos en el celular.** Misma dirección (`/panel`) y mismos datos; debajo de 900 px se muestra en tarjetas:
   - Buscador por nombre o DNI, que busca en todo el día.
   - Selector Esperando · Por llegar · En consulta.
   - Un botón grande por tarjeta, y "•••" abre el turno con el resto de las acciones.
   - Botón fijo "Nuevo turno".
5. **Sin cambios en la base.** Las dos pantallas usan las funciones de la semana 13 (ADR 0011): los permisos siguen en el servidor.

## Alternativas descartadas

**Mantener la barra de arriba.** Con diez secciones, la barra desplazable esconde la mitad y queda lejos del pulgar.

**Mi día solo en el celular.** Obliga al profesional a usar dos pantallas distintas para lo mismo según el dispositivo.

**Una dirección aparte para Sala de espera.** Duplica el panel y obliga a mantener dos listas del mismo día.
