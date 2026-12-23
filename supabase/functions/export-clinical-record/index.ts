// Edge Function: exportar la historia clínica de un paciente a PDF (flujo 10, ADR 0019).
//
// Quién decide: la base. Primero start_clinical_record_export, con la sesión de quien pide, controla el
// permiso y deja la exportación en la auditoría ANTES de generar nada. Después las evoluciones, adendas y
// documentos se leen con esa misma sesión: el PDF tiene exactamente lo que la base le deja ver.
// La clave del servidor se usa solo para bajar los archivos de los documentos, guardar el PDF en su
// bucket privado y firmar un enlace de dos minutos. Nunca está en el navegador (regla 4).

import { createClient } from 'npm:@supabase/supabase-js@2'
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from 'npm:pdf-lib@1.17.1'
import {
  buildExportEntries,
  dateLabel,
  licenseLabel,
  mendozaDateTimeLabel,
  pdfSafeText,
  wrapText,
  type ExportAddendum,
  type ExportDocument,
  type ExportNote,
} from '../_shared/recordExport.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
}

// Página A4, en puntos.
const pageWidth = 595.28
const pageHeight = 841.89
const margin = 50
const contentWidth = pageWidth - margin * 2
const ink = rgb(0.13, 0.13, 0.13)
const gray = rgb(0.42, 0.42, 0.42)
const orange = rgb(0.72, 0.32, 0.04)

/** Escribe renglones de arriba hacia abajo y agrega páginas cuando hace falta. */
class Writer {
  page: PDFPage
  y = pageHeight - margin
  constructor(private readonly doc: PDFDocument) {
    this.page = doc.addPage([pageWidth, pageHeight])
  }
  ensure(height: number) {
    if (this.y - height < margin + 20) {
      this.page = this.doc.addPage([pageWidth, pageHeight])
      this.y = pageHeight - margin
    }
  }
  text(text: string, font: PDFFont, size: number, color = ink, indent = 0) {
    const width = contentWidth - indent
    for (const line of wrapText(pdfSafeText(text), width, (s) => font.widthOfTextAtSize(s, size))) {
      this.ensure(size * 1.4)
      this.page.drawText(line, { x: margin + indent, y: this.y - size, size, font, color })
      this.y -= size * 1.4
    }
  }
  gap(height: number) {
    this.y -= height
  }
  rule() {
    this.ensure(10)
    this.page.drawLine({ start: { x: margin, y: this.y - 4 }, end: { x: pageWidth - margin, y: this.y - 4 }, thickness: 0.5, color: rgb(0.85, 0.85, 0.85) })
    this.y -= 10
  }
  image(image: PDFImage) {
    const scale = Math.min(contentWidth / image.width, 380 / image.height, 1)
    const width = image.width * scale
    const height = image.height * scale
    this.ensure(height + 6)
    this.page.drawImage(image, { x: margin, y: this.y - height, width, height })
    this.y -= height + 6
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Pedido no válido.' }, 405)

  const authorization = req.headers.get('Authorization')
  if (authorization === null) return json({ error: 'Tenés que iniciar sesión.' }, 401)

  const url = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !anonKey || !serviceKey) return json({ error: 'El servidor no está bien configurado.' }, 500)

  const body = (await req.json().catch(() => null)) as { institutionId?: unknown; patientId?: unknown } | null
  if (body === null || typeof body.institutionId !== 'string' || typeof body.patientId !== 'string') {
    return json({ error: 'Faltan datos de la exportación.' }, 400)
  }
  const institutionId = body.institutionId
  const patientId = body.patientId

  const asCaller = createClient(url, anonKey, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } })
  const admin = createClient(url, serviceKey, { auth: { persistSession: false } })

  // 1. Permiso y auditoría, antes de generar.
  const start = await asCaller.rpc('start_clinical_record_export', { p_institution_id: institutionId, p_patient_id: patientId })
  if (start.error !== null) {
    console.error('start_clinical_record_export', start.error.message)
    return json({ error: 'No pudimos exportar la historia clínica. Probá de nuevo.' }, 500)
  }
  if (start.data === null) return json({ error: 'No podés exportar la historia clínica de este paciente. El intento quedó registrado en la auditoría.' }, 403)
  const exportId = start.data as string

  // 2. Lo que la base le deja ver a quien pide.
  const [patient, institution, me, notes, addenda, documents] = await Promise.all([
    asCaller.from('patient').select('first_name, last_name, chosen_name, document_type, document_number, birth_date').eq('institution_id', institutionId).eq('id', patientId).single(),
    asCaller.from('institution').select('name').eq('id', institutionId).single(),
    asCaller.auth.getUser(authorization.replace(/^Bearer /, '')),
    asCaller
      .from('clinical_note')
      .select('id, session_date, signed_at, body, signed_professional_name, signed_discipline_name, signed_license_kind, signed_license_province, signed_license_number, content_hash, appointment_id, group_session_id')
      .eq('institution_id', institutionId)
      .eq('patient_id', patientId)
      .not('signed_at', 'is', null),
    asCaller
      .from('clinical_note_addendum')
      .select('id, clinical_note_id, signed_at, body, signed_professional_name, content_hash')
      .eq('institution_id', institutionId)
      .eq('patient_id', patientId)
      .not('signed_at', 'is', null),
    asCaller
      .from('patient_document')
      .select('id, title, document_date, created_at, mime_type, storage_path, document_type:document_type(name, is_clinical_record), uploader:user_profile!patient_document_created_by_profile_fkey(full_name)')
      .eq('institution_id', institutionId)
      .eq('patient_id', patientId)
      .is('deleted_at', null),
  ])
  const failed = [patient, institution, notes, addenda, documents].find((r) => r.error !== null)
  if (failed !== undefined || me.error !== null) {
    console.error('lectura', failed?.error?.message ?? me.error?.message)
    return json({ error: 'No pudimos leer la historia clínica. Probá de nuevo.' }, 500)
  }

  const requesterName = await admin.from('user_profile').select('full_name').eq('id', me.data.user.id).single()
  const recordDocuments: ExportDocument[] = (documents.data ?? [])
    .filter((d) => (d.document_type as { is_clinical_record: boolean } | null)?.is_clinical_record === true)
    .map((d) => ({
      id: d.id,
      title: d.title,
      document_date: d.document_date,
      created_at: d.created_at,
      mime_type: d.mime_type,
      storage_path: d.storage_path,
      type_name: (d.document_type as { name: string } | null)?.name ?? '',
      uploader_name: (d.uploader as { full_name: string } | null)?.full_name ?? null,
    }))
  const entries = buildExportEntries((notes.data ?? []) as ExportNote[], (addenda.data ?? []) as ExportAddendum[], recordDocuments)

  // 3. El PDF.
  const pdf = await PDFDocument.create()
  pdf.setTitle('Historia clínica')
  pdf.setProducer('Ronda')
  const regular = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const clinical = await pdf.embedFont(StandardFonts.TimesRoman)
  const w = new Writer(pdf)

  const p = patient.data
  const patientName = `${p.chosen_name ?? p.first_name} ${p.last_name}`
  const issuedAt = new Date().toISOString()
  const noteCount = entries.filter((e) => e.kind === 'note').length
  const addendumCount = entries.reduce((n, e) => n + (e.kind === 'note' ? e.addenda.length : 0), 0)

  w.text('Historia clínica', bold, 20)
  w.gap(4)
  w.text(patientName, bold, 14)
  if (p.chosen_name !== null) w.text(`Nombre en el documento: ${p.first_name} ${p.last_name}`, regular, 10, gray)
  w.text(`${p.document_type === 'dni' ? 'DNI' : p.document_type === 'passport' ? 'Pasaporte' : 'Documento'} ${p.document_number} · Nacimiento ${dateLabel(p.birth_date)}`, regular, 10, gray)
  w.text(institution.data.name, regular, 10, gray)
  w.gap(8)
  w.text(`Emitida el ${mendozaDateTimeLabel(issuedAt)} (hora de Mendoza) por ${requesterName.data?.full_name ?? 'una persona de la institución'}.`, regular, 10)
  w.text(
    `Incluye ${noteCount} ${noteCount === 1 ? 'evolución firmada' : 'evoluciones firmadas'}, ${addendumCount} ${addendumCount === 1 ? 'adenda' : 'adendas'} y ${recordDocuments.length} ${recordDocuments.length === 1 ? 'documento' : 'documentos'} de la historia clínica.`,
    regular,
    10,
  )
  w.text(`Es una foto fechada de la historia clínica: no la reemplaza. Exportación ${exportId}.`, regular, 9, gray)
  w.gap(6)
  w.rule()

  const annexes: { annex: number; document: ExportDocument }[] = []
  for (const entry of entries) {
    w.gap(6)
    if (entry.kind === 'note') {
      const n = entry.note
      const kind = n.group_session_id !== null ? 'Encuentro grupal' : n.appointment_id === null ? 'Registro sin turno' : 'Sesión'
      w.ensure(60)
      w.text(`${dateLabel(n.session_date)} · ${kind}`, bold, 11, orange)
      w.text(`${n.signed_professional_name ?? ''}${n.signed_discipline_name !== null ? ` · ${n.signed_discipline_name}` : ''} · ${licenseLabel(n.signed_license_kind, n.signed_license_province, n.signed_license_number)}`, regular, 9, gray)
      w.gap(2)
      w.text(n.body, clinical, 11)
      w.text(`Firmada el ${mendozaDateTimeLabel(n.signed_at)} · huella ${n.content_hash ?? ''}`, regular, 7.5, gray)
      for (const a of entry.addenda) {
        w.gap(4)
        w.text(`Adenda del ${mendozaDateTimeLabel(a.signed_at)} · ${a.signed_professional_name ?? ''}`, bold, 9.5, ink, 14)
        w.text(a.body, clinical, 10.5, ink, 14)
        w.text(`huella ${a.content_hash ?? ''}`, regular, 7.5, gray, 14)
      }
    } else {
      const d = entry.document
      w.ensure(40)
      w.text(`${dateLabel(d.document_date)} · Documento: ${d.title}`, bold, 11, orange)
      w.text(`${d.type_name} · subido por ${d.uploader_name ?? 'alguien'} el ${mendozaDateTimeLabel(d.created_at)}`, regular, 9, gray)
      if (entry.kind === 'image') {
        const file = await admin.storage.from('patient-documents').download(d.storage_path)
        try {
          if (file.error !== null) throw file.error
          const bytes = new Uint8Array(await file.data.arrayBuffer())
          w.image(d.mime_type === 'image/png' ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes))
        } catch {
          w.text('No pudimos poner la imagen en el PDF: se puede ver en Ronda.', regular, 9, gray)
        }
      } else if (d.mime_type === 'application/pdf') {
        w.text(`Ver Anexo ${entry.annex}, al final.`, regular, 9.5)
        annexes.push({ annex: entry.annex, document: d })
      } else {
        w.text(`Ver Anexo ${entry.annex}: la imagen está en un formato que el PDF no admite y se puede ver en Ronda.`, regular, 9.5)
      }
    }
    w.rule()
  }
  if (entries.length === 0) w.text('Todavía no hay registros firmados en la historia clínica.', regular, 11)

  // Anexos: una carátula y las páginas del PDF cargado.
  for (const { annex, document: d } of annexes) {
    const cover = new Writer(pdf)
    cover.text(`Anexo ${annex}`, bold, 16)
    cover.text(`${d.title} · ${d.type_name} · fecha del documento ${dateLabel(d.document_date)}`, regular, 10)
    cover.text(`Subido por ${d.uploader_name ?? 'alguien'} el ${mendozaDateTimeLabel(d.created_at)}.`, regular, 10, gray)
    try {
      const file = await admin.storage.from('patient-documents').download(d.storage_path)
      if (file.error !== null) throw file.error
      const source = await PDFDocument.load(new Uint8Array(await file.data.arrayBuffer()), { ignoreEncryption: true })
      for (const page of await pdf.copyPages(source, source.getPageIndices())) pdf.addPage(page)
    } catch {
      cover.text('No pudimos agregar las páginas de este archivo: se puede ver en Ronda.', regular, 10, gray)
    }
  }

  // Pie de cada página.
  const pages = pdf.getPages()
  pages.forEach((page, i) => {
    const footer = pdfSafeText(`Ronda · Historia clínica de ${patientName} · emitida el ${mendozaDateTimeLabel(issuedAt)} · página ${i + 1} de ${pages.length}`)
    // Las páginas de los anexos pueden tener otro tamaño: el pie se achica hasta entrar en su ancho.
    const { width } = page.getSize()
    const side = Math.min(margin, width * 0.05)
    const size = Math.min(7.5, (7.5 * (width - side * 2)) / regular.widthOfTextAtSize(footer, 7.5))
    page.drawText(footer, { x: side, y: Math.min(24, side), size, font: regular, color: gray })
  })

  const bytes = await pdf.save()
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) => b.toString(16).padStart(2, '0')).join('')

  // 4. Se guarda como foto nueva y se entrega con un enlace de dos minutos.
  const path = `${institutionId}/${patientId}/${exportId}.pdf`
  const upload = await admin.storage.from('clinical-record-exports').upload(path, bytes, { contentType: 'application/pdf', upsert: false })
  if (upload.error !== null) {
    console.error('upload', upload.error.message)
    return json({ error: 'No pudimos guardar el PDF. Probá de nuevo.' }, 500)
  }
  const complete = await admin.rpc('complete_clinical_record_export', { p_export_id: exportId, p_storage_path: path, p_file_hash: hash })
  if (complete.error !== null) console.error('complete_clinical_record_export', complete.error.message)

  const fileName = `historia-clinica-${p.last_name}-${issuedAt.slice(0, 10)}.pdf`.toLowerCase().replace(/[^a-z0-9.-]+/g, '-')
  const signed = await admin.storage.from('clinical-record-exports').createSignedUrl(path, 120, { download: fileName })
  if (signed.error !== null) return json({ error: 'No pudimos entregar el PDF. Probá de nuevo.' }, 500)
  return json({ url: signed.data.signedUrl, hash })
})
