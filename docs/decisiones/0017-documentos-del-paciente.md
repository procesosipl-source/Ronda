# 0017 — Documentos del paciente

- **Fecha:** 23 de diciembre de 2026
- **Estado:** Aceptada
- **Afecta a:** Semana 19. Sigue a la [0016](0016-hc-cronologica-y-auditoria-de-lectura.md). Flujos [24](../flujos/24-cargar-y-ver-documentos.md) y [10](../flujos/10-consultar-y-exportar-hc.md).

## Contexto

La app AppSheet tenía diez tablas `Doc_*` casi iguales. Ronda necesita una sola tabla de documentos, con un tipo que configura cada institución y que dice si el documento forma parte de la historia clínica. Un documento de la HC es tan sensible como una evolución: abrirlo tiene que quedar registrado, y nadie lo tiene que poder bajar por fuera de la pantalla.

Las decisiones de permisos las tomó Lucas el 15/12/2026. La forma de controlar la apertura cambió el 23/12/2026 (punto 5).

## Decisión

1. **Tipos de documento por institución** (`document_type`). Arranca con Estudio, Consentimiento, Orden médica, Informe y Otro, **los cinco de la HC**. Los configura solo Dirección; crear, cambiar y dar de baja quedan en la auditoría, con el antes y el después. Cambiar "Forma parte de la historia clínica" vale también para los documentos ya cargados de ese tipo, y la pantalla lo avisa.
2. **Quién ve y sube:**
   - De la HC: quien lee la HC (Dirección, Coordinación y el equipo tratante vigente).
   - Administrativos: quien ve al paciente (además, Administración y Recepción).
   - Quien no ve los de la HC recibe el aviso "Hay N documentos de la historia clínica que tu rol no puede ver". No se ocultan como si no existieran.
   - Enfermería se suma con Internación.
3. **Subir:** primero el archivo, al bucket privado `patient-documents` (PDF, JPG, PNG o WebP, hasta 10 MB), en `{institución}/{paciente}/{documento}`. Después `register_patient_document()` verifica que el archivo exista y que lo haya subido la misma persona, controla el permiso según el tipo, toma el tipo de archivo y el tamaño del archivo real y lo registra en la auditoría. La fecha del documento es la del papel y no puede ser futura.
4. **Anular, no borrar:** quien lo subió o Dirección, con motivo. El registro y el archivo se conservan; se ve tachado. No hay políticas de modificar ni borrar archivos en el bucket.
5. **Abrir pasa por la base, con un pase de dos minutos.** `open_patient_document()` controla el permiso, registra en la auditoría cada vez que alguien abre un documento de la HC (y el intento denegado) y deja un pase de dos minutos (`patient_document_access`). La política de lectura del bucket solo deja firmar el enlace del archivo a quien tiene un pase vigente. El enlace firmado vence en dos minutos.
6. **En la HC cronológica**, los documentos de la HC van en la fecha que figura en el papel, con un filtro "Documentos".

## Alternativas descartadas

- **Una Edge Function que firme el enlace con la clave secreta** (plan del 15/12). Funcionaba igual, pero sumaba un servicio más para desplegar y la clave secreta. Con el pase, todo el control vive en la base (regla 3) y se prueba con pgTAP, incluido que sin pase no se puede bajar nada.
- **Dejar firmar desde la pantalla los administrativos sin pasar por la función.** Dos caminos para lo mismo; con uno solo, la política del bucket es más simple: sin pase, nada.
- **Registrar primero y subir después.** Quedarían documentos registrados sin archivo si la subida falla. Al revés, un archivo sin registrar no lo puede abrir nadie.

## Consecuencias

- La exportación a PDF (semana 21) lee los archivos desde el servidor y no necesita pases.
- Los archivos subidos que no llegaron a registrarse quedan en el bucket sin poder abrirse. Si se acumulan, se limpian con una tarea programada.
