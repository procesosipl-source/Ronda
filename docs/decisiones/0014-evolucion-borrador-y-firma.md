# 0014 — Evolución: borrador y firma

- **Fecha:** 9 de diciembre de 2026
- **Estado:** Aceptada
- **Afecta a:** Semana 16. Las adendas y el detalle de quién ve la historia clínica llegan en la semana 17. La historia clínica cronológica y la auditoría de lectura, en la 18.

## Contexto

El flujo [08 — Evolución diaria](../flujos/08-evolucion-diaria.md) y la regla 5 de `CLAUDE.md` piden que una evolución firmada no se modifique ni se borre nunca, que lo impida la base y que las correcciones vayan como adenda. Es un requisito legal (Leyes 26.529 y 27.706). Faltaba decidir:
- si Coordinación lee evoluciones;
- qué pasa con un borrador que nunca se firma;
- si se puede escribir sin turno.

## Decisión

1. **Tabla `clinical_note`.** Guarda paciente, profesional autor, turno (opcional), fecha de la sesión, texto y origen. El origen es `manual`, o `ai_draft` cuando llegue la etapa 8.4.
   - La aplicación solo la lee. Se escribe con tres funciones del servidor:
     - `save_clinical_note_draft`, para guardar un borrador;
     - `sign_clinical_note`, que guarda el texto final y firma en un solo paso;
     - `discard_clinical_note_draft`, para descartar un borrador.
2. **Escribe y firma el profesional del equipo tratante vigente, y solo la propia.** Si deja el equipo antes de firmar, el borrador ya no se firma. Cada intento sin permiso queda como acceso denegado.
3. **La firma guarda, y no cambian más:**
   - fecha y hora;
   - quién firmó;
   - **copia** del nombre, la disciplina y la matrícula del profesional en ese momento;
   - una **huella**: el SHA-256 del texto y sus datos, calculado con `pgcrypto`. Sirve para demostrar, por ejemplo en el PDF de la semana 21, que el texto no cambió desde la firma.
4. **Un trigger rechaza todo cambio a una evolución firmada,** aunque venga de la base misma, y ningún registro se borra. A un borrador no se le cambian el paciente, el profesional, el turno ni la fecha. Un borrador descartado tampoco se modifica.
5. **Quién lee:**
   - las firmadas: el equipo tratante vigente, Dirección y **Coordinación** (decidido el 09/12/2026);
   - Administración y Recepción: nunca;
   - el borrador: solo su autor.
6. **El borrador queda hasta que su autor lo firme o lo descarte** (decidido el 09/12/2026). No vence solo y no cuenta como evolución hecha. Descartar lo marca (regla 6) y queda en la auditoría.
7. **Se puede escribir sin turno** (decidido el 09/12/2026): un llamado, una interconsulta o una urgencia. Queda como "Registro sin turno", con la fecha de hoy. Con turno, la fecha es la del turno, y el turno tiene que estar en consulta o atendido. Cada turno admite una sola evolución activa por profesional.
8. **Pantallas:**
   - **Ficha del paciente → Evoluciones:** a todo el ancho, debajo de Equipo tratante y Próximos turnos.
   - **Mi día:**
     - el botón **Evolución** en la tarjeta En consulta;
     - el aviso **"Faltan evoluciones"**, con los turnos atendidos de los últimos 7 días sin evolución firmada.
   - Firmar pide una confirmación, porque no tiene vuelta atrás.
9. **Leer evoluciones todavía no queda en la auditoría.** Llega en la semana 18. Mientras tanto hay solo datos ficticios; antes de usar Ronda con pacientes reales tiene que estar.

## Alternativas descartadas

**Firmar con varias escrituras desde la pantalla** (guardar el texto, después marcar como firmada). Viola la regla 10: si falla a la mitad, queda una evolución a medio firmar.

**Que el borrador venza solo.** Se pierde texto clínico que el profesional quizás pensaba terminar. El aviso en Mi día alcanza para que no se olvide.

**Mostrar el nombre y la matrícula actuales del profesional en lugar de una copia.** Si después cambia su matrícula o su nombre, la evolución diría algo que no era cierto al firmar.

**Firma con certificado digital** (Ley 25.506). Queda para la consulta legal pendiente del contexto §8. Hoy la firma es electrónica: la persona conectada, con su usuario, y la huella del texto.
