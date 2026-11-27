// Dejar vacío durante pruebas; cuando tengas Travelpayouts/Awin, pegás tu ID acá
const AFFILIATE_AID = import.meta.env.VITE_BOOKING_AID || '';

export function buildBookingSearchUrl(params: {
  cityName: string;
  lat?: number;
  lng?: number;
  checkin?: string;
  checkout?: string;
}): string {
  const url = new URL('https://www.booking.com/searchresults.html');
  url.searchParams.set('ss', params.cityName);

  if (params.lat && params.lng) {
    url.searchParams.set('latitude', params.lat.toString());
    url.searchParams.set('longitude', params.lng.toString());
    url.searchParams.set('radius', '1'); // 1km a la redonda de la estación recomendada
  }

  if (params.checkin) url.searchParams.set('checkin', params.checkin);
  if (params.checkout) url.searchParams.set('checkout', params.checkout);

  if (AFFILIATE_AID) {
    url.searchParams.set('aid', AFFILIATE_AID);
  }

  return url.toString();
}

export function wrapWithAffiliate(rawUrl: string): string {
  if (!AFFILIATE_AID) return rawUrl;
  try {
    const url = new URL(rawUrl);
    if (url.hostname.includes('booking.com')) {
      url.searchParams.set('aid', AFFILIATE_AID);
    }
    return url.toString();
  } catch {
    return rawUrl;
  }
}
