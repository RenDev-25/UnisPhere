import { ENV } from '../core/env';
import { api } from '../core/api-client';
import { getSession } from '../core/session';
import {
  mockCompanyPrograms,
  mockCompanyStatuses,
  mockAddCompanyForm,
  mockEditCompanyForm,
  mockCompanyProvinces,
  mockCompanyDirectoryHeading,
  mockCompanyDirectoryFilters,
  mockCompanyProgramSection,
  type CompanyManagementRecord,
  type CompanyDetailsRecord,
} from '../mocks/company.mock';
import type { CompanyRecord } from '../types/company.types';

const DB_NAME = 'ojtflow-local';
const DB_VERSION = 4;
const STORE_NAME = 'companies';

export interface NewCompanyInput {
  name: string; address: string; municipality: string; province: string;
  companyEmail: string; companyPhone: string; website: string;
  contactName: string; contactRole: string; contactPersonEmail: string;
  contactPhone: string; acceptedPrograms: string[]; slotsOpen: number;
  status: 'Active' | 'Inactive'; partnershipRemarks: string; logoDataUrl?: string;
  keyRequirements?: string[]; preferredSkills?: string[];
}

interface StoredCompany extends CompanyRecord {
  partnerId: string; subtitle: string; status: 'Active' | 'Inactive'; ownerId?: string; published?: boolean;
  availableSlots: number; totalSlots?: number; occupiedSlots?: number; companyStatus?: 'Active' | 'Inactive'; deploymentSlotLedger?: Record<string, boolean>;
}

interface BackendProgram {
  id: string;
  code: string;
  name: string;
  requiredOjtHours?: number;
}

interface BackendCompany {
  id: string;
  name: string;
  industry: string;
  address: string;
  city?: string | null;
  contactPerson?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  description?: string | null;
  websiteUrl?: string | null;
  logoUrl?: string | null;
  totalSlots: number;
  occupiedSlots: number;
  availableSlots?: number;
  isPublished: boolean;
  isActive: boolean;
  updatedAt?: string;
  programs?: BackendProgram[];
}

interface BackendPaginatedCompanies {
  items: BackendCompany[];
  meta: { total: number; page: number; limit: number; totalPages: number };
}

function getAccessToken(): string {
  const token = getSession()?.accessToken;
  if (!token) throw new Error('Your session has expired. Please sign in again.');
  return token;
}

function mapBackendCompanyToStored(raw: BackendCompany, index = 0): StoredCompany {
  const totalSlots = Math.max(0, Number(raw.totalSlots ?? 0));
  const occupiedSlots = Math.max(0, Number(raw.occupiedSlots ?? 0));
  const availableSlots =
    raw.availableSlots !== undefined
      ? Math.max(0, Number(raw.availableSlots))
      : Math.max(0, totalSlots - occupiedSlots);
  const programCodes = (raw.programs ?? []).map((p) => p.code);
  const status: 'Active' | 'Inactive' = raw.isActive ? 'Active' : 'Inactive';
  const initials = raw.name
    .split(/\s+/)
    .slice(0, 3)
    .map((part) => part[0] ?? '')
    .join('')
    .toUpperCase() || 'CO';

  const hoursMap: Record<string, number> = {};
  for (const p of raw.programs ?? []) {
    hoursMap[p.code] = p.requiredOjtHours ?? 486;
  }

  return {
    id: raw.id,
    partnerId: `HTE-${new Date().getFullYear()}-${String(index + 1).padStart(3, '0')}`,
    ownerId: raw.id,
    published: raw.isPublished,
    name: raw.name,
    initials,
    subtitle: raw.industry || 'Host Training Establishment',
    location: raw.city || raw.address || 'Philippines',
    municipality: raw.city || '',
    province: raw.city || '',
    program: programCodes[0] ?? 'BSIT',
    availability: status === 'Active' && availableSlots > 0 ? 'accepting' : 'not-accepting',
    slotsOpen: availableSlots,
    availableSlots,
    totalSlots,
    occupiedSlots,
    description: raw.description || `${raw.industry} internship partner.`,
    acceptedPrograms: programCodes.length ? programCodes : ['BSIT'],
    opportunityFocus: raw.industry ? [raw.industry] : ['IT Internship'],
    requirements: ['Updated Resume / CV', 'Endorsement Letter', 'Medical Certificate'],
    preferredSkills: ['Communication', 'Teamwork', 'Technical Fundamentals'],
    contactName: raw.contactPerson || 'OJT Supervisor',
    contactRole: 'Company Representative',
    contactPhone: raw.contactPhone || '—',
    contactEmail: raw.contactEmail || '—',
    contactPersonEmail: raw.contactEmail || '—',
    companyEmail: raw.contactEmail || '—',
    companyPhone: raw.contactPhone || '—',
    companyAddress: raw.address || '—',
    website: raw.websiteUrl || '—',
    partnershipRemarks: raw.description || 'Verified UniSphere Host Training Establishment.',
    logoDataUrl: raw.logoUrl || undefined,
    status,
    companyStatus: status,
    academicProgramHours: Object.keys(hoursMap).length ? hoursMap : { BSIT: 486, BSCS: 486 },
  };
}

async function fetchBackendCompanies(): Promise<StoredCompany[]> {
  const token = getAccessToken();
  const data = await api.get<BackendPaginatedCompanies>('companies?limit=100', {
    accessToken: token,
  });
  const items = Array.isArray(data?.items) ? data.items : [];
  return items.map((item, idx) => mapBackendCompanyToStored(item, idx));
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB is not supported by this browser.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = (event) => {
      const db = request.result;
      let store: IDBObjectStore;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      } else {
        store = request.transaction!.objectStore(STORE_NAME);
      }
      if (event.oldVersion < 4) store.clear();
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Unable to open company storage.'));
  });
}

async function readStoredCompanies(): Promise<StoredCompany[]> {
  if (!ENV.useMocks) {
    return fetchBackendCompanies();
  }
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const request = store.getAll();
      let records: StoredCompany[] = [];
      request.onsuccess = () => {
        records = (request.result ?? []) as StoredCompany[];
      };
      request.onerror = () => reject(request.error ?? new Error('Unable to read companies.'));
      tx.oncomplete = () => resolve(records);
      tx.onerror = () => reject(tx.error ?? new Error('Unable to clean company storage.'));
      tx.onabort = () => reject(tx.error ?? new Error('Company storage cleanup was cancelled.'));
    });
  } finally { db.close(); }
}

export async function initializeMockCompanies(): Promise<void> {
  if (!ENV.useMocks) return;
  await readStoredCompanies();
}

async function writeCompany(record: StoredCompany, mode: 'add' | 'put'): Promise<void> {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME)[mode](record);
      tx.oncomplete = () => {
        try { localStorage.setItem('ojtflow_company_records_updated', String(Date.now())); } catch { /* ignore */ }
        resolve();
      };
      tx.onerror = () => reject(tx.error ?? new Error('Unable to save company.'));
      tx.onabort = () => reject(tx.error ?? new Error('Company save was cancelled.'));
    });
  } finally { db.close(); }
}

export async function createCompany(input: NewCompanyInput): Promise<StoredCompany> {
  const creator = getSession()?.user;
  if (!creator) throw new Error('Please sign in first.');

  if (!ENV.useMocks) {
    const token = getAccessToken();
    const created = await api.post<BackendCompany>(
      'companies',
      {
        name: input.name.trim(),
        industry: 'Information Technology',
        address: input.address.trim(),
        city: input.municipality.trim() || input.province.trim() || undefined,
        contactPerson: input.contactName.trim() || undefined,
        contactEmail: (input.contactPersonEmail || input.companyEmail).trim() || undefined,
        contactPhone: (input.contactPhone || input.companyPhone).trim() || undefined,
        description: input.partnershipRemarks.trim() || undefined,
        websiteUrl: input.website.trim() || undefined,
        totalSlots: Math.max(1, Number(input.slotsOpen) || 1),
        isPublished: true,
        programCodes: input.acceptedPrograms.length ? input.acceptedPrograms : ['BSIT'],
      },
      { accessToken: token },
    );
    return mapBackendCompanyToStored(created);
  }

  const name = input.name.trim();
  if (!name) throw new Error('Company name is required.');
  const slots = Math.max(0, Number.isFinite(input.slotsOpen) ? input.slotsOpen : 0);
  const companyId = `LOCAL-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const initials = name.split(/\s+/).slice(0, 3).map(part => part[0]).join('').toUpperCase();
  const record: StoredCompany = {
    ownerId: creator.id,
    published: true,
    id: companyId,
    partnerId: `HTE-${new Date().getFullYear()}-${companyId.slice(-6)}`,
    name,
    initials,
    subtitle: 'OJT Partner',
    location: input.province,
    municipality: input.municipality,
    program: input.acceptedPrograms[0] ?? 'BSIT',
    availability: slots > 0 && input.status === 'Active' ? 'accepting' : 'not-accepting',
    slotsOpen: slots,
    availableSlots: slots,
    totalSlots: slots,
    occupiedSlots: 0,
    description: input.partnershipRemarks || 'OJT partner company.',
    acceptedPrograms: [...input.acceptedPrograms],
    opportunityFocus: [],
    requirements: [...(input.keyRequirements ?? [])],
    preferredSkills: [...(input.preferredSkills ?? [])],
    contactName: input.contactName,
    contactRole: input.contactRole,
    contactPhone: input.contactPhone,
    contactEmail: input.contactPersonEmail || input.companyEmail,
    logoDataUrl: input.logoDataUrl,
    companyStatus: input.status,
    status: input.status,
    province: input.province,
    companyEmail: input.companyEmail,
    companyPhone: input.companyPhone,
    website: input.website,
    partnershipRemarks: input.partnershipRemarks,
    contactPersonEmail: input.contactPersonEmail,
    companyAddress: input.address,
    academicProgramHours: { BSIT: 486, BSCS: 486 },
  };
  await writeCompany(record, 'add');
  return record;
}

export async function getCompanyById(id: string): Promise<StoredCompany | undefined> {
  if (!id?.trim()) return undefined;
  if (!ENV.useMocks) {
    try {
      const token = getAccessToken();
      const raw = await api.get<BackendCompany>(`companies/${id}`, { accessToken: token });
      return mapBackendCompanyToStored(raw);
    } catch {
      return undefined;
    }
  }
  return (await readStoredCompanies()).find(company => company.id === id);
}

export async function updateCompany(id: string, input: Partial<NewCompanyInput>): Promise<StoredCompany> {
  if (!ENV.useMocks) {
    const token = getAccessToken();
    const updated = await api.patch<BackendCompany>(
      `companies/${id}`,
      {
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.address !== undefined ? { address: input.address.trim() } : {}),
        ...(input.municipality !== undefined || input.province !== undefined
          ? { city: (input.municipality ?? input.province ?? '').trim() }
          : {}),
        ...(input.contactName !== undefined ? { contactPerson: input.contactName.trim() } : {}),
        ...(input.contactPersonEmail !== undefined || input.companyEmail !== undefined
          ? { contactEmail: (input.contactPersonEmail ?? input.companyEmail ?? '').trim() }
          : {}),
        ...(input.contactPhone !== undefined || input.companyPhone !== undefined
          ? { contactPhone: (input.contactPhone ?? input.companyPhone ?? '').trim() }
          : {}),
        ...(input.partnershipRemarks !== undefined ? { description: input.partnershipRemarks.trim() } : {}),
        ...(input.website !== undefined ? { websiteUrl: input.website.trim() } : {}),
        ...(input.slotsOpen !== undefined ? { totalSlots: Math.max(0, Number(input.slotsOpen)) } : {}),
        ...(input.status !== undefined ? { isActive: input.status === 'Active' } : {}),
        ...(input.acceptedPrograms !== undefined ? { programCodes: input.acceptedPrograms } : {}),
      },
      { accessToken: token },
    );
    return mapBackendCompanyToStored(updated);
  }
  const current = await getCompanyById(id);
  if (!current) throw new Error('Company not found.');
  const updated: StoredCompany = { ...current, ...input, id };
  await writeCompany(updated, 'put');
  return updated;
}

export async function deleteCompany(id: string): Promise<void> {
  if (!ENV.useMocks) {
    const token = getAccessToken();
    await api.delete(`companies/${id}`, { accessToken: token });
    return;
  }
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Unable to delete company.'));
    });
  } finally { db.close(); }
}

export async function adjustCompanyOccupiedSlots(companyId: string, change: 1 | -1, applicationId?: string): Promise<void> {
  if (!ENV.useMocks) {
    // Backend handles occupiedSlots atomically inside ApplicationsService / DeploymentsService transactions.
    return;
  }
  const company = await getCompanyById(companyId);
  if (!company) return;
  const total = Math.max(0, Number(company.totalSlots ?? company.availableSlots ?? 0));
  const occupied = Math.max(0, Math.min(total, Number(company.occupiedSlots ?? 0) + change));
  const available = Math.max(0, total - occupied);
  await writeCompany({ ...company, occupiedSlots: occupied, availableSlots: available, slotsOpen: available }, 'put');
  void applicationId;
}

function toDirectoryRecord(company: StoredCompany): CompanyRecord {
  return {
    ...company,
    id: company.id, initials: company.initials, name: company.name, location: company.location,
    municipality: company.municipality, program: company.program,
    availability: company.status === 'Active' && company.availableSlots > 0 ? 'accepting' : 'not-accepting',
    slotsOpen: company.availableSlots, description: company.description,
    acceptedPrograms: company.acceptedPrograms ?? [], opportunityFocus: company.opportunityFocus ?? [],
    requirements: company.requirements ?? [], preferredSkills: company.preferredSkills ?? [],
    contactName: company.contactName ?? '', contactRole: company.contactRole ?? '',
    contactPhone: company.contactPhone ?? '', contactEmail: company.contactEmail ?? '',
  };
}

export async function getCompanyDirectory() {
  const user = getSession()?.user;
  if (!user || user.portal !== 'student') throw new Error('Student access is required to browse the company directory.');
  const companies = (await readStoredCompanies())
    .filter(company => company.published === true && company.status === 'Active' && company.availableSlots > 0)
    .map(toDirectoryRecord);
  return {
    heading: {
      ...mockCompanyDirectoryHeading,
      displayedRange: companies.length ? `Showing 1–${companies.length} of ${companies.length} companies` : 'No companies available',
      totalCompanies: companies.length,
    },
    filters: mockCompanyDirectoryFilters,
    programSection: { ...mockCompanyProgramSection, partnerCount: companies.length },
    companies,
  };
}

export async function getCoordinatorPublishedCompanies() {
  const user = getSession()?.user;
  if (!user || user.portal !== 'coordinator') throw new Error('Coordinator access is required to browse published companies.');
  const records: CompanyManagementRecord[] = (await readStoredCompanies())
    .map(company => ({
      id: company.id, partnerId: company.partnerId, name: company.name, initials: company.initials,
      subtitle: company.subtitle, location: company.location, program: company.program,
      availableSlots: company.availableSlots, status: company.status, logoDataUrl: company.logoDataUrl, acceptedPrograms: company.acceptedPrograms ?? [],
    }));
  return {
    summary: {
      totalCompanies: records.length,
      activeCompanies: records.filter(company => company.status === 'Active').length,
      availableSlots: records.reduce((total, company) => total + (company.status === 'Active' ? company.availableSlots : 0), 0),
    },
    records, programs: mockCompanyPrograms, statuses: mockCompanyStatuses,
  };
}

export async function getCompanyDetails(id: string): Promise<CompanyDetailsRecord> {
  const user = getSession()?.user;
  if (!user || user.portal !== 'coordinator') throw new Error('Coordinator access is required to view this company record.');
  const company = await getCompanyById(id);
  if (!company) throw new Error('Company not found.');
  return {
    companyId: company.id, partnerId: company.partnerId, companyName: company.name,
    initials: company.initials, logoDataUrl: company.logoDataUrl, location: company.location, academicYear: 'A.Y. 2026–2027',
    establishmentType: 'Host Training Establishment (HTE)', availableSlots: company.availableSlots,
    information: {
      companyName: company.name, address: company.companyAddress || '—',
      cityMunicipality: company.municipality || '—', province: company.province || '—',
      email: company.companyEmail || '—', contactNumber: company.companyPhone || '—', website: company.website || '—',
    },
    representative: {
      contactPerson: company.contactName || '—', position: company.contactRole || '—',
      email: company.contactPersonEmail || company.contactEmail || '—', contactNumber: company.contactPhone || '—',
    },
    partnership: {
      acceptedPrograms: (company.acceptedPrograms ?? []).map(code => ({ code, requiredHours: company.academicProgramHours?.[code] ?? 486 })),
      availableSlots: company.availableSlots, allocationNote: '—', companyStatus: company.status,
      partnershipRemarks: company.partnershipRemarks || '—',
      keyRequirements: company.requirements ?? [], preferredSkills: company.preferredSkills ?? [],
    },
    verificationText: 'Verified Partner Record', lastUpdated: 'Live from database',
  };
}

export async function getAddCompanyForm() {
  return { form: mockAddCompanyForm, provinces: mockCompanyProvinces };
}

export async function getEditCompanyForm() {
  return { form: mockEditCompanyForm, provinces: mockCompanyProvinces };
}

export async function getSupervisorCompany() {
  const user = getSession()?.user;
  if (!user || user.portal !== 'supervisor') throw new Error('Supervisor access is required.');
  const companies = await readStoredCompanies();
  return companies.find(c => c.contactEmail?.toLowerCase() === user.email.toLowerCase()) ?? companies[0];
}

export async function publishSupervisorCompany(published: boolean): Promise<StoredCompany> {
  const company = await getSupervisorCompany();
  if (!company) throw new Error('No company profile linked to this supervisor.');
  if (!ENV.useMocks) {
    const token = getAccessToken();
    const updated = await api.patch<BackendCompany>(
      `companies/${company.id}`,
      { isPublished: published },
      { accessToken: token },
    );
    return mapBackendCompanyToStored(updated);
  }
  const updated = { ...company, published };
  await writeCompany(updated, 'put');
  return updated;
}

export async function getCoordinatorCompanyStats(program?: string): Promise<{ totalCompanies: number; publishedCompanies: number; activeCompanies: number; availableSlots: number }> {
  const user = getSession()?.user;
  if (!user || user.portal !== 'coordinator') throw new Error('Coordinator access is required.');
  let companies = await readStoredCompanies();
  const selected = (program || '').trim().toLocaleLowerCase();
  if (selected && selected !== 'all programs (cics)') {
    companies = companies.filter(company => (company.acceptedPrograms || []).some(item => item.trim().toLocaleLowerCase() === selected));
  }
  return {
    totalCompanies: companies.length,
    publishedCompanies: companies.filter(company => company.published === true).length,
    activeCompanies: companies.filter(company => company.published === true && company.status === 'Active').length,
    availableSlots: companies.filter(company => company.published === true && company.status === 'Active').reduce((sum, company) => sum + Number(company.availableSlots || 0), 0),
  };
}

export async function getCoordinatorCompanySlotStats(program?: string): Promise<{ occupied: number; available: number; total: number }> {
  const user = getSession()?.user;
  if (!user || user.portal !== 'coordinator') throw new Error('Coordinator access is required.');
  let companies = (await readStoredCompanies()).filter(company => company.published === true && company.status === 'Active');
  const selected = (program || '').trim().toLocaleLowerCase();
  if (selected && selected !== 'all programs (cics)') {
    companies = companies.filter(company => (company.acceptedPrograms || []).some(item => item.trim().toLocaleLowerCase() === selected));
  }
  return companies.reduce((totals, company) => {
    const total = Math.max(0, Number(company.totalSlots ?? company.availableSlots ?? 0));
    const occupied = Math.min(total, Math.max(0, Number(company.occupiedSlots || 0)));
    const available = Math.max(0, total - occupied);
    totals.occupied += occupied;
    totals.available += available;
    totals.total += total;
    return totals;
  }, { occupied: 0, available: 0, total: 0 });
}
