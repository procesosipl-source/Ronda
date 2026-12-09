# 06 — Ausente, cancelación y reprogramación

Los tres finales de un turno que no termina en atención. Se distinguen porque **impactan distinto**: en la asistencia, en el consumo de la autorización y en el cobro.

## Los tres casos

```mermaid
flowchart TD
    T["Turno programado o confirmado"] --> Q{"¿Qué pasó?"}

    Q -->|"El paciente avisa antes"| CAN["Cancelado"]
    Q -->|"No vino y no avisó"| AUS["Ausente"]
    Q -->|"Se corre a otro día"| REP["Reprogramado"]
    Q -->|"La clínica no puede atender"| CCL["Cancelado por la institución"]

    CAN --> LIB["Libera la franja"]
    CAN --> NOA["No cuenta como ausencia del paciente"]
    CAN --> NOC["No consume la autorización"]

    AUS --> NOLIB["La franja ya pasó"]
    AUS --> SIA["Cuenta en el indicador de asistencia"]
    AUS --> CONS{"¿La obra social<br/>descuenta el ausente?"}
    CONS -->|Según configuración| SI["Consume la autorización"]
    CONS -->|Según configuración| NO["No la consume"]

    REP --> NUE["Se crea el turno nuevo,<br/>vinculado al original"]
    REP --> ORI["El original queda como Reprogramado,<br/>no se borra"]

    CCL --> AVI["Hay que avisarle al paciente"]
    CCL --> NOSI["No cuenta como ausencia del paciente"]

    classDef aud fill:#FFF1E6,stroke:#B8520A,color:#B8520A
    class CAN,AUS,REP,CCL aud
```

Que el ausente consuma o no la autorización **varía entre obras sociales**, así que es configuración de la institución, no un `if` en el código.

## Quién marca qué

| Acción | Dirección | Coordinación / Administración / Recepción | Profesional |
|---|---|---|---|
| Cancelar | Sí | Sí | Sus turnos |
| Marcar ausente | Sí | Sí | Sus turnos |
| Reprogramar | Sí | Sí | Sus turnos |
| Cancelar por la institución | Sí | Sí | Sus turnos |

Toda cancelación pide **motivo** (texto libre) y si la pidió el paciente o la decidió la institución. Es lo que después permite distinguir "el paciente abandonó" de "la clínica no pudo atender". Solo se cancelan o reprograman turnos Programados o Confirmados ([ADR 0010](../decisiones/0010-bloqueos-feriados-cancelar-y-reprogramar.md)).

## Ausente automático

Al cerrar el día, los turnos que quedaron en Programado o Confirmado y ya pasaron se marcan como Ausente, con el usuario "sistema". Recepción puede corregirlos después: la corrección queda registrada.

Cómo quedó ([ADR 0013](../decisiones/0013-asistencia-y-ausentes.md), decidido el 09/12/2026):

- **La hora de cierre es de cada institución** (23:00 al empezar). La base revisa cada 15 minutos y cierra a cada una a su hora.
- **"Corregir: sí vino".** Si el paciente vino y nadie lo marcó, el ausente pasa a Atendido, con motivo obligatorio. Lo hacen quien maneja la agenda y el profesional del turno, hasta los días que fije la institución (7 al empezar). Queda que estaba ausente, quién lo corrigió y por qué.
- **El ausente sin aviso descuenta de la autorización; la cancelación con aviso, no** (decidido el 09/12/2026). Será un ajuste de cada obra social, que por defecto descuenta; se programa con Autorizaciones.

```mermaid
flowchart LR
    T["Turno Programado o Confirmado<br/>que nadie marcó"] -->|"hora de cierre<br/>de la institución"| A["Ausente<br/>(marcado por el sistema)"]
    A -->|"Corregir: sí vino<br/>con motivo, dentro del plazo"| AT["Atendido<br/>(corregido)"]
    A -->|"pasado el plazo"| X["🔒 Queda Ausente"]

    classDef bloq fill:#FDECEA,stroke:#B42318,color:#B42318
    class X bloq
```

## Caminos que la base impide

```mermaid
flowchart LR
    A["Turno ya Atendido"] -->|se intenta cancelar| B["🔒 Rechazado"]
    C["Cancelación sin motivo"] --> D["🔒 Rechazado"]
    E["Se intenta borrar un turno"] --> F["🔒 Rechazado: se marca, no se borra"]
    G["Ausente pasa a Atendido<br/>sin la función de corregir"] --> H["🔒 Rechazado"]
    I["Se cambia el motivo<br/>de una corrección"] --> J["🔒 Rechazado"]

    classDef bloq fill:#FDECEA,stroke:#B42318,color:#B42318
    class B,D,F,H,J bloq
```

## Auditoría

Cada cancelación con su motivo, cada ausente (y quién lo marcó, o si fue el sistema) y cada reprogramación con el turno de origen y el de destino.

## Reglas de `CLAUDE.md` que aplican

- **6** — cancelar y reprogramar marcan; nunca borran.
- **7** — todo va a `audit_log`.
- **11** — si el ausente consume la autorización es configuración por obra social.

## En camino

- El paciente cancela o pide reprogramar desde el mensaje de WhatsApp — etapa 8.1. Se puede recorrer como **vista previa** en el prototipo. Pedir reprogramar **no** reprograma solo: deja el turno marcado y Recepción lo resuelve, porque el horario nuevo depende de la agenda del profesional. Cancelar por WhatsApp cuenta como cancelación con aviso, no como ausente.

## Relacionados

[05 — El día del turno](05-dia-del-turno.md) · [18 — Autorización](18-autorizacion.md)
