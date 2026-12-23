// Provincias de Argentina (ISO 3166-2:AR). Las comparten la aplicación y las Edge Functions.

/** Provincias, con su código ISO 3166-2:AR, en orden alfabético. */
export const provinces = [
  ['AR-B', 'Buenos Aires'],
  ['AR-K', 'Catamarca'],
  ['AR-H', 'Chaco'],
  ['AR-U', 'Chubut'],
  ['AR-C', 'Ciudad de Buenos Aires'],
  ['AR-X', 'Córdoba'],
  ['AR-W', 'Corrientes'],
  ['AR-E', 'Entre Ríos'],
  ['AR-P', 'Formosa'],
  ['AR-Y', 'Jujuy'],
  ['AR-L', 'La Pampa'],
  ['AR-F', 'La Rioja'],
  ['AR-M', 'Mendoza'],
  ['AR-N', 'Misiones'],
  ['AR-Q', 'Neuquén'],
  ['AR-R', 'Río Negro'],
  ['AR-A', 'Salta'],
  ['AR-J', 'San Juan'],
  ['AR-D', 'San Luis'],
  ['AR-Z', 'Santa Cruz'],
  ['AR-S', 'Santa Fe'],
  ['AR-G', 'Santiago del Estero'],
  ['AR-V', 'Tierra del Fuego'],
  ['AR-T', 'Tucumán'],
] as const

export function provinceName(code: string): string {
  return provinces.find(([c]) => c === code)?.[1] ?? code
}
