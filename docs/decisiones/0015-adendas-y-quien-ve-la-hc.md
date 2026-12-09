# 0015 — Adendas y quién ve la historia clínica

- **Fecha:** 9 de diciembre de 2026
- **Estado:** Aceptada
- **Afecta a:** Semana 17. Sigue a la [0014](0014-evolucion-borrador-y-firma.md). La auditoría de lectura llega en la semana 18; Enfermería, con Internación.

## Contexto

La regla 5 de `CLAUDE.md` dice que una evolución firmada no cambia: las correcciones se agregan como adenda, a la vista. Faltaba decidir:
- si la adenda tiene borrador;
- qué ve un profesional cuando deja el equipo tratante de un paciente;
- si puede corregir lo que firmó después de irse del equipo.

Hasta la semana 16, quien dejaba el equipo dejaba de ver todo, incluso lo que había escrito. Además, si abría la ficha de un paciente ajeno, la pantalla decía "no encontrado" y el intento no quedaba registrado.

## Decisión

1. **Tabla `clinical_note_addendum`,** vinculada a la evolución firmada y a su paciente con una clave foránea compuesta. La aplicación solo la lee. Se escribe con tres funciones del servidor:
   - `save_clinical_note_addendum_draft`;
   - `sign_clinical_note_addendum`;
   - `discard_clinical_note_addendum_draft`.
2. **La adenda tiene borrador y firma,** igual que la evolución (decidido el 09/12/2026).
   - El borrador lo ve solo su autor.
   - Cada evolución tiene a lo sumo un borrador de adenda a la vez.
   - Firmar pide confirmación.
   - La firma guarda copia del nombre, la disciplina y la matrícula, y una huella SHA-256. La huella **incluye la huella de la evolución original**, así que la adenda queda atada a ese texto firmado.
   - Un trigger rechaza todo cambio a una adenda firmada, y ninguna se borra.
3. **Agrega adendas solo quien firmó la evolución, aunque ya no integre el equipo tratante** (decidido el 09/12/2026). Le alcanza con seguir siendo profesional de la institución: la corrección es responsabilidad de quien escribió.
4. **Quien deja el equipo tratante sigue viendo solo las evoluciones que firmó, con sus adendas** (decidido el 09/12/2026).
   - No ve al paciente ni el resto de la historia clínica.
   - Lo encuentra en **Pacientes → "Pacientes que atendiste antes"**.
   - Si deja la institución, deja de ver todo, incluidos sus borradores.
   - Un borrador de evolución que dejó sin firmar ya no se firma: solo lo puede descartar.
5. **La adenda firmada la ve quien puede ver la evolución:** el equipo tratante vigente, Dirección, Coordinación y quien la firmó.
6. **Abrir la ficha pasa por una función del servidor (`open_patient_record`).** Dice si la persona ve la ficha completa, solo lo que firmó, o nada.
   - Si no ve nada, el intento queda en la auditoría como acceso denegado, con el paciente.
   - La pantalla le dice al profesional que no integra el equipo tratante y que pida acceso a Dirección o Coordinación.
7. **Enfermería,** con la regla "solo de internados" y la nota de enfermería, **llega con Internación** (semanas 33 a 42).

## Alternativas descartadas

**Adenda sin borrador** (se escribe y se firma en un paso). Era más simple, pero las correcciones clínicas a veces llevan tiempo, y así queda igual que la evolución.

**Que quien deja el equipo no vea nada, como hasta la semana 16.** El profesional pierde acceso a lo que escribió y no puede corregirlo si encuentra un error.

**Que quien deja el equipo siga viendo toda la HC.** Contradice la regla de que solo el equipo tratante vigente ve la historia clínica.

**Registrar el acceso denegado desde la pantalla.** La pantalla se puede saltear. Por eso lo registra la función del servidor que decide el acceso.
