export const SHOP_SOURCES = {
  threeDays:
    'https://kriseinformation.dk/hvad-kan-du-goere-inden-en-krise/opbyg-dit-hjemmeberedskab/',
  samsik: 'https://samsik.dk/forberedt/',
  pamphlet:
    'https://kriseinformation.dk/media/o0qm0eoz/forberedt-paa-kriser-dansk.pdf',
  brsNews: 'https://www.brs.dk/da/nyheder/2024/forberedt-paa-kriser/',
  siren: 'https://www.brs.dk/da/sirenen/',
  prepare:
    'https://www.brs.dk/da/borger/var-klar-nar-krisen-rammer/forbereddig/',
} as const

export function formatOre(ore: number): string {
  return `${(ore / 100).toFixed(2).replace('.', ',')} kr.`
}

export function orderStatusLabel(status: string): string {
  switch (status) {
    case 'pending':
      return 'Afventer betaling'
    case 'preordered':
      return 'Forudbestilt'
    case 'shipped':
      return 'Sendt'
    case 'refunded':
      return 'Refunderet'
    case 'cancelled':
      return 'Annulleret'
    default:
      return status
  }
}
