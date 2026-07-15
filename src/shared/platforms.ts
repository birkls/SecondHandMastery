import type { PlatformId } from './domain';

/** Hvad hver platform kan/kræver — styrer både UI og adapter-adfærd. */
export interface PlatformMeta {
  id: PlatformId;
  name: string;
  baseUrl: string;
  accent: string; // brandfarve til UI-chips
  supportsTags: boolean;
  supportsBrand: boolean;
  supportsSize: boolean;
  /** Annoncer udløber automatisk (kræver udløbs-overvågning). */
  listingsExpire: boolean;
  /** Typisk levetid i dage, hvis kendt. */
  defaultLifetimeDays: number | null;
  /** Nogle kategorier koster penge at poste i (kræver brugerbekræftelse). */
  mayChargeFees: boolean;
  /** Kræver engangs-MitID-validering af profilen. */
  requiresMitId: boolean;
  /** Ban-risikoprofil ved automatisering — styrer default-forsigtighed. */
  riskLevel: 'low' | 'medium' | 'high';
  maxPhotos: number;
  loginUrl: string;
  createListingUrl: string;
  myListingsUrl: string;
}

export const PLATFORMS: Record<PlatformId, PlatformMeta> = {
  gulgratis: {
    id: 'gulgratis',
    name: 'Gul & Gratis',
    baseUrl: 'https://www.guloggratis.dk',
    accent: '#f5c518',
    supportsTags: false,
    supportsBrand: false,
    supportsSize: false,
    listingsExpire: true,
    defaultLifetimeDays: null,
    mayChargeFees: false,
    requiresMitId: false,
    riskLevel: 'low',
    maxPhotos: 20,
    // Login er en modal på forsiden — der findes ingen selvstændig /login-side
    // (den giver 404). Adapterens openLogin() åbner modalen.
    loginUrl: 'https://www.guloggratis.dk/',
    createListingUrl: 'https://www.guloggratis.dk/opret-annonce',
    myListingsUrl: 'https://www.guloggratis.dk/mine-annoncer',
  },
  vinted: {
    id: 'vinted',
    name: 'Vinted',
    baseUrl: 'https://www.vinted.dk',
    accent: '#09b1ba',
    supportsTags: false,
    supportsBrand: true,
    supportsSize: true,
    listingsExpire: false,
    defaultLifetimeDays: null,
    mayChargeFees: false,
    requiresMitId: false,
    riskLevel: 'medium',
    maxPhotos: 20,
    loginUrl: 'https://www.vinted.dk/',
    createListingUrl: 'https://www.vinted.dk/items/new',
    myListingsUrl: 'https://www.vinted.dk/member/items',
  },
  dba: {
    id: 'dba',
    name: 'DBA',
    baseUrl: 'https://www.dba.dk',
    accent: '#0f4bef',
    supportsTags: false,
    supportsBrand: false,
    supportsSize: false,
    listingsExpire: true,
    defaultLifetimeDays: 60,
    mayChargeFees: true,
    requiresMitId: true,
    riskLevel: 'medium',
    maxPhotos: 24,
    loginUrl: 'https://www.dba.dk/login',
    createListingUrl: 'https://www.dba.dk/opret-annonce',
    myListingsUrl: 'https://www.dba.dk/mine-annoncer',
  },
  facebook: {
    id: 'facebook',
    name: 'Facebook Marketplace',
    baseUrl: 'https://www.facebook.com',
    accent: '#1877f2',
    supportsTags: true,
    supportsBrand: false,
    supportsSize: false,
    listingsExpire: false,
    defaultLifetimeDays: null,
    mayChargeFees: false,
    requiresMitId: false,
    riskLevel: 'high',
    maxPhotos: 10,
    loginUrl: 'https://www.facebook.com/login',
    createListingUrl: 'https://www.facebook.com/marketplace/create/item',
    myListingsUrl: 'https://www.facebook.com/marketplace/you/selling',
  },
};

export function platformName(id: PlatformId): string {
  return PLATFORMS[id].name;
}
