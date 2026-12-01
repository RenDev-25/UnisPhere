import { ENV } from '../core/env';
import { api } from '../core/api-client';
import { getSession } from '../core/session';
import { getCompanyById, adjustCompanyOccupiedSlots } from './company.service';
import { createNotifications } from './notification.service';
import { mockCoordinator } from '../mocks/user.mock';
import {
  mockApplicationHeading,
  mockApplicationFilters,
  mockApplicationEmptyState,
  mockApplicationPlacementNotice,
} from '../mocks/application.mock';
import type { ApplicationRecord, CoordinatorApplicationStatus } from '../types/application.types';

const STORAGE_KEY = 'ojtflow_applications';

export type StoredApplication = ApplicationRecord & {
  studentId: string;
  studentName: string;
  studentNumber: string;
  studentEmail: string;
  yearLevel: string;
  verificationStatus: string;
  coordinatorRemarks: string;
  resumeFileName: string;
  resumeMimeType: 'application/pdf';
  resumeDataUrl: string;
  resumeSize: number;
  supervisorRemarks: string;
  deploymentRequestedAt?: string;
  deploymentStatus?: 'Not Requested' | 'Requested' | 'Deployed' | 'Undeployed';
  studentAcceptedAt?: string;
  supervisorDecisionAt?: string;
  supervisorDecision?: 'Accepted' | 'Rejected';
  supervisorDecisionVersion?: number;
  deploymentRequestVersion?: number;
  coordinatorUndeployed?: boolean;
  coordinatorUndeployedAt?: string;
  coordinatorUndeploymentRemarks?: string;
};

interface BackendApplication {
  id: string;
  studentId: string;
  companyId: string;
  status: 'PENDING' | 'UNDER_REVIEW' | 'ACCEPTED' | 'REJECTED' | 'CANCELLED';
  deploymentRequestStatus: 'NOT_REQUESTED' | 'REQUESTED' | 'DEPLOYED' | 'UNDEPLOYED';
  resumeStorageKey?: string;
  resumeFileName?: string;
  resumeSizeBytes?: number;
  supervisorNotes?: string | null;
  coordinatorNotes?: string | null;
  decidedAt?: string | null;
  offerAcceptedAt?: string | null;
  submittedAt: string;
  student?: {
    id: string;
    studentNumber?: string;
    section?: string | null;
    yearLevel?: number;
    user?: { firstName: string; lastName: string; email?: string };
    program?: { code?: string; name?: string };
    eligibility?: { status?: string; completionPercentage?: number } | null;
  };
  company?: {
    id: string;
    name: string;
    industry?: string;
    city?: string | null;
    address?: string | null;
    contactPerson?: string | null;
    contactPhone?: string | null;
  };
  deployment?: {
    id: string;
    status: 'DEPLOYED' | 'COMPLETED' | 'UNDEPLOYED';
    startDate: string;
    endDate: string;
  } | null;
}

interface BackendDeployment {
  id: string;
  applicationId: string;
  studentId: string;
  companyId: string;
  status: 'DEPLOYED' | 'COMPLETED' | 'UNDEPLOYED';
  startDate: string;
  endDate: string;
  confirmedAt?: string;
  undeployedAt?: string | null;
  undeployReason?: string | null;
  student?: {
    id: string;
    studentNumber?: string;
    accumulatedOjtHours?: number;
    user?: { firstName: string; lastName: string; email?: string };
    program?: { code?: string; name?: string; requiredOjtHours?: number };
  };
  company?: {
    id: string;
    name: string;
    city?: string | null;
    contactPerson?: string | null;
  };
}

interface PaginatedResult<T> {
  items: T[];
  meta: { total: number; page: number; limit: number; totalPages: number };
}

function getAccessToken(): string {
  const token = getSession()?.accessToken;
  if (!token) throw new Error('Your session has expired. Please sign in again.');
  return token;
}

function mapBackendStatus(status: BackendApplication['status']): ApplicationRecord['status'] {
  switch (status) {
    case 'PENDING':
      return 'Pending Decision';
    case 'UNDER_REVIEW':
      return 'Under Review';
    case 'ACCEPTED':
      return 'Accepted';
    case 'REJECTED':
      return 'Rejected';
    case 'CANCELLED':
      return 'Cancelled';
  }
}

function mapBackendDeploymentStatus(
  status: BackendApplication['deploymentRequestStatus'],
): StoredApplication['deploymentStatus'] {
  switch (status) {
    case 'NOT_REQUESTED':
      return 'Not Requested';
    case 'REQUESTED':
      return 'Requested';
    case 'DEPLOYED':
      return 'Deployed';
    case 'UNDEPLOYED':
      return 'Undeployed';
  }
}

function mapBackendApplicationToStored(raw: BackendApplication): StoredApplication {
  const currentUser = getSession()?.user;
  const studentName = raw.student?.user
    ? `${raw.student.user.firstName} ${raw.student.user.lastName}`.trim()
    : currentUser?.portal === 'student'
      ? currentUser.name
      : 'Student Applicant';
  const companyName = raw.company?.name || 'Partner Company';
  const initials =
    companyName
      .split(/\s+/)
      .slice(0, 3)
      .map((p) => p[0] ?? '')
      .join('')
      .toUpperCase() || 'CO';
  const mappedStatus = mapBackendStatus(raw.status);
  const mappedDeployStatus = mapBackendDeploymentStatus(raw.deploymentRequestStatus);

  const defaultRemarks =
    mappedStatus === 'Accepted'
      ? mappedDeployStatus === 'Deployed'
        ? 'Officially deployed by the OJT Coordinator.'
        : mappedDeployStatus === 'Requested'
          ? 'Offer accepted; awaiting official Coordinator deployment confirmation.'
          : 'Accepted by the company supervisor; review and accept the offer to proceed.'
      : mappedStatus === 'Rejected'
        ? 'Application was not accepted by the company supervisor.'
        : mappedStatus === 'Cancelled'
          ? 'Application cancelled.'
          : 'Application submitted and awaiting company supervisor review.';

  return {
    id: raw.id,
    studentId: raw.studentId,
    studentName,
    studentNumber: raw.student?.studentNumber || currentUser?.identifier || '—',
    studentEmail: raw.student?.user?.email || currentUser?.email || '—',
    companyId: raw.companyId,
    initials,
    companyName,
    location: raw.company?.city || raw.company?.address || 'Philippines',
    dateApplied: (raw.submittedAt || new Date().toISOString()).slice(0, 10),
    academicProgram:
      raw.student?.program?.code ||
      raw.student?.program?.name ||
      currentUser?.program ||
      'BSIT',
    status: mappedStatus,
    remarks: raw.supervisorNotes || raw.coordinatorNotes || defaultRemarks,
    yearLevel: raw.student?.yearLevel ? `Year ${raw.student.yearLevel}` : '3rd Year',
    verificationStatus:
      raw.student?.eligibility?.status === 'ELIGIBLE' ? 'Eligible' : 'For Review',
    coordinatorRemarks: raw.coordinatorNotes || '',
    resumeFileName: raw.resumeFileName || 'resume.pdf',
    resumeMimeType: 'application/pdf',
    resumeDataUrl: raw.resumeStorageKey || '',
    resumeSize: Number(raw.resumeSizeBytes || 1024),
    supervisorRemarks: raw.supervisorNotes || '',
    deploymentRequestedAt: raw.offerAcceptedAt || undefined,
    deploymentStatus: mappedDeployStatus,
    studentAcceptedAt: raw.offerAcceptedAt || undefined,
    supervisorDecisionAt: raw.decidedAt || undefined,
    supervisorDecision:
      raw.status === 'ACCEPTED'
        ? 'Accepted'
        : raw.status === 'REJECTED'
          ? 'Rejected'
          : undefined,
    coordinatorUndeployed: raw.deploymentRequestStatus === 'UNDEPLOYED',
  };
}

const delay = (ms = 100) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

function readAll(): StoredApplication[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    if (!Array.isArray(value)) return [];
    return value.filter((item): item is StoredApplication =>
      Boolean(item && typeof item === 'object' && typeof item.id === 'string'),
    );
  } catch {
    return [];
  }
}

function saveAll(records: StoredApplication[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
}

function requireStudent() {
  const user = getSession()?.user;
  if (!user || user.portal !== 'student') {
    throw new Error('Please sign in using a student account before submitting or viewing applications.');
  }
  return user;
}

function requireSupervisor() {
  const user = getSession()?.user;
  if (!user || user.portal !== 'supervisor') {
    throw new Error('Please sign in using a Supervisor account.');
  }
  return user;
}

function toCoordinatorStatus(status: ApplicationRecord['status']): CoordinatorApplicationStatus {
  return status === 'Pending Decision' ? 'Pending' : status;
}

function readPdfAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === 'string'
        ? resolve(reader.result)
        : reject(new Error('Unable to read the PDF file.'));
    reader.onerror = () => reject(new Error('Unable to read the PDF file.'));
    reader.readAsDataURL(file);
  });
}

export async function getStudentApplicationForCompany(
  companyId: string,
): Promise<StoredApplication | null> {
  const user = requireStudent();
  if (!ENV.useMocks) {
    const token = getAccessToken();
    const res = await api.get<PaginatedResult<BackendApplication>>(
      `applications?companyId=${encodeURIComponent(companyId)}&limit=20`,
      { accessToken: token },
    );
    const matches = (res?.items ?? [])
      .filter((item) => item.companyId === companyId)
      .map(mapBackendApplicationToStored);
    return matches.find((item) => item.status !== 'Cancelled') || matches[0] || null;
  }

  const matches = readAll()
    .filter((item) => item.studentId === user.id && item.companyId === companyId)
    .sort((a, b) => String(b.dateApplied || '').localeCompare(String(a.dateApplied || '')));
  return matches.find((item) => item.status !== 'Cancelled') || matches[0] || null;
}

export async function submitCompanyApplication(
  companyId: string,
  resume: File,
): Promise<StoredApplication> {
  const user = requireStudent();
  if (!(resume instanceof File)) {
    throw new Error('Please upload your resume in PDF format before applying.');
  }
  if (resume.type !== 'application/pdf' || !resume.name.toLowerCase().endsWith('.pdf')) {
    throw new Error('Resume must be a PDF file.');
  }
  if (resume.size < 8) throw new Error('The selected PDF appears to be empty or invalid.');
  if (resume.size > 2 * 1024 * 1024) throw new Error('Resume must not exceed 2 MB.');

  if (!ENV.useMocks) {
    const token = getAccessToken();
    const created = await api.post<BackendApplication>(
      'applications',
      {
        companyId,
        resumeStorageKey: `resumes/${user.id}/${Date.now()}-${resume.name}`,
        resumeFileName: resume.name,
        resumeMimeType: 'application/pdf',
        resumeSizeBytes: resume.size,
      },
      { accessToken: token },
    );
    return mapBackendApplicationToStored(created);
  }

  const resumeDataUrl = await readPdfAsDataUrl(resume);
  const company = await getCompanyById(companyId);
  if (!company) throw new Error('This company is no longer accepting applications.');
  const records = readAll();
  const record: StoredApplication = {
    id: `APP-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    studentId: user.id,
    studentName: user.name,
    studentNumber: user.identifier || 'Not provided',
    studentEmail: user.email,
    companyId,
    initials: company.initials,
    companyName: company.name,
    location: company.location,
    dateApplied: new Date().toISOString().slice(0, 10),
    academicProgram: user.program || 'BSIT',
    status: 'Pending Decision',
    remarks: 'Your application has been submitted and is awaiting company supervisor review.',
    yearLevel: '3rd Year',
    verificationStatus: 'Eligible',
    coordinatorRemarks: '',
    resumeFileName: resume.name,
    resumeMimeType: 'application/pdf',
    resumeDataUrl,
    resumeSize: resume.size,
    supervisorRemarks: '',
  };
  records.push(record);
  saveAll(records);
  createNotifications(
    `application-submitted:${record.id}`,
    [{ id: mockCoordinator.id, portal: 'coordinator' }],
    'New student application',
    `${record.studentName} applied to ${record.companyName}.`,
  );
  return record;
}

export async function getStudentApplications() {
  const user = requireStudent();
  if (!ENV.useMocks) {
    const token = getAccessToken();
    const res = await api.get<PaginatedResult<BackendApplication>>('applications?limit=100', {
      accessToken: token,
    });
    const records = (res?.items ?? []).map(mapBackendApplicationToStored);
    return {
      heading: {
        ...mockApplicationHeading,
        totalLabel: `TOTAL APPLICATIONS: ${String(records.length).padStart(2, '0')}`,
      },
      filters: mockApplicationFilters,
      records,
      emptyState: mockApplicationEmptyState,
      placementNotice: mockApplicationPlacementNotice,
    };
  }

  await delay();
  const records = readAll()
    .filter((item) => item.studentId === user.id)
    .map((item) => ({ ...item, deploymentStatus: item.deploymentStatus || 'Not Requested' }))
    .sort((a, b) => b.dateApplied.localeCompare(a.dateApplied));
  return {
    heading: {
      ...mockApplicationHeading,
      totalLabel: `TOTAL APPLICATIONS: ${String(records.length).padStart(2, '0')}`,
    },
    filters: mockApplicationFilters,
    records,
    emptyState: mockApplicationEmptyState,
    placementNotice: mockApplicationPlacementNotice,
  };
}

export async function getCoordinatorApplications() {
  const user = getSession()?.user;
  if (!user || user.portal !== 'coordinator') throw new Error('Coordinator access is required.');

  if (!ENV.useMocks) {
    const token = getAccessToken();
    const res = await api.get<PaginatedResult<BackendApplication>>('applications?limit=100', {
      accessToken: token,
    });
    const mapped = (res?.items ?? []).map(mapBackendApplicationToStored);
    const records = mapped.map((item) => ({
      id: item.id,
      studentName: item.studentName,
      studentNumber: item.studentNumber,
      academicProgram: item.academicProgram,
      companyName: item.companyName,
      applicationDate: item.dateApplied,
      status: toCoordinatorStatus(item.status),
    }));
    return {
      summary: {
        total: records.length,
        pending: records.filter((x) => x.status === 'Pending').length,
        underReview: records.filter((x) => x.status === 'Under Review').length,
        accepted: records.filter((x) => x.status === 'Accepted').length,
        rejected: records.filter((x) => x.status === 'Rejected').length,
      },
      records,
      totalRecords: records.length,
      pageSize: 10,
    };
  }

  await delay();
  const records = readAll().map((item) => ({
    id: item.id,
    studentName: item.studentName,
    studentNumber: item.studentNumber,
    academicProgram: item.academicProgram,
    companyName: item.companyName,
    applicationDate: item.dateApplied,
    status: toCoordinatorStatus(item.status),
  }));
  return {
    summary: {
      total: records.length,
      pending: records.filter((x) => x.status === 'Pending').length,
      underReview: records.filter((x) => x.status === 'Under Review').length,
      accepted: records.filter((x) => x.status === 'Accepted').length,
      rejected: records.filter((x) => x.status === 'Rejected').length,
    },
    records,
    totalRecords: records.length,
    pageSize: 10,
  };
}

export async function getApplicationDetails(id: string) {
  const user = getSession()?.user;
  if (!user || user.portal !== 'coordinator') throw new Error('Coordinator access is required.');

  if (!ENV.useMocks) {
    const token = getAccessToken();
    const raw = await api.get<BackendApplication>(`applications/${id}`, { accessToken: token });
    const item = mapBackendApplicationToStored(raw);
    return {
      header: {
        backLabel: 'Back to Applications',
        title: 'Application Details',
        subtitle: 'Review the submitted OJT application and record a decision.',
        academicYear: 'A.Y. 2026–2027',
        statusLabel: item.status,
      },
      student: {
        fullName: item.studentName,
        studentNumber: item.studentNumber,
        academicProgram: item.academicProgram,
        yearLevel: item.yearLevel,
        verificationStatus: item.verificationStatus,
      },
      application: {
        applicationId: item.id,
        academicProgram: item.academicProgram,
        applicationDate: item.dateApplied,
        studentEmail: item.studentEmail,
      },
      company: {
        companyName: item.companyName,
        accreditationLabel: 'Partner Company',
        contactPerson: raw.company?.contactPerson || 'Not provided',
        location: item.location,
        contactNumber: raw.company?.contactPhone || 'Not provided',
      },
      statusUpdate: {
        initialStatus: toCoordinatorStatus(item.status),
        coordinatorRemarks: item.coordinatorRemarks,
        maxRemarksLength: 1000,
      },
    };
  }

  await delay();
  const item = readAll().find((record) => record.id === id);
  if (!item) throw new Error('Application not found.');
  const company = await getCompanyById(item.companyId);
  return {
    header: {
      backLabel: 'Back to Applications',
      title: 'Application Details',
      subtitle: 'Review the submitted OJT application and record a decision.',
      academicYear: 'A.Y. 2026–2027',
      statusLabel: item.status,
    },
    student: {
      fullName: item.studentName,
      studentNumber: item.studentNumber,
      academicProgram: item.academicProgram,
      yearLevel: item.yearLevel,
      verificationStatus: item.verificationStatus,
    },
    application: {
      applicationId: item.id,
      academicProgram: item.academicProgram,
      applicationDate: item.dateApplied,
      studentEmail: item.studentEmail,
    },
    company: {
      companyName: item.companyName,
      accreditationLabel: 'Partner Company',
      contactPerson: company?.contactName || 'Not provided',
      location: item.location,
      contactNumber: company?.contactPhone || 'Not provided',
    },
    statusUpdate: {
      initialStatus: toCoordinatorStatus(item.status),
      coordinatorRemarks: item.coordinatorRemarks,
      maxRemarksLength: 1000,
    },
  };
}

export async function updateApplicationDecision(
  id: string,
  status: CoordinatorApplicationStatus,
  remarks: string,
): Promise<void> {
  const user = getSession()?.user;
  if (!user || user.portal !== 'coordinator') {
    throw new Error('Coordinator access is required to update application records.');
  }
  if (!ENV.useMocks) {
    throw new Error(
      'Application acceptance/rejection is decided by the Company Supervisor. Coordinators confirm official deployments once the student accepts the offer.',
    );
  }
  const records = readAll();
  const index = records.findIndex((item) => item.id === id);
  if (index < 0) throw new Error('Application not found.');
  const mapped: ApplicationRecord['status'] = status === 'Pending' ? 'Pending Decision' : status;
  records[index] = {
    ...records[index],
    status: mapped,
    coordinatorRemarks: remarks.trim(),
    remarks: remarks.trim() || records[index].remarks,
  };
  saveAll(records);
}

export async function cancelStudentApplication(applicationId: string): Promise<void> {
  const user = requireStudent();
  if (!ENV.useMocks) {
    const token = getAccessToken();
    await api.post(`applications/${applicationId}/cancel`, undefined, { accessToken: token });
    return;
  }
  const records = readAll();
  const index = records.findIndex((item) => item.id === applicationId && item.studentId === user.id);
  if (index < 0) throw new Error('Your application could not be found.');
  if (records[index].supervisorDecision === 'Accepted') {
    await adjustCompanyOccupiedSlots(records[index].companyId, -1, records[index].id);
  }
  records[index] = {
    ...records[index],
    status: 'Cancelled',
    deploymentStatus: 'Not Requested',
    remarks: 'Application cancelled by the student.',
  };
  saveAll(records);
}

export async function getCoordinatorApplicationCountsByCompany(): Promise<Record<string, number>> {
  const user = getSession()?.user;
  if (!user || user.portal !== 'coordinator') throw new Error('Coordinator access is required.');

  if (!ENV.useMocks) {
    const token = getAccessToken();
    const res = await api.get<PaginatedResult<BackendApplication>>('applications?limit=200', {
      accessToken: token,
    });
    const counts: Record<string, Set<string>> = {};
    for (const item of res?.items ?? []) {
      if (item.status === 'CANCELLED') continue;
      counts[item.companyId] ??= new Set<string>();
      counts[item.companyId].add(item.studentId);
    }
    return Object.fromEntries(
      Object.entries(counts).map(([companyId, students]) => [companyId, students.size]),
    );
  }

  const counts: Record<string, Set<string>> = {};
  for (const item of readAll()) {
    if (item.status === 'Cancelled') continue;
    counts[item.companyId] ??= new Set<string>();
    counts[item.companyId].add(item.studentId);
  }
  return Object.fromEntries(
    Object.entries(counts).map(([companyId, students]) => [companyId, students.size]),
  );
}

export function getAllStoredApplications(): StoredApplication[] {
  return readAll();
}

export async function getSupervisorApplications() {
  const user = requireSupervisor();
  if (!ENV.useMocks) {
    const token = getAccessToken();
    const res = await api.get<PaginatedResult<BackendApplication>>('applications?limit=100', {
      accessToken: token,
    });
    return (res?.items ?? []).map((raw) => {
      const item = mapBackendApplicationToStored(raw);
      return {
        ...item,
        eligibilityStatus:
          raw.student?.eligibility?.status === 'ELIGIBLE' ? 'Eligible' : 'Not Eligible Yet',
        officialDeploymentStatus:
          raw.deploymentRequestStatus === 'UNDEPLOYED'
            ? 'Deployment Cancelled by Coordinator'
            : raw.deployment?.status === 'DEPLOYED'
              ? 'Officially Deployed'
              : raw.status === 'ACCEPTED' && raw.deploymentRequestStatus === 'REQUESTED'
                ? 'Accepted by Student — Awaiting Official Coordinator Deployment'
                : raw.status === 'ACCEPTED'
                  ? 'Awaiting Student Response to Offer'
                  : raw.status === 'REJECTED'
                    ? 'Rejected by Supervisor'
                    : 'Pending Supervisor Decision',
      };
    });
  }

  const records = readAll();
  const owned: StoredApplication[] = [];
  for (const record of records) {
    const company = await getCompanyById(record.companyId);
    if (company?.ownerId === user.id) owned.push(record);
  }
  return owned.map((item) => ({
    ...item,
    eligibilityStatus: 'Eligible',
    officialDeploymentStatus: 'Pending Supervisor Decision',
  }));
}

export async function getSupervisorApplicationDetails(id: string): Promise<StoredApplication> {
  requireSupervisor();
  if (!ENV.useMocks) {
    const token = getAccessToken();
    const raw = await api.get<BackendApplication>(`applications/${id}`, { accessToken: token });
    const item = mapBackendApplicationToStored(raw);
    return {
      ...item,
      eligibilityStatus:
        raw.student?.eligibility?.status === 'ELIGIBLE' ? 'Eligible' : 'Not Eligible Yet',
      officialDeploymentStatus:
        raw.deployment?.status === 'DEPLOYED'
          ? 'Officially Deployed'
          : raw.status === 'ACCEPTED' && raw.deploymentRequestStatus === 'REQUESTED'
            ? 'Accepted by Student — Awaiting Official Coordinator Deployment'
            : raw.status === 'ACCEPTED'
              ? 'Awaiting Student Response to Offer'
              : raw.status === 'REJECTED'
                ? 'Rejected by Supervisor'
                : 'Pending Supervisor Decision',
    } as StoredApplication;
  }

  const item = readAll().find((record) => record.id === id);
  if (!item) throw new Error('Application not found.');
  return item;
}

export async function updateSupervisorApplicationDecision(
  id: string,
  decision: 'Accepted' | 'Rejected',
  remarks = '',
): Promise<void> {
  requireSupervisor();
  if (!ENV.useMocks) {
    const token = getAccessToken();
    await api.patch(
      `applications/${id}/decision`,
      {
        status: decision === 'Accepted' ? 'ACCEPTED' : 'REJECTED',
        ...(remarks.trim() ? { supervisorNotes: remarks.trim() } : {}),
      },
      { accessToken: token },
    );
    return;
  }

  const records = readAll();
  const index = records.findIndex((item) => item.id === id);
  if (index < 0) throw new Error('Application not found.');
  records[index] = {
    ...records[index],
    status: decision,
    supervisorDecision: decision,
    supervisorRemarks: remarks.trim(),
  };
  saveAll(records);
}

export async function getSupervisorAcceptedStudents() {
  return (await getSupervisorApplications()).filter(
    (item) =>
      item.supervisorDecision === 'Accepted' &&
      item.status === 'Accepted' &&
      item.deploymentStatus === 'Requested',
  );
}

export async function requestStudentDeployment(applicationId: string): Promise<void> {
  requireStudent();
  if (!ENV.useMocks) {
    const token = getAccessToken();
    await api.post(`applications/${applicationId}/accept-offer`, undefined, {
      accessToken: token,
    });
    return;
  }

  const records = readAll();
  const index = records.findIndex((item) => item.id === applicationId);
  if (index < 0) throw new Error('Application not found.');
  records[index] = { ...records[index], deploymentStatus: 'Requested' };
  saveAll(records);
}

export async function getCoordinatorDeploymentRequests() {
  const user = getSession()?.user;
  if (!user || user.portal !== 'coordinator') throw new Error('Coordinator access is required.');

  if (!ENV.useMocks) {
    const token = getAccessToken();
    const res = await api.get<PaginatedResult<BackendApplication>>(
      'applications?status=ACCEPTED&deploymentRequestStatus=REQUESTED&limit=100',
      { accessToken: token },
    );
    return (res?.items ?? []).map((raw) => {
      const item = mapBackendApplicationToStored(raw);
      return {
        applicationId: item.id,
        studentId: item.studentId,
        studentName: item.studentName,
        studentNumber: item.studentNumber,
        program: item.academicProgram,
        companyId: item.companyId,
        companyName: item.companyName,
        requestedAt: item.deploymentRequestedAt || item.dateApplied,
        eligibilityStatus:
          raw.student?.eligibility?.status === 'ELIGIBLE' ? 'Eligible' : 'Not Eligible Yet',
      };
    });
  }

  return readAll()
    .filter(
      (item) =>
        item.supervisorDecision === 'Accepted' &&
        item.status === 'Accepted' &&
        item.deploymentStatus === 'Requested',
    )
    .map((item) => ({
      applicationId: item.id,
      studentId: item.studentId,
      studentName: item.studentName,
      studentNumber: item.studentNumber,
      program: item.academicProgram,
      companyId: item.companyId,
      companyName: item.companyName,
      requestedAt: item.deploymentRequestedAt || item.dateApplied,
      eligibilityStatus: 'Eligible',
    }));
}

export async function confirmStudentDeployment(
  applicationId: string,
  deploymentStartDate: string,
  deploymentEndDate: string,
): Promise<void> {
  const user = getSession()?.user;
  if (!user || user.portal !== 'coordinator') throw new Error('Coordinator access is required.');

  if (!ENV.useMocks) {
    const token = getAccessToken();
    await api.post(
      'deployments/confirm',
      {
        applicationId,
        startDate: deploymentStartDate,
        endDate: deploymentEndDate,
      },
      { accessToken: token },
    );
    return;
  }

  const records = readAll();
  const index = records.findIndex((item) => item.id === applicationId);
  if (index < 0) throw new Error('Application not found.');
  records[index] = { ...records[index], deploymentStatus: 'Deployed' };
  saveAll(records);
}

export async function getCoordinatorDeployedStudents() {
  const user = getSession()?.user;
  if (!user || user.portal !== 'coordinator') throw new Error('Coordinator access is required.');

  if (!ENV.useMocks) {
    const token = getAccessToken();
    const res = await api.get<PaginatedResult<BackendDeployment>>(
      'deployments?status=DEPLOYED&limit=100',
      { accessToken: token },
    );
    return (res?.items ?? []).map((item) => ({
      id: item.id,
      studentId: item.studentId,
      studentName: item.student?.user
        ? `${item.student.user.firstName} ${item.student.user.lastName}`.trim()
        : 'Student',
      studentNumber: item.student?.studentNumber || '—',
      program: item.student?.program?.code || 'BSIT',
      companyId: item.companyId,
      companyName: item.company?.name || 'Company',
      deploymentStartDate: (item.startDate || '').slice(0, 10),
      deploymentEndDate: (item.endDate || '').slice(0, 10),
      status: 'Deployed',
      requiredOjtHours: item.student?.program?.requiredOjtHours ?? 486,
      accumulatedOjtHours: Number(item.student?.accumulatedOjtHours ?? 0),
      deploymentDate: (item.startDate || '').slice(0, 10),
      applicationId: item.applicationId,
    }));
  }

  return [];
}

export async function getCoordinatorDeploymentHistory() {
  const user = getSession()?.user;
  if (!user || user.portal !== 'coordinator') throw new Error('Coordinator access is required.');

  if (!ENV.useMocks) {
    const token = getAccessToken();
    const res = await api.get<PaginatedResult<BackendDeployment>>('deployments?limit=100', {
      accessToken: token,
    });
    return (res?.items ?? []).map((item) => ({
      id: item.id,
      studentName: item.student?.user
        ? `${item.student.user.firstName} ${item.student.user.lastName}`.trim()
        : 'Student',
      studentNumber: item.student?.studentNumber || '—',
      companyName: item.company?.name || 'Company',
      deploymentStartDate: (item.startDate || '').slice(0, 10),
      deploymentEndDate: (item.endDate || '').slice(0, 10),
      status:
        item.status === 'DEPLOYED'
          ? 'Deployed'
          : item.status === 'UNDEPLOYED'
            ? 'Undeployed'
            : 'Completed',
      undeployedAt: item.undeployedAt || '',
      undeploymentRemarks: item.undeployReason || '',
      requiredOjtHours: item.student?.program?.requiredOjtHours ?? 486,
      accumulatedOjtHours: Number(item.student?.accumulatedOjtHours ?? 0),
    }));
  }

  return [];
}

export async function getSupervisorDeployedInterns() {
  requireSupervisor();
  if (!ENV.useMocks) {
    const token = getAccessToken();
    const res = await api.get<PaginatedResult<BackendDeployment>>(
      'deployments?status=DEPLOYED&limit=100',
      { accessToken: token },
    );
    return (res?.items ?? []).map((item) => ({
      id: item.id,
      studentName: item.student?.user
        ? `${item.student.user.firstName} ${item.student.user.lastName}`.trim()
        : 'Student',
      studentNumber: item.student?.studentNumber || '—',
      program: item.student?.program?.code || 'BSIT',
      deploymentStartDate: (item.startDate || '').slice(0, 10),
      deploymentEndDate: (item.endDate || '').slice(0, 10),
      status: 'Deployed',
      requiredOjtHours: item.student?.program?.requiredOjtHours ?? 486,
      accumulatedOjtHours: Number(item.student?.accumulatedOjtHours ?? 0),
    }));
  }

  return [];
}

export async function undeployStudent(deploymentId: string, remarks: string): Promise<void> {
  const user = getSession()?.user;
  if (!user || user.portal !== 'coordinator') throw new Error('Coordinator access is required.');
  const cleanRemarks = remarks.trim();
  if (!cleanRemarks) throw new Error('Please provide the reason for undeployment.');

  if (!ENV.useMocks) {
    const token = getAccessToken();
    await api.post(
      `deployments/${deploymentId}/undeploy`,
      { undeployReason: cleanRemarks },
      { accessToken: token },
    );
    return;
  }

  const deployments = (() => {
    try {
      const value: unknown = JSON.parse(localStorage.getItem('ojtflow_deployments') || '[]');
      return Array.isArray(value) ? (value as Array<Record<string, unknown>>) : [];
    } catch {
      return [];
    }
  })();
  const index = deployments.findIndex((item) => item.id === deploymentId && item.status === 'Deployed');
  if (index >= 0) {
    deployments[index] = {
      ...deployments[index],
      status: 'Undeployed',
      undeployedAt: new Date().toISOString(),
      undeploymentRemarks: cleanRemarks,
    };
    localStorage.setItem('ojtflow_deployments', JSON.stringify(deployments));
  }
}
