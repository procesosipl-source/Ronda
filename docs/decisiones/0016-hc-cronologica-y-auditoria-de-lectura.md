# 0016 — Historia clínica cronológica y auditoría de lectura

- **Fecha:** 15 de diciembre de 2026
- **Estado:** Aceptada, con un pendiente (ver "Pendiente")
- **Afecta a:** Semana 18. Sigue a la [0015](0015-adendas-y-quien-ve-la-hc.md). Flujos [10](../flujos/10-consultar-y-exportar-hc.md) y [22](../flujos/22-acceso-y-auditoria.md).

## Contexto

Desde la semana 16, leer evoluciones no quedaba en la auditoría. La regla 7 de `CLAUDE.md` y el flujo 22 piden poder responder "¿quién abrió la historia clínica de este paciente y cuándo?". Hay que tenerlo antes de usar Ronda con pacientes reales.

Faltaba decidir:
- qué cuenta como "leyó la HC";
- cómo evitar que la auditoría se llene de filas repetidas;
- si la lectura se registra desde la pantalla o si se cierra la lectura directa de las tablas.

El equipo de IPL no dejó comentarios en el informe de avance. Las decisiones las tomó Lucas el 15/12/2026.

## Decisión

1. **"Vio la historia clínica" se registra al abrir el panel Historia clínica de un paciente.** Es la acción nueva `clinical_record_viewed`, con el paciente como registro afectado. El detalle dice si vio toda la HC o solo las evoluciones que firmó, porque dejó el equipo tratante.
2. **Una sola fila por rato.** Si la misma persona vuelve a abrir la misma HC, con el mismo acceso, dentro de los 30 minutos, no se registra otra vez. El rato es configuración de cada institución: `institution_setting.record_view_audit_minutes`, de 1 a 1440 minutos. Por ahora lo cambia IPL; todavía no tiene pantalla.
3. **El registro lo hace `record_clinical_record_view()`, una función del servidor que la pantalla llama al abrir el panel.**
   - La función decide si la persona puede ver la HC, con las mismas reglas de la semana 17.
   - Si no puede, devuelve `false` y lo registra como acceso denegado. También cuando el intento viene de otra institución: queda en la auditoría de la institución del paciente.
   - La pantalla carga las evoluciones recién después de que el registro sale bien.
4. **La HC cronológica se arma en la pantalla**, con lo que la base deja leer a cada uno (RLS):
   - evoluciones firmadas, en el día de la sesión, con sus adendas debajo;
   - cambios de estado del paciente;
   - los borradores propios van aparte, arriba, porque no son parte de la HC.

   Cada evolución lleva la franja del color de su disciplina y el texto en la tipografía clínica (`docs/diseno.md`). Se puede filtrar por disciplina. El filtro es de presentación: no cambia qué se puede ver.
5. **Auditoría para Dirección: filtros por paciente y por persona.**
   - El de paciente se busca por nombre o documento. Desde la ficha, Dirección llega con el paciente ya elegido.
   - El de persona lista a todos los que aparecen en la auditoría, aunque ya no sean miembros. Sale de `audit_people()`, que corre con los permisos de quien la llama: solo Dirección recibe algo.
   - Cada fila muestra el paciente afectado.
6. **Tipos de documento por defecto para la semana 19:** Estudio, Consentimiento, Orden médica, Informe y Otro. Cada institución los puede cambiar.

## Pendiente

**Una lectura hecha por fuera de la pantalla no queda registrada.** Las tablas `clinical_note` y `clinical_note_addendum` se siguen leyendo directamente, con RLS. Quién **puede** leer lo sigue decidiendo la base. Pero alguien con su usuario puede llamar a la API sin pasar por la pantalla, y PostgreSQL no registra las consultas de lectura. Esto choca en parte con las reglas 3 y 7.

Se eligió así para no cambiar esta semana cómo se leen las evoluciones. **Hay que resolverlo antes de usar Ronda con pacientes reales.** El camino es la alternativa descartada de abajo: que la HC de otros se lea solo con una función que registra la lectura.

## Alternativas descartadas

**Cerrar la lectura directa y leer la HC de otros solo con una función que registra la lectura.** Es lo más seguro: no se puede leer sin que quede registrado. Pedía cambiar ahora la RLS de evoluciones y adendas y pasar el panel a esa función. Se dejó para más adelante (ver "Pendiente").

**Registrar cada evolución que se abre.** Da más detalle, pero genera mucho volumen y necesita una pantalla para abrir cada evolución por separado.

**Registrar al abrir la ficha del paciente.** Anota también a quien solo entró a ver datos de contacto. Esa persona puede no haber mirado la HC.

**Registrar cada apertura, sin rato.** Recargar la página o volver de otra pantalla repetiría la fila, y una auditoría que nadie puede leer deja de servir (flujo 22).

**Armar la línea de tiempo con una función de la base.** No suma seguridad, porque cada lectura ya pasa por RLS, y obligaba a repetir en la función las reglas de quién ve qué.
