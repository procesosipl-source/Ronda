# 0013 — Asistencia y ausentes

- **Fecha:** 9 de diciembre de 2026
- **Estado:** Aceptada
- **Afecta a:** Semana 15. El descuento de la autorización se programa con Autorizaciones (semanas 22 en adelante).

## Contexto

El flujo [06 — Ausente, cancelación y reprogramación](../flujos/06-ausente-cancelacion-reprogramacion.md) pide que, al cerrar el día, los turnos que nadie marcó pasen solos a Ausente, y que Recepción pueda corregirlos después. Hacía falta decidir a qué hora se cierra el día, cómo se dispara el cierre y cómo se corrige un ausente que se ve recién al día siguiente, cuando "deshacer" ya no sirve porque solo funciona el mismo día ([ADR 0011](0011-el-dia-del-turno.md)).

## Decisión

1. **Cierre del día a las 23:00, configurable por institución** (decidido en la reunión del 09/12/2026). Va en `institution_setting.day_close_time` y lo cambia solo Dirección, desde Configuración, con `set_attendance_settings`. Queda en la auditoría.
2. **El cierre lo dispara `pg_cron`**, el reloj programado que trae Supabase. Corre `private.close_day()` cada 15 minutos. Cada vez marca Ausente los turnos Programados o Confirmados que ya terminaron, si su día ya pasó o si en su institución ya es la hora de cierre.
   - El turno queda con `no_show_by_system`. En la auditoría figura sin usuario, que la pantalla muestra como "Sistema".
   - La aplicación no puede llamar a `close_day`: no tiene permiso.
3. **"Corregir: sí vino"** (opción A, decidida el 09/12/2026). `correct_no_show` pasa un ausente a Atendido, con motivo obligatorio. Guarda quién, cuándo y por qué, y lo deja en la auditoría.
   - La hacen quien maneja la agenda y el profesional del turno.
   - Vale para los ausentes del sistema y los marcados a mano.
   - **El plazo es de cada institución** (decidido el 09/12/2026): `institution_setting.no_show_correction_days`, 7 días al empezar, de 1 a 60. Cuando exista el cierre del período de facturación, ese será además un límite.
   - El trigger de estados solo deja pasar de Ausente a Atendido desde esta función. La corrección no se modifica después.
4. **El ausente sin aviso descuenta de la autorización; la cancelación con aviso, no** (decidido el 09/12/2026). Por la regla 11 es un ajuste de cada obra social, que por defecto descuenta. Se programa con Autorizaciones, porque hoy no hay autorizaciones que descontar.
5. **Asistencia en la ficha del paciente.** Muestra los últimos 6 meses:
   - contadores que filtran: atendidos, ausentes, canceló el paciente y canceló la institución;
   - el porcentaje de asistencia, que es atendidos sobre atendidos más ausentes (las cancelaciones con aviso no cuentan);
   - la lista de turnos.

   No hay una tabla `attendance` para los turnos: la asistencia sale del estado del turno. La tabla del glosario queda para los encuentros grupales.
6. **Pruebas con usuarios: las hace IPL** (decidido el 09/12/2026). Los ajustes de Panel, Mi día y Sala de espera salen de esas pruebas.

## Alternativas descartadas

**Una Edge Function programada para el cierre.** Hace lo mismo con más piezas: una función aparte, su programación y la clave secreta guardada en otro lado. `pg_cron` corre adentro de la base, con la misma lógica probada con pgTAP.

**Una hora de cierre fija para todos.** Contradice la regla 11: una clínica que atiende hasta tarde necesita cerrar más tarde.

**Deshacer el ausente y avanzar paso a paso** (opción B). Obliga a cargar una llegada y una consulta con horas que no son reales.

**No corregir** (opción C). El indicador de asistencia queda mal y obliga a dar un sobreturno ficticio.
