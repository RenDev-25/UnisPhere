import { ENV } from '../core/env';
import { api } from '../core/api-client';
import type { User } from '../types/user.types';
import { getSession } from '../core/session';
import { getCoordinatorStudentRequirementRecords } from './requirement.service';
import type {
  EligibilityPageData,
  EligibilityDetailsData,
  EligibilityRequirementItem,
  EligibilityDecision,
} from '../types/eligibility.types';

const ACCOUNTS = 'ojtflow_student_accounts',
  ELIGIBILITY = 'ojtflow_student_eligibility',
  REMARKS = 'ojtflow_eligibility_remarks';
type Account = { user: User; passwordHash: string };
type Decision = EligibilityDecision | 'Incomplete';

interface BackendStudentEligibility {
  id: string;
  studentNumber: string;
  yearLevel?: number;
  section?: string | null;
  user: { firstName: string; lastName: string; email: string };
  program?: { code?: string; name?: string };
  eligibility?: {
    status?: 'ELIGIBLE' | 'NOT_ELIGIBLE' | 'FOR_REVIEW' | 'INCOMPLETE';
    approvedCount?: number;
    totalCount?: number;
    completionPercentage?: number;
    coordinatorNotes?: string | null;
  } | null;
}

interface BackendChecklistResponse {
  student: BackendStudentEligibility;
  items: Array<{
    id: string;
    requirementId: string;
    status: 'APPROVED' | 'PENDING' | 'MISSING' | 'REJECTED';
    coordinatorRemarks?: string | null;
    requirement: {
      id: string;
      code: string;
      title: string;
      description?: string | null;
      displayOrder: number;
    };
  }>;
  summary: {
    approved: number;
    total: number;
    completionPercentage: number;
  };
}

function mapEligibilityStatus(status?: string): Decision {
  if (status === 'ELIGIBLE') return 'Eligible';
  if (status === 'NOT_ELIGIBLE') return 'Not Eligible';
  if (status === 'INCOMPLETE') return 'Incomplete';
  return 'For Review';
}

function read<T>(key: string): T {
  try {
    return JSON.parse(localStorage.getItem(key) || '{}') as T;
  } catch {
    return {} as T;
  }
}

function accounts(): User[] {
  try {
    const a = JSON.parse(localStorage.getItem(ACCOUNTS) || '[]') as Account[];
    return Array.isArray(a) ? a.filter((x) => x?.user?.portal === 'student').map((x) => x.user) : [];
  } catch {
    return [];
  }
}

function requireCoordinator() {
  const session = getSession();
  const user = session?.user;
  if (!user || user.portal !== 'coordinator') throw new Error('Coordinator access is required.');
  return session;
}

function requirementItems(id: string): EligibilityRequirementItem[] {
  return getCoordinatorStudentRequirementRecords(id).map((r, i) => ({
    id: r.id,
    number: r.number || i + 1,
    title: r.title,
    description: r.description || 'Student pre-deployment requirement.',
    status: r.status === 'Passed' ? 'Passed' : r.status === 'Pending' ? 'Pending' : 'Missing',
  }));
}

export async function getEligibilityPage(): Promise<EligibilityPageData> {
  const session = requireCoordinator();

  if (!ENV.useMocks) {
    const token = session.accessToken;
    if (!token) throw new Error('Session expired.');
    const res = await api.get<{ items: BackendStudentEligibility[] }>('students?limit=200', {
      accessToken: token,
    });
    const records = (res?.items ?? []).map((item) => {
      const approved = item.eligibility?.approvedCount ?? 0;
      const total = item.eligibility?.totalCount ?? 8;
      return {
        id: item.id,
        studentName: `${item.user.firstName} ${item.user.lastName}`.trim(),
        studentNumber: item.studentNumber || '—',
        program: item.program?.code || 'BSIT',
        requirements: `${approved}/${total} passed`,
        status: mapEligibilityStatus(item.eligibility?.status),
        yearLevel: item.yearLevel ? `Year ${item.yearLevel}` : '3rd Year',
        section: item.section || 'BA IT - 3103',
        studentType: 'Regular Student',
      };
    });
    return {
      records,
      summary: {
        totalStudents: records.length,
        forReview: records.filter((x) => x.status === 'For Review').length,
        eligible: records.filter((x) => x.status === 'Eligible').length,
        incompleteRequirements: records.filter((x) => x.status === 'Incomplete').length,
      },
      programs: [...new Set(records.map((x) => x.program))],
      statuses: ['Eligible', 'For Review', 'Not Eligible', 'Incomplete'],
    };
  }

  const records = accounts().map((user) => {
    const items = requirementItems(user.id);
    const passed = items.filter((x) => x.status === 'Passed').length;
    return {
      id: user.id,
      studentName: user.name,
      studentNumber: user.identifier || 'Not provided',
      program: user.program || 'Not provided',
      requirements: `${passed}/${items.length} passed`,
      status: 'For Review' as Decision,
      yearLevel: 'Not provided',
      section: 'Not provided',
      studentType: 'Regular Student',
    };
  });
  return {
    records,
    summary: {
      totalStudents: records.length,
      forReview: records.length,
      eligible: 0,
      incompleteRequirements: 0,
    },
    programs: [...new Set(records.map((x) => x.program))],
    statuses: ['Eligible', 'For Review', 'Not Eligible', 'Incomplete'],
  };
}

export async function getEligibilityDetails(id: string): Promise<EligibilityDetailsData> {
  const session = requireCoordinator();
  if (!id) throw new Error('A student ID is required.');

  if (!ENV.useMocks) {
    const token = session.accessToken;
    if (!token) throw new Error('Session expired.');
    const checklist = await api.get<BackendChecklistResponse>(`requirements/students/${id}`, {
      accessToken: token,
    });
    const student = checklist.student;
    const items: EligibilityRequirementItem[] = (checklist.items ?? []).map((entry, idx) => ({
      id: entry.id,
      number: entry.requirement.displayOrder || idx + 1,
      title: entry.requirement.title,
      description: entry.requirement.description || 'Student pre-deployment requirement.',
      status:
        entry.status === 'APPROVED'
          ? 'Passed'
          : entry.status === 'PENDING'
            ? 'Pending'
            : 'Missing',
    }));
    const passed = items.filter((x) => x.status === 'Passed').length;
    const pending = items.filter((x) => x.status === 'Pending').length;
    const missing = items.length - passed - pending;
    return {
      student: {
        studentName: `${student.user.firstName} ${student.user.lastName}`.trim(),
        studentNumber: student.studentNumber || '—',
        program: student.program?.code || 'BSIT',
        yearLevel: student.yearLevel ? `Year ${student.yearLevel}` : '3rd Year',
        section: student.section || 'BA IT - 3103',
        studentType: 'Regular Student',
        eligibilityStatus: mapEligibilityStatus(student.eligibility?.status),
      },
      overview: {
        completedRequirements: passed,
        totalRequirements: items.length,
        completionPercentage: items.length ? Math.round((passed / items.length) * 100) : 0,
        standardLabel: 'Physical OJT Office Verification',
        completionMessage:
          passed === items.length
            ? 'All requirements have been physically submitted and passed.'
            : `${passed} passed, ${pending} pending, ${missing} missing or incomplete.`,
      },
      requirements: items,
      coordinatorRemarks: {
        remarks: student.eligibility?.coordinatorNotes || '',
      },
    };
  }

  const user = accounts().find((x) => x.id === id);
  if (!user) throw new Error('Student eligibility record was not found.');
  const items = requirementItems(id);
  const passed = items.filter((x) => x.status === 'Passed').length;
  const remarks = read<Record<string, string>>(REMARKS);
  return {
    student: {
      studentName: user.name,
      studentNumber: user.identifier || 'Not provided',
      program: user.program || 'Not provided',
      yearLevel: 'Not provided',
      section: 'Not provided',
      studentType: 'Regular Student',
      eligibilityStatus: 'For Review',
    },
    overview: {
      completedRequirements: passed,
      totalRequirements: items.length,
      completionPercentage: items.length ? Math.round((passed / items.length) * 100) : 0,
      standardLabel: 'Physical OJT Office Verification',
      completionMessage: `${passed} of ${items.length} passed.`,
    },
    requirements: items,
    coordinatorRemarks: { remarks: remarks[id] || '' },
  };
}

export function saveEligibilityDecision(
  id: string,
  status: 'Eligible' | 'Not Eligible' | 'For Review',
): void {
  const session = requireCoordinator();
  if (!ENV.useMocks) {
    const token = session.accessToken;
    if (!token) return;
    const mapped =
      status === 'Eligible'
        ? 'ELIGIBLE'
        : status === 'Not Eligible'
          ? 'NOT_ELIGIBLE'
          : 'FOR_REVIEW';
    void api.patch(
      `eligibility/students/${id}/override`,
      { status: mapped },
      { accessToken: token },
    );
    return;
  }

  const states = read<Record<string, { status?: Decision }>>(ELIGIBILITY);
  states[id] = { ...states[id], status };
  localStorage.setItem(ELIGIBILITY, JSON.stringify(states));
}

export function saveEligibilityRemarks(id: string, remarks: string): void {
  const session = requireCoordinator();
  if (!ENV.useMocks) {
    const token = session.accessToken;
    if (!token) return;
    void api.patch(
      `eligibility/students/${id}/override`,
      { status: 'FOR_REVIEW', coordinatorNotes: remarks },
      { accessToken: token },
    );
    return;
  }

  const all = read<Record<string, string>>(REMARKS);
  all[id] = remarks;
  localStorage.setItem(REMARKS, JSON.stringify(all));
}
