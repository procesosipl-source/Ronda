# 08 — Evolución diaria

El registro clínico que escribe un profesional sobre un paciente. Es el proceso más delicado del sistema: **una evolución firmada no se modifica ni se borra nunca**. Las correcciones se agregan como adenda, a la vista.

Esto no es una convención del equipo: es un requisito legal (Ley 26.529 y Ley 27.706) y lo impone un trigger en la base.

## Estados

```mermaid
stateDiagram-v2
    direction LR
    [*] --> Borrador: el profesional empieza a escribir

    Borrador --> Borrador: solo su autor la edita
    Borrador --> Firmada: firma
    Borrador --> [*]: su autor la descarta

    Firmada --> Firmada: no se modifica nunca

    state "Firmada + adenda" as ConAdenda
    Firmada --> ConAdenda: su autor agrega una adenda
    ConAdenda --> ConAdenda: puede haber más de una

    note right of Borrador
        Solo la ve su autor.
        No cuenta como evolución hecha.
    end note

    note right of Firmada
        Queda cerrada: autor, matrícula,
        fecha, hora y huella del texto.
    end note
```

## El flujo completo

```mermaid
flowchart TD
    T["Turno Atendido"] --> AV["Aviso: falta la evolución"]
    AV --> ESC["Profesional escribe la evolución"]
    ESC --> DEC{"¿Firma ahora?"}
    DEC -->|No| BOR["Queda en borrador<br/>solo la ve su autor"]
    BOR --> ESC
    DEC -->|Sí| VAL{"¿Es del equipo tratante<br/>de este paciente?"}
    VAL -->|No| NO["🔒 Rechazado y registrado<br/>como acceso denegado"]
    VAL -->|Sí| FIR["Se firma: autor, matrícula,<br/>fecha, hora y huella"]
    FIR --> AUD["Queda en audit_log"]
    AUD --> HC["Aparece en la historia clínica<br/>y el aviso desaparece"]

    HC --> ERR{"¿Hay que corregir algo?"}
    ERR -->|Sí| ADE["Se agrega una adenda<br/>debajo, con su propia firma"]
    ERR -->|Se intenta editar| BLO["🔒 El trigger lo rechaza"]
    ADE --> AUD2["Queda en audit_log"]

    classDef aud fill:#FFF1E6,stroke:#B8520A,color:#B8520A
    classDef bloq fill:#FDECEA,stroke:#B42318,color:#B42318
    class FIR,AUD,ADE,AUD2 aud
    class NO,BLO bloq
```

## Quién puede qué

| Acción | Dirección y Coordinación | Administración y Recepción | Profesional del equipo | Otro profesional | Enfermería |
|---|---|---|---|---|---|
| Ver la evolución firmada | Sí | **No** | Sí | No | Solo de internados |
| Ver un borrador | No | No | Solo el propio | No | Solo el propio |
| Escribir una evolución | No | No | Sí | No | Nota de enfermería |
| Editar un borrador | No | No | Solo el propio | No | Solo el propio |
| Firmar | No | No | Sí, la propia | No | Sí, la propia |
| Agregar adenda | No | No | Solo a la propia, aunque deje el equipo | No | Solo a la propia |
| Modificar una firmada | **Nadie** | **Nadie** | **Nadie** | **Nadie** | **Nadie** |

Dirección y Coordinación leen pero no escriben, salvo que además atiendan: Coordinación se sumó el 09/12/2026 ([ADR 0014](../decisiones/0014-evolucion-borrador-y-firma.md)). Administración no ve contenido clínico, y cada intento de escribir queda registrado.

Cómo quedó en la semana 16 ([ADR 0014](../decisiones/0014-evolucion-borrador-y-firma.md)):

- **El borrador queda hasta que su autor lo firme o lo descarte.** No vence solo. Mi día avisa los turnos atendidos de los últimos 7 días sin evolución firmada.
- **Se puede escribir sin turno** (un llamado, una interconsulta): queda como "Registro sin turno", con la fecha de hoy. Con turno, una sola evolución activa por profesional.
- **Si el profesional deja el equipo tratante, ya no firma su borrador.**
- **La firma copia** nombre, disciplina y matrícula del momento, y guarda la huella del texto.

Cómo quedó en la semana 17 ([ADR 0015](../decisiones/0015-adendas-y-quien-ve-la-hc.md)):

- **La adenda tiene borrador y firma,** como la evolución. Queda debajo de la original, a la vista. Su huella incluye la de la evolución.
- **Quien deja el equipo tratante ve solo las evoluciones que firmó,** con sus adendas, y les puede seguir agregando adendas. No ve el resto de la HC. Las encuentra en Pacientes → "Pacientes que atendiste antes".
- **Abrir la ficha de un paciente ajeno** muestra que no integra el equipo y queda en la auditoría como acceso denegado.
- **Enfermería** (solo internados y nota de enfermería) llega con Internación.

## Lo que hace la base, no la pantalla

| Regla | Cómo se garantiza |
|---|---|
| Una firmada no se edita | Trigger `before update`: si la fila ya estaba firmada, error |
| Una firmada no se borra | Trigger `before delete`: error siempre |
| Un borrador lo edita solo su autor | Política RLS por `created_by` |
| Solo el equipo tratante ve la evolución | Política RLS que cruza con `care_team_member` vigente (más quien la firmó) |
| La adenda no reemplaza nada | Tabla aparte (`clinical_note_addendum`) con FK a la evolución; trigger que impide tocar una firmada |
| Abrir una ficha ajena queda registrado | Función `open_patient_record`, que decide el acceso y audita la negativa |

La huella (`hash` del texto firmado) permite mostrar en el PDF que el contenido no cambió desde la firma.

## Auditoría

Se registra: ver la evolución, firmarla, agregar adenda, exportar la historia clínica y **todo intento de acceso denegado**.

## Reglas de `CLAUDE.md` que aplican

- **5** — historia clínica inalterable. Es la razón de ser de este flujo.
- **3** — la restricción vive en el trigger y en RLS, no en la pantalla.
- **6** — un borrador descartado se marca, no se borra.
- **7** — lectura, firma, adenda y exportación van a `audit_log`.
- **10** — firmar es una operación del servidor, no varias escrituras desde el frontend.

## En camino

- Borrador armado por IA desde notas o audio — etapa 8.4. **La IA propone; el profesional revisa y firma. La IA nunca firma.** Se puede recorrer como **vista previa** en el prototipo (Nueva evolución → Dictar con IA):

```mermaid
flowchart TD
    N["Nueva evolución"] --> D["Dictar con IA"]
    D --> C{"¿El paciente aceptó<br/>que se use IA en esta sesión?"}
    C -->|No| NO["🔒 No se puede dictar.<br/>Se escribe a mano"]
    C -->|Sí| REG["Se registra el consentimiento"]
    REG --> G["El profesional dicta.<br/>La IA arma un borrador ordenado"]
    G --> B["El borrador queda en el campo<br/>de texto, marcado como hecho con IA"]
    B --> R["El profesional lo revisa y lo corrige"]
    R --> T{"¿Tildó 'Revisé el borrador'?"}
    T -->|No| NOF["🔒 No se puede firmar"]
    T -->|Sí| F["Firma el profesional"]
    F --> HC["En la HC y en el PDF:<br/>'Borrador asistido por IA,<br/>revisado por quien firma'"]

    classDef aud fill:#FFF1E6,stroke:#B8520A,color:#B8520A
    classDef bloq fill:#FDECEA,stroke:#B42318,color:#B42318
    class REG,F aud
    class NO,NOF bloq
```

  - El borrador se puede guardar sin firmar. Para firmarlo después, se vuelve a pedir la confirmación de que se revisó.
  - La evolución guarda que su origen fue un borrador con IA (`origin = ai_draft`), además de quién la firmó. Ese dato no se puede borrar.
  - Antes de construirlo hace falta la consulta legal del contexto §8: consentimiento del paciente, condiciones del proveedor de IA sobre uso y retención de datos, y transferencia internacional. Grabar la sesión es opcional y necesita consentimiento explícito en cada sesión.
