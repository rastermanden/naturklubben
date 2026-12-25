export const SHOP_SOURCES = {
  threeDays:
    'https://kriseinformation.dk/hvad-kan-du-goere-inden-en-krise/opbyg-dit-hjemmeberedskab/',
  samsik: 'https://samsik.dk/forberedt/',
  pamphlet:
    'https://samsik.dk/wp-content/uploads/2025/08/Forberedt-paa-kriser_print-venlig-version.pdf',
  brsNews: 'https://www.brs.dk/da/nyheder/2024/forberedt-paa-kriser/',
  siren: 'https://www.brs.dk/da/sirenen/',
  prepare:
    'https://www.brs.dk/da/borger/var-klar-nar-krisen-rammer/forbereddig/',
  ce: 'https://erhvervsstyrelsen.dk/vejledning-roller-ce-maerkning-og-overensstemmelseserklaering',
  sikClosed: 'https://erhvervsstyrelsen.dk/sikdk-er-lukket',
  gpsr: 'https://erhvervsstyrelsen.dk/vejledning-forordningen-om-produktsikkerhed-i-almindelighed-gpsr',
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
