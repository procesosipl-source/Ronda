/** Reglas de presentación de la auditoría. Funciones puras. */

/**
 * El paciente afectado, si lo hay, y lo que guardó la base: el motivo, o que la persona vio
 * solo las evoluciones que firmó porque ya no integra el equipo tratante (ADR 0016).
 */
export function detailText(details: unknown, patientName: string | null): string {
  const parts: string[] = []
  if (patientName !== null) parts.push(`Paciente: ${patientName}`)
  if (typeof details === 'object' && details !== null) {
    if ('access' in details && details.access === 'own_notes') parts.push('Vio solo las evoluciones que firmó')
    if ('reason' in details && typeof details.reason === 'string') parts.push(details.reason)
  }
  return parts.join(' · ')
}
