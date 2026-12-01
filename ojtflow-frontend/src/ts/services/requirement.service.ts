import { ENV } from '../core/env';
import { api } from '../core/api-client';
import { getSession } from '../core/session';
import { mockRequirementHeading, mockRequirementAssistance } from '../mocks/requirement.mock';
import type { RequirementRecord, RequirementDetail } from '../types/requirement.types';

const KEY = 'ojtflow_student_requirements';
type RequirementState = 'Passed' | 'Pending' | 'Missing';
type Store = Record<string, RequirementRecord[]>;

interface BackendChecklistResponse {
  items: Array<{
    id: string;
    requirementId: string;
    status: 'APPROVED' | 'PENDING' | 'MISSING' | 'REJECTED';
    submittedAt?: string | null;
    reviewedAt?: string | null;
    coordinatorRemarks?: string | null;
    requirement: {
      id: string;
      code: string;
      title: string;
      category?: string | null;
      description?: string | null;
      displayOrder: number;
    };
  }>;
}

export const OJT_REQUIREMENT_CATALOGUE = [
  { id: 'REQ-001', title: 'Student Information Sheet', category: 'Student Information', icon: 'assignment_ind', description: 'Official student information sheet.', submissionNote: 'Submit at the OJT Office.' },
  { id: 'REQ-002', title: 'Medical Certificate', category: 'Mandatory Clearance', icon: 'medical_services', description: 'Current medical certificate.', submissionNote: 'Present at the OJT Office.' },
  { id: 'REQ-003', title: "Parent's Consent Form", category: 'Mandatory Clearance', icon: 'family_restroom', description: 'Signed parent or guardian consent.', submissionNote: 'Submit signed form at the OJT Office.' },
  { id: 'REQ-004', title: 'Resume / Curriculum Vitae', category: 'Personal Document', icon: 'description', description: 'Updated resume or CV.', submissionNote: 'Provide copy to OJT Office.' },
  { id: 'REQ-005', title: 'Certificate of Registration', category: 'Academic Document', icon: 'school', description: 'Current term Certificate of Registration.', submissionNote: 'Present COR at OJT Office.' },
  { id: 'REQ-006', title: 'Insurance Document', category: 'Mandatory Clearance', icon: 'health_and_safety', description: 'Applicable OJT insurance coverage.', submissionNote: 'Submit insurance certificate.' },
  { id: 'REQ-007', title: 'Endorsement Letter', category: 'Institutional Document', icon: 'approval', description: 'University OJT endorsement letter.', submissionNote: 'Coordinate with OJT Office.' },
  { id: 'REQ-008', title: 'Company Acceptance Letter', category: 'Company Document', icon: 'business_center', description: 'Host establishment acceptance confirmation.', submissionNote: 'Present acceptance letter.' },
];

function read(): Store {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) || '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Store) : {};
  } catch {
    return {};
  }
}

function write(data: Store): void {
  localStorage.setItem(KEY, JSON.stringify(data));
}

function currentUser() {
  const user = getSession()?.user;
  if (!user) throw new Error('Please sign in to view OJT requirements.');
  return user;
}

function studentId(): string {
  const user = currentUser();
  if (user.portal !== 'student') throw new Error('Student access is required.');
  return user.id;
}

export function getCoordinatorStudentRequirementRecords(id: string): RequirementRecord[] {
  const user = currentUser();
  if (user.portal !== 'coordinator') throw new Error('Only the OJT Coordinator can view this record.');
  const all = read();
  return Array.isArray(all[id]) ? all[id] : [];
}

export async function getStudentRequirements() {
  const session = getSession();
  if (!ENV.useMocks) {
    const token = session?.accessToken;
    if (!token) throw new Error('Session expired.');
    const res = await api.get<BackendChecklistResponse>('requirements/me', {
      accessToken: token,
    });
    const records: RequirementRecord[] = (res?.items ?? []).map((entry, idx) => {
      const status: RequirementState =
        entry.status === 'APPROVED'
          ? 'Passed'
          : entry.status === 'PENDING'
            ? 'Pending'
            : 'Missing';
      return {
        id: entry.id,
        number: entry.requirement.displayOrder || idx + 1,
        title: entry.requirement.title,
        category: entry.requirement.category || 'Mandatory Clearance',
        description: entry.requirement.description || 'Pre-deployment OJT requirement.',
        icon: OJT_REQUIREMENT_CATALOGUE[idx]?.icon || 'description',
        status,
        submittedDate: entry.submittedAt ? entry.submittedAt.slice(0, 10) : '—',
        submissionNote:
          status === 'Passed'
            ? 'Physically submitted and verified at the OJT Office.'
            : status === 'Pending'
              ? 'Awaiting physical verification at the OJT Office.'
              : 'Submit at the OJT Office for verification.',
        documentId: entry.requirement.code || entry.id,
        actionRequired: entry.coordinatorRemarks || '',
      };
    });
    const passed = records.filter((r) => r.status === 'Passed').length;
    const pending = records.filter((r) => r.status === 'Pending').length;
    const missing = records.length - passed - pending;
    const overall =
      passed === records.length
        ? 'All Requirements Passed'
        : missing > 0
          ? 'Requirements Incomplete'
          : 'Verification In Progress';
    return {
      heading: {
        ...mockRequirementHeading,
        progressLabel: 'PHYSICAL SUBMISSION & VERIFICATION',
        progressPercent: records.length ? Math.round((passed / records.length) * 100) : 0,
      },
      completion: {
        academicYear: 'A.Y. 2026-2027',
        completed: passed,
        total: records.length,
        actionNeeded: missing + pending,
        status: overall,
        minimumThreshold: 100,
        stage: 'OJT Office Face-to-Face Verification',
        pending,
        missing,
      },
      records,
      detail: null as RequirementDetail | null,
      assistance: mockRequirementAssistance,
    };
  }

  const id = studentId();
  const records = getCoordinatorStudentRequirementRecords(id);
  return {
    heading: { ...mockRequirementHeading, progressLabel: 'PHYSICAL SUBMISSION & VERIFICATION', progressPercent: 0 },
    completion: {
      academicYear: 'A.Y. 2026-2027',
      completed: 0,
      total: records.length,
      actionNeeded: records.length,
      status: 'Verification In Progress',
      minimumThreshold: 100,
      stage: 'OJT Office Face-to-Face Verification',
      pending: 0,
      missing: records.length,
    },
    records,
    detail: null as RequirementDetail | null,
    assistance: mockRequirementAssistance,
  };
}

export async function getRequirementDetails(requirementId: string) {
  const data = await getStudentRequirements();
  const item = data.records.find((r) => r.id === requirementId);
  if (!item) throw new Error('Requirement not found.');
  return {
    requirementId: item.id,
    itemLabel: `Item ${item.number} of ${data.records.length}`,
    category: item.category,
    documentId: item.documentId,
    title: item.title,
    icon: item.icon,
    status: item.status,
    description: item.description,
    evaluationStatus:
      item.status === 'Passed'
        ? 'Passed — physically verified at the OJT Office'
        : item.status === 'Pending'
          ? 'Pending — awaiting physical verification'
          : 'Missing / Not yet completed',
    evaluationNote:
      'Requirements are submitted, checked, and verified face-to-face at the OJT Office.',
    dateChecked: item.submittedDate || '—',
    coordinatorName: 'OJT Coordinator',
    remarks: item.actionRequired || 'Please coordinate with the OJT Office regarding this requirement.',
  } as RequirementDetail;
}

export function updateStudentRequirementStatus(
  id: string,
  requirementId: string,
  status: RequirementState,
  remarks = '',
): void {
  const session = getSession();
  if (!ENV.useMocks) {
    const token = session?.accessToken;
    if (!token) return;
    const mapped = status === 'Passed' ? 'APPROVED' : status === 'Pending' ? 'PENDING' : 'REJECTED';
    void api.patch(
      `requirements/submissions/${requirementId}/review`,
      { status: mapped, ...(remarks.trim() ? { coordinatorRemarks: remarks.trim() } : {}) },
      { accessToken: token },
    );
    return;
  }

  const all = read();
  const records = all[id] || [];
  const index = records.findIndex((r) => r.id === requirementId);
  if (index >= 0) {
    records[index] = { ...records[index], status, actionRequired: remarks.trim() };
    all[id] = records;
    write(all);
  }
}

export function markAllStudentRequirementsPassed(id: string): void {
  const all = read();
  all[id] = (all[id] || []).map((r) => ({ ...r, status: 'Passed' as RequirementState }));
  write(all);
}
