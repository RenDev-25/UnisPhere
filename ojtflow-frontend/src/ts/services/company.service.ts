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
} from '../mocks/company.mock';
import type { CompanyRecord } from '../types/company.types';
import type { CompanyDetailsRecord } from '../mocks/company.mock';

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

      // Version 4 removes all pre-existing/demo company records for every
      // installation upgrading from v3. This runs only during the upgrade
      // transaction; records created after migration persist normally.
      if (event.oldVersion < 4) store.clear();
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Unable to open company storage.'));
  });
}

async function readStoredCompanies(): Promise<StoredCompany[]> {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const request = store.getAll();
      let records: StoredCompany[] = [];
      request.onsuccess = () => {
        records = (request.result ?? []) as StoredCompany[];
        const seedCompanies: StoredCompany[] = [
          { id:'MOCK-COMP-001', partnerId:'HTE-2026-001', ownerId:'SUP-MOCK-001', published:true, name:'Northvale Digital Works', initials:'NDW', subtitle:'Technology Services Partner', location:'Batangas', municipality:'Batangas City', province:'Batangas', program:'BSIT', availability:'accepting', slotsOpen:8, availableSlots:8, totalSlots:8, occupiedSlots:0, description:'A fictional technology studio offering supervised experience in web systems, quality assurance, and technical support.', acceptedPrograms:['BSIT','BSCS'], opportunityFocus:['Web Development','Quality Assurance','IT Support'], requirements:['Updated resume','Endorsement letter','Basic programming knowledge'], preferredSkills:['HTML and CSS','JavaScript','Documentation'], contactName:'Lorenzo Abesamis', contactRole:'Operations Lead', contactPhone:'0917-400-1001', contactEmail:'lorenzo@northvaledigital.test', contactPersonEmail:'lorenzo@northvaledigital.test', companyEmail:'hello@northvaledigital.test', companyPhone:'043-700-1001', companyAddress:'Unit 3, Meridian Arcade, P. Burgos Street', website:'https://northvaledigital.test', partnershipRemarks:'Provides structured mentoring and supervised project assignments for OJT students.', logoDataUrl:'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMjAiIGhlaWdodD0iMTIwIj48cmVjdCB3aWR0aD0iMTIwIiBoZWlnaHQ9IjEyMCIgcng9IjI0IiBmaWxsPSIjMTY0ZTYzIi8+PHRleHQgeD0iNjAiIHk9Ijc1IiBmb250LXNpemU9IjQyIiBmb250LWZhbWlseT0iQXJpYWwiIGZvbnQtd2VpZ2h0PSJib2xkIiBmaWxsPSJ3aGl0ZSIgdGV4dC1hbmNob3I9Im1pZGRsZSI+TkQ8L3RleHQ+PC9zdmc+', status:'Active', companyStatus:'Active', academicProgramHours:{BSIT:500,BSCS:500} },
          { id:'MOCK-COMP-002', partnerId:'HTE-2026-002', ownerId:'SUP-MOCK-002', published:true, name:'Brightpath Systems Lab', initials:'BSL', subtitle:'Software Solutions Partner', location:'Batangas', municipality:'Lipa City', province:'Batangas', program:'BSIT', availability:'accepting', slotsOpen:6, availableSlots:6, totalSlots:6, occupiedSlots:0, description:'A fictional software team focused on business applications, database solutions, and software testing.', acceptedPrograms:['BSIT','BSCS'], opportunityFocus:['Software Development','Database Management','Testing'], requirements:['Resume','School endorsement','Interview'], preferredSkills:['SQL','JavaScript','Git'], contactName:'Aileen Magsino', contactRole:'People and Culture Officer', contactPhone:'0917-400-1002', contactEmail:'aileen@brightpathlab.test', contactPersonEmail:'aileen@brightpathlab.test', companyEmail:'hello@brightpathlab.test', companyPhone:'043-700-1002', companyAddress:'2F Cedar Square, J.P. Laurel Highway', website:'https://brightpathlab.test', partnershipRemarks:'Offers guided exposure to software development life cycle activities.', logoDataUrl:'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMjAiIGhlaWdodD0iMTIwIj48cmVjdCB3aWR0aD0iMTIwIiBoZWlnaHQ9IjEyMCIgcng9IjI0IiBmaWxsPSIjNDE2OUExIi8+PHRleHQgeD0iNjAiIHk9Ijc1IiBmb250LXNpemU9IjQyIiBmb250LWZhbWlseT0iQXJpYWwiIGZvbnQtd2VpZ2h0PSJib2xkIiBmaWxsPSJ3aGl0ZSIgdGV4dC1hbmNob3I9Im1pZGRsZSI+QlM8L3RleHQ+PC9zdmc+', status:'Active', companyStatus:'Active', academicProgramHours:{BSIT:500,BSCS:500} },
          { id:'MOCK-COMP-003', partnerId:'HTE-2026-003', ownerId:'SUP-MOCK-003', published:true, name:'Crestline Network Services', initials:'CNS', subtitle:'Network and Infrastructure Partner', location:'Batangas', municipality:'Tanauan City', province:'Batangas', program:'BSIT', availability:'accepting', slotsOpen:5, availableSlots:5, totalSlots:5, occupiedSlots:0, description:'A fictional infrastructure provider where trainees can learn network operations, device configuration, and help desk processes.', acceptedPrograms:['BSIT'], opportunityFocus:['Networking','IT Support','Infrastructure'], requirements:['Resume','Endorsement letter','Basic networking knowledge'], preferredSkills:['TCP/IP','Troubleshooting','Cisco Packet Tracer'], contactName:'Marco Villareal', contactRole:'Technical Services Manager', contactPhone:'0917-400-1003', contactEmail:'marco@crestlinenetwork.test', contactPersonEmail:'marco@crestlinenetwork.test', companyEmail:'hello@crestlinenetwork.test', companyPhone:'043-700-1003', companyAddress:'Ground Floor, Summit Trade Center, A. Mabini Avenue', website:'https://crestlinenetwork.test', partnershipRemarks:'Provides supervised network support and infrastructure documentation tasks.', logoDataUrl:'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMjAiIGhlaWdodD0iMTIwIj48cmVjdCB3aWR0aD0iMTIwIiBoZWlnaHQ9IjEyMCIgcng9IjI0IiBmaWxsPSIjNzg1Mzk4Ii8+PHRleHQgeD0iNjAiIHk9Ijc1IiBmb250LXNpemU9IjQyIiBmb250LWZhbWlseT0iQXJpYWwiIGZvbnQtd2VpZ2h0PSJib2xkIiBmaWxsPSJ3aGl0ZSIgdGV4dC1hbmNob3I9Im1pZGRsZSI+Q048L3RleHQ+PC9zdmc+', status:'Active', companyStatus:'Active', academicProgramHours:{BSIT:500} },
          { id:'MOCK-COMP-004', partnerId:'HTE-2026-004', ownerId:'SUP-MOCK-004', published:true, name:'Evergrove Data Collective', initials:'EDC', subtitle:'Data and Analytics Partner', location:'Batangas', municipality:'Santo Tomas', province:'Batangas', program:'BSIT', availability:'accepting', slotsOpen:7, availableSlots:7, totalSlots:7, occupiedSlots:0, description:'A fictional data services group supporting dashboard development, data preparation, and reporting workflows.', acceptedPrograms:['BSIT','BSCS'], opportunityFocus:['Data Analytics','Business Intelligence','Database Management'], requirements:['Resume','Endorsement letter','Spreadsheet fundamentals'], preferredSkills:['SQL','Excel','Looker Studio'], contactName:'Nerissa Alcaraz', contactRole:'Training Coordinator', contactPhone:'0917-400-1004', contactEmail:'nerissa@evergrovedata.test', contactPersonEmail:'nerissa@evergrovedata.test', companyEmail:'hello@evergrovedata.test', companyPhone:'043-700-1004', companyAddress:'Suite 5, Greenway Business Hub, Maharlika Highway', website:'https://evergrovedata.test', partnershipRemarks:'Trainees assist with supervised data cleaning, reporting, and visualization tasks.', logoDataUrl:'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMjAiIGhlaWdodD0iMTIwIj48cmVjdCB3aWR0aD0iMTIwIiBoZWlnaHQ9IjEyMCIgcng9IjI0IiBmaWxsPSIjMzc4MjU4Ii8+PHRleHQgeD0iNjAiIHk9Ijc1IiBmb250LXNpemU9IjQyIiBmb250LWZhbWlseT0iQXJpYWwiIGZvbnQtd2VpZ2h0PSJib2xkIiBmaWxsPSJ3aGl0ZSIgdGV4dC1hbmNob3I9Im1pZGRsZSI+RUQ8L3RleHQ+PC9zdmc+', status:'Active', companyStatus:'Active', academicProgramHours:{BSIT:500,BSCS:500} },
          { id:'MOCK-COMP-005', partnerId:'HTE-2026-005', ownerId:'SUP-MOCK-005', published:true, name:'Fieldstone Creative Technology', initials:'FCT', subtitle:'Digital Product Partner', location:'Batangas', municipality:'Nasugbu', province:'Batangas', program:'BSIT', availability:'accepting', slotsOpen:4, availableSlots:4, totalSlots:4, occupiedSlots:0, description:'A fictional digital product studio working on interface design, content platforms, and web experience projects.', acceptedPrograms:['BSIT','BSCS'], opportunityFocus:['Frontend Development','UI Implementation','Web Content'], requirements:['Resume','Portfolio or sample work','Endorsement letter'], preferredSkills:['HTML','CSS','Figma','JavaScript'], contactName:'Paolo Dimaculangan', contactRole:'Studio Operations Lead', contactPhone:'0917-400-1005', contactEmail:'paolo@fieldstonecreative.test', contactPersonEmail:'paolo@fieldstonecreative.test', companyEmail:'hello@fieldstonecreative.test', companyPhone:'043-700-1005', companyAddress:'Unit 8, Coastview Commercial Center, J.P. Rizal Street', website:'https://fieldstonecreative.test', partnershipRemarks:'Offers supervised assignments in responsive interfaces and digital product support.', logoDataUrl:'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMjAiIGhlaWdodD0iMTIwIj48cmVjdCB3aWR0aD0iMTIwIiBoZWlnaHQ9IjEyMCIgcng9IjI0IiBmaWxsPSIjQjg2MzM4Ii8+PHRleHQgeD0iNjAiIHk9Ijc1IiBmb250LXNpemU9IjQyIiBmb250LWZhbWlseT0iQXJpYWwiIGZvbnQtd2VpZ2h0PSJib2xkIiBmaWxsPSJ3aGl0ZSIgdGV4dC1hbmNob3I9Im1pZGRsZSI+RkM8L3RleHQ+PC9zdmc+', status:'Active', companyStatus:'Active', academicProgramHours:{BSIT:500,BSCS:500} },
        ];
        const present = new Set(records.map(company => company.id));
        for (const company of seedCompanies) {
          if (!present.has(company.id)) { store.put(company); records.push(company); }
        }
      };
      request.onerror = () => reject(request.error ?? new Error('Unable to read companies.'));
      tx.oncomplete = () => resolve(records);
      tx.onerror = () => reject(tx.error ?? new Error('Unable to clean company storage.'));
      tx.onabort = () => reject(tx.error ?? new Error('Company storage cleanup was cancelled.'));
    });
  } finally { db.close(); }
}


/** Ensure the five published demonstration companies exist in IndexedDB. */
export async function initializeMockCompanies(): Promise<void> {
  await readStoredCompanies();
}


async function writeCompany(record: StoredCompany, mode: 'add' | 'put'): Promise<void> {
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME)[mode](record);
      tx.oncomplete = () => {
        try { localStorage.setItem('ojtflow_company_records_updated', String(Date.now())); } catch { /* best-effort cross-tab notification */ }
        resolve();
      };
      tx.onerror = () => reject(tx.error ?? new Error('Unable to save company.'));
      tx.onabort = () => reject(tx.error ?? new Error('Company save was cancelled.'));
    });
  } finally { db.close(); }
}

function missingCompanyPublishFields(company: StoredCompany): string[] {
  const missing: string[] = [];
  const required: Array<[string, unknown]> = [
    ['Company logo', company.logoDataUrl], ['Company name', company.name], ['Company address', company.companyAddress],
    ['Province', company.province],
    ['Company email', company.companyEmail], ['Company contact number', company.companyPhone],
    ['Contact person', company.contactName], ['Contact person position', company.contactRole],
    ['Contact person email', company.contactPersonEmail || company.contactEmail],
    ['Contact person contact number', company.contactPhone],
  ];
  for (const [label, value] of required) if (typeof value !== 'string' || !value.trim()) missing.push(label);
  if (!Array.isArray(company.acceptedPrograms) || company.acceptedPrograms.length === 0) missing.push('At least one accepted academic program');
  if (!Number.isFinite(Number(company.totalSlots ?? company.availableSlots)) || Number(company.totalSlots ?? company.availableSlots) < 1) missing.push('Available student slots (at least 1)');
  if (!Array.isArray(company.requirements) || company.requirements.length === 0) missing.push('Key requirements');
  return missing;
}

export async function createCompany(input: NewCompanyInput): Promise<StoredCompany> {
  const creator = getSession()?.user;
  if (!creator || creator.portal !== 'supervisor') throw new Error('Only a registered Company Supervisor can create a company profile.');
  const name = input.name.trim();
  if (!name) throw new Error('Company name is required.');
  if (!input.logoDataUrl) throw new Error('Company logo is required before saving the company profile.');
  const slots = Math.max(0, Number.isFinite(input.slotsOpen) ? input.slotsOpen : 0);
  const companyId = `LOCAL-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const initials = name.split(/\s+/).slice(0, 3).map(part => part[0]).join('').toUpperCase();
  const program = input.acceptedPrograms[0] ?? '';
  const location = [input.province].filter(Boolean).join(', ');
  const currentUser = getSession()?.user;
  const record: StoredCompany = {
    ownerId: currentUser?.portal === 'supervisor' ? currentUser.id : undefined, published: currentUser?.portal === 'supervisor' ? false : true,
    id: companyId, partnerId: `HTE-${new Date().getFullYear()}-${companyId.slice(-6)}`,
    name, initials, subtitle: 'OJT Partner', location, municipality: '',
    program, availability: slots > 0 && input.status === 'Active' ? 'accepting' : 'not-accepting',
    slotsOpen: slots, availableSlots: slots, totalSlots: slots, occupiedSlots: 0,
    description: input.partnershipRemarks || 'OJT partner company.',
    acceptedPrograms: [...input.acceptedPrograms], opportunityFocus: [], requirements: [...(input.keyRequirements ?? [])], preferredSkills: [...(input.preferredSkills ?? [])],
    contactName: input.contactName, contactRole: input.contactRole, contactPhone: input.contactPhone,
    contactEmail: input.contactPersonEmail || input.companyEmail,
    logoDataUrl: input.logoDataUrl, companyStatus: input.status, status: input.status,
    province: input.province, companyEmail: input.companyEmail, companyPhone: input.companyPhone,
    website: input.website, partnershipRemarks: input.partnershipRemarks,
    contactPersonEmail: input.contactPersonEmail, companyAddress: input.address,
    academicProgramHours: { BSIT: 500, BSCS: 500 },
  };
  await writeCompany(record, 'add');
  return record;
}

export async function getCompanyById(id: string): Promise<StoredCompany | undefined> {
  if (!id?.trim()) return undefined;
  return (await readStoredCompanies()).find(company => company.id === id);
}

export async function updateCompany(id: string, input: Partial<NewCompanyInput>): Promise<StoredCompany> {
  const current = await getCompanyById(id);
  if (!current) throw new Error('Company not found. It may have been deleted.');
  const activeUser = getSession()?.user;
  if (!activeUser || activeUser.portal !== 'supervisor') throw new Error('Only a Company Supervisor can edit a company profile.');
  if (activeUser.portal === 'supervisor' && current.ownerId !== activeUser.id) throw new Error('You can only manage your own company profile.');
  const name = input.name?.trim() || current.name;
  if (!(input.logoDataUrl || current.logoDataUrl)) throw new Error('Company logo is required before saving the company profile.');
  const acceptedPrograms = input.acceptedPrograms ?? current.acceptedPrograms;
  const slots = Math.max(0, input.slotsOpen ?? current.totalSlots ?? current.availableSlots);
  if (slots < Number(current.occupiedSlots ?? 0)) throw new Error(`Available capacity cannot be reduced below the ${current.occupiedSlots} students already deployed to this company.`);
  const status = input.status ?? current.status;
  const municipality = input.municipality ?? current.municipality;
  const province = input.province ?? current.province ?? '';
  const updated: StoredCompany = {
    ...current, ...input, id, name, logoDataUrl: input.logoDataUrl ?? current.logoDataUrl,
    initials: name.split(/\s+/).slice(0, 3).map(part => part[0]).join('').toUpperCase(),
    municipality, province, location: [province].filter(Boolean).join(', '),
    companyAddress: input.address ?? current.companyAddress,
    companyEmail: input.companyEmail ?? current.companyEmail,
    companyPhone: input.companyPhone ?? current.companyPhone,
    website: input.website ?? current.website,
    contactName: input.contactName ?? current.contactName,
    contactRole: input.contactRole ?? current.contactRole,
    contactPhone: input.contactPhone ?? current.contactPhone,
    contactPersonEmail: input.contactPersonEmail ?? current.contactPersonEmail,
    program: acceptedPrograms[0] ?? '', acceptedPrograms: [...acceptedPrograms],
    slotsOpen: slots, availableSlots: Math.max(0, slots - (current.occupiedSlots ?? 0)), totalSlots: slots, occupiedSlots: current.occupiedSlots ?? 0,
    availability: (slots - (current.occupiedSlots ?? 0)) > 0 && status === 'Active' ? 'accepting' : 'not-accepting',
    status, companyStatus: status,
    description: input.partnershipRemarks ?? current.description,
    partnershipRemarks: input.partnershipRemarks ?? current.partnershipRemarks,
    requirements: input.keyRequirements ?? current.requirements ?? [],
    preferredSkills: input.preferredSkills ?? current.preferredSkills ?? [],
    contactEmail: input.contactPersonEmail ?? input.companyEmail ?? current.contactEmail,
  };
  if (current.published) {
    const missing = missingCompanyPublishFields(updated);
    if (missing.length) throw new Error(`This published company cannot be saved with incomplete information. Complete: ${missing.join('; ')}.`);
  }
  await writeCompany(updated, 'put');
  return updated;
}

export async function deleteCompany(id: string): Promise<void> {
  const activeUser = getSession()?.user;
  if (!activeUser || activeUser.portal !== 'supervisor') throw new Error('Only a Company Supervisor can delete a company profile.');
  const company = await getCompanyById(id);
  if (activeUser.portal === 'supervisor' && company?.ownerId !== activeUser.id) throw new Error('You can only delete your own company profile.');
  const exists = await getCompanyById(id);
  if (!exists) throw new Error('Company not found. It may already have been deleted.');
  const hasApplications = (() => { try { return (JSON.parse(localStorage.getItem('ojtflow_applications') || '[]') as Array<{companyId?:string}>).some(item => item.companyId === id); } catch { return false; } })();
  const hasDeployments = (() => { try { return (JSON.parse(localStorage.getItem('ojtflow_deployments') || '[]') as Array<{companyId?:string;status?:string}>).some(item => item.companyId === id && item.status !== 'Undeployed'); } catch { return false; } })();
  if (hasApplications || hasDeployments) throw new Error('This company has application or deployment history and cannot be deleted. Unpublish it or mark it inactive instead.');
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Unable to delete company.'));
      tx.onabort = () => reject(tx.error ?? new Error('Company deletion was cancelled.'));
    });
  } finally { db.close(); }
}

const delay = (ms = 100): Promise<void> => new Promise(resolve => window.setTimeout(resolve, ms));

/** Reserves or releases company capacity for a supervisor-accepted application. */
export async function adjustCompanyOccupiedSlots(companyId: string, change: 1 | -1, applicationId?: string): Promise<void> {
  const user = getSession()?.user;
  if (!user || !['coordinator', 'supervisor', 'student'].includes(user.portal)) throw new Error('Please sign in to update company application capacity.');
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const request = store.get(companyId);
      let failure: Error | null = null;
      request.onsuccess = () => {
        const company = request.result as StoredCompany | undefined;
        if (!company) {
          failure = new Error('Company record not found while updating deployment slots.');
          tx.abort();
          return;
        }
        const total = Math.max(0, Number(company.totalSlots ?? company.slotsOpen ?? company.availableSlots ?? 0));
        const currentOccupied = Math.max(0, Math.min(total, Number(company.occupiedSlots ?? 0)));
        const ledger = { ...(company.deploymentSlotLedger ?? {}) };
        // Application-scoped ledger makes reservation/release idempotent. An
        // absent ledger entry is distinct from an explicit released (false) entry.
        if (applicationId && Object.prototype.hasOwnProperty.call(ledger, applicationId) && ledger[applicationId] === (change === 1)) return;
        if (user.portal === 'supervisor' && company.ownerId !== user.id) {
          failure = new Error('You can only reserve slots for your own company.'); tx.abort(); return;
        }
        if (change === 1 && currentOccupied >= total) {
          failure = new Error('No deployment slots remain for this company.');
          tx.abort();
          return;
        }
        const occupied = Math.max(0, Math.min(total, currentOccupied + change));
        const available = Math.max(0, total - occupied);
        if (applicationId) ledger[applicationId] = change === 1;
        store.put({
          ...company, totalSlots:total, occupiedSlots:occupied, availableSlots:available,
          slotsOpen:available, deploymentSlotLedger: ledger,
          availability:company.status === 'Active' && available > 0 ? 'accepting' : 'not-accepting',
        } satisfies StoredCompany);
      };
      request.onerror = () => { failure = new Error('Unable to read company capacity.'); tx.abort(); };
      tx.oncomplete = () => {
        try { localStorage.setItem('ojtflow_company_records_updated', String(Date.now())); } catch { /* best-effort cross-tab notification */ }
        resolve();
      };
      tx.onerror = () => reject(failure ?? tx.error ?? new Error('Unable to update company deployment slots.'));
      tx.onabort = () => reject(failure ?? tx.error ?? new Error('Company slot update was cancelled.'));
    });
  } finally { db.close(); }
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
  await delay();
  // Students see only active companies that currently have open slots.
  const companies = (await readStoredCompanies())
    .filter(company => Boolean(company.ownerId) && company.published === true && company.status === 'Active' && company.availableSlots > 0)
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
  await delay();
  const user = getSession()?.user;
  if (!user || user.portal !== 'coordinator') throw new Error('Coordinator access is required to browse published companies.');
  // Coordinators can only browse company profiles that the company supervisor has published.
  const records: CompanyManagementRecord[] = (await readStoredCompanies())
    .filter(company => Boolean(company.ownerId) && company.published === true)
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
  if (!company || !company.ownerId || company.published !== true) throw new Error('Published company not found. The company may be unpublished or the link is invalid.');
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
      acceptedPrograms: (company.acceptedPrograms ?? []).map(code => ({ code, requiredHours: company.academicProgramHours?.[code] ?? 0 })),
      availableSlots: company.availableSlots, allocationNote: '—', companyStatus: company.status,
      partnershipRemarks: company.partnershipRemarks || '—',
      keyRequirements: company.requirements ?? [], preferredSkills: company.preferredSkills ?? [],
    },
    verificationText: 'Company record', lastUpdated: 'Recently updated',
  };
}

export async function getAddCompanyForm() {
  const user = getSession()?.user;
  if (!user || user.portal !== 'supervisor') throw new Error('Supervisor access is required.');
  return { form: mockAddCompanyForm, provinces: mockCompanyProvinces };
}

export async function getEditCompanyForm() {
  const user = getSession()?.user;
  if (!user || user.portal !== 'supervisor') throw new Error('Supervisor access is required.');
  return { form: mockEditCompanyForm, provinces: mockCompanyProvinces };
}


export async function getSupervisorCompany() {
  const user = getSession()?.user;
  if (!user || user.portal !== 'supervisor') throw new Error('Supervisor access is required.');
  return (await readStoredCompanies()).find(company => company.ownerId === user.id);
}

export async function publishSupervisorCompany(published: boolean): Promise<StoredCompany> {
  const company = await getSupervisorCompany();
  if (!company) throw new Error('Create your company profile before publishing it.');

  if (published) {
    const missing = missingCompanyPublishFields(company);
    if (missing.length) throw new Error(`Cannot publish company. Please complete: ${missing.join('; ')}.`);
  }

    const updated = { ...company, published };
  await writeCompany(updated, 'put');
  return updated;
}

/** Registered company totals for Coordinator dashboard; includes unpublished profiles. */
export async function getCoordinatorCompanyStats(program?: string): Promise<{ totalCompanies: number; publishedCompanies: number; activeCompanies: number; availableSlots: number }> {
  const user = getSession()?.user;
  if (!user || user.portal !== 'coordinator') throw new Error('Coordinator access is required.');
  let companies = (await readStoredCompanies()).filter(company => Boolean(company.ownerId));
  const selected = (program || '').trim().toLocaleLowerCase();
  if (selected && selected !== 'all programs (cics)') {
    companies = companies.filter(company => (company.acceptedPrograms || []).some(item => item.trim().toLocaleLowerCase() === selected) || (company.program || '').trim().toLocaleLowerCase() === selected);
  }
  return {
    totalCompanies: companies.length,
    publishedCompanies: companies.filter(company => company.published === true).length,
    activeCompanies: companies.filter(company => company.published === true && company.status === 'Active').length,
    availableSlots: companies.filter(company => company.published === true && company.status === 'Active').reduce((sum, company) => sum + Number(company.availableSlots || 0), 0),
  };
}


/**
 * Coordinator dashboard capacity totals. Slot occupancy is read from the
 * company record maintained by the application acceptance/rejection/cancellation
 * workflow; deployment status is deliberately not used to infer occupancy.
 * Only published, active partner companies are currently available for OJT.
 */
export async function getCoordinatorCompanySlotStats(program?: string): Promise<{ occupied: number; available: number; total: number }> {
  const user = getSession()?.user;
  if (!user || user.portal !== 'coordinator') throw new Error('Coordinator access is required.');
  let companies = (await readStoredCompanies()).filter(company => Boolean(company.ownerId) && company.published === true && company.status === 'Active');
  const selected = (program || '').trim().toLocaleLowerCase();
  if (selected && selected !== 'all programs (cics)') {
    companies = companies.filter(company => (company.acceptedPrograms || []).some(item => item.trim().toLocaleLowerCase() === selected)
      || (company.program || '').trim().toLocaleLowerCase() === selected);
  }
  return companies.reduce((totals, company) => {
    const total = Math.max(0, Number(company.totalSlots ?? company.slotsOpen ?? company.availableSlots ?? 0));
    // occupiedSlots is the persisted aggregate maintained alongside the
    // application-scoped ledger by adjustCompanyOccupiedSlots(). Do not infer
    // occupancy from deployment records: undeployment intentionally keeps it reserved.
    const storedOccupied = Math.max(0, Number(company.occupiedSlots || 0));
    const occupied = Math.min(total, storedOccupied);
    const available = Math.max(0, total - occupied);
    totals.occupied += occupied;
    totals.available += available;
    totals.total += total;
    return totals;
  }, { occupied: 0, available: 0, total: 0 });
}
