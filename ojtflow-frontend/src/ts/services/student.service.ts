import { ENV } from '../core/env';
import { api } from '../core/api-client';
import { getSession } from '../core/session';
import {
  mockCoordinatorStudentsPage,
  coordinatorStudentDetailsMock,
} from '../mocks/coordinator-students.mock';
import type { StudentDashboardData, RegisteredStudentRecord } from '../types/student.types';
import type { User } from '../types/user.types';
import { getCoordinatorStudentRequirementRecords } from './requirement.service';

const ACCOUNTS = 'ojtflow_student_accounts';
type StoredAccount = { user: User; passwordHash: string };

interface BackendStudent {
  id: string;
  studentNumber: string;
  yearLevel?: number;
  section?: string | null;
  accumulatedOjtHours?: number;
  user: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
  };
  program?: {
    code?: string;
    name?: string;
    requiredOjtHours?: number;
  };
  eligibility?: {
    status?: string;
    approvedCount?: number;
    totalCount?: number;
    completionPercentage?: number;
  } | null;
  deployments?: Array<{ id: string; status: string }>;
  applications?: Array<{
    id: string;
    status: string;
    deploymentRequestStatus: string;
  }>;
}

function getRegisteredStudents(): User[] {
  try {
    const raw = localStorage.getItem(ACCOUNTS);
    if (!raw) return [];
    const accounts = JSON.parse(raw) as StoredAccount[];
    return Array.isArray(accounts)
      ? accounts
          .filter((a) => a?.user?.portal === 'student' && typeof a.user.email === 'string')
          .map((a) => a.user)
      : [];
  } catch {
    return [];
  }
}

export async function getStudentProfile(): Promise<StudentDashboardData['student']> {
  const session = getSession();
  const user = session?.user;
  if (!user || user.portal !== 'student') throw new Error('Student session not found.');

  if (!ENV.useMocks) {
    const token = session?.accessToken;
    if (!token) throw new Error('Session expired.');
    const me = await api.get<{
      firstName: string;
      lastName: string;
      student?: {
        studentNumber?: string;
        program?: { code?: string; name?: string };
      };
    }>('auth/me', { accessToken: token });
    const fullName = `${me.firstName} ${me.lastName}`.trim() || user.name;
    return {
      name: fullName,
      firstName: me.firstName || fullName.split(/\s+/)[0] || 'Student',
      studentNumber: me.student?.studentNumber || user.identifier || '23-00001',
      college: 'CICS',
      program: me.student?.program?.code || user.program || 'BSIT',
      academicYear: 'A.Y. 2026-2027',
    };
  }

  const accounts = getRegisteredStudents();
  const current = accounts.find((account) => account.id === user.id) || user;
  return {
    name: current.name,
    firstName: current.name.trim().split(/\s+/)[0] || 'Student',
    studentNumber: current.identifier || 'Not provided',
    college: 'CICS',
    program: current.program || 'Not provided',
    academicYear: 'A.Y. 2026-2027',
  };
}

export async function getCoordinatorStudents() {
  const session = getSession();
  const active = session?.user;
  if (!active || active.portal !== 'coordinator') throw new Error('Coordinator access is required.');

  if (!ENV.useMocks) {
    const token = session?.accessToken;
    if (!token) throw new Error('Session expired.');
    const res = await api.get<{ items: BackendStudent[] }>('students?limit=200', {
      accessToken: token,
    });
    const records: RegisteredStudentRecord[] = (res?.items ?? []).map((item) => {
      const rawStatus = item.eligibility?.status;
      const eligibilityStatus: RegisteredStudentRecord['eligibilityStatus'] =
        rawStatus === 'ELIGIBLE'
          ? 'Eligible'
          : rawStatus === 'NOT_ELIGIBLE'
            ? 'Not Eligible'
            : 'For Review';
      const hasDeployment = (item.deployments ?? []).some((d) => d.status === 'DEPLOYED');
      return {
        id: item.id,
        fullName: `${item.user.firstName} ${item.user.lastName}`.trim(),
        email: item.user.email,
        studentNumber: item.studentNumber || '—',
        program: item.program?.code || 'BSIT',
        eligibilityStatus,
        ojtStatus: hasDeployment ? 'In Progress' : 'Not Started',
      };
    });
    const eligible = records.filter((x) => x.eligibilityStatus === 'Eligible').length;
    return {
      ...mockCoordinatorStudentsPage,
      summary: {
        totalStudents: records.length,
        eligibleStudents: eligible,
        notYetEligibleStudents: records.length - eligible,
      },
      recordsCard: {
        ...mockCoordinatorStudentsPage.recordsCard,
        totalChip: `${records.length} Students`,
        syncNote: 'Live Neon PostgreSQL student records synchronized',
      },
      programs: [...new Set(records.map((x) => x.program))],
      records,
    };
  }

  const records: RegisteredStudentRecord[] = getRegisteredStudents().map((user) => ({
    id: user.id,
    fullName: user.name,
    email: user.email,
    studentNumber: user.identifier || 'Not provided',
    program: user.program || 'Not provided',
    eligibilityStatus: 'For Review',
    ojtStatus: 'Not Started',
  }));
  return {
    ...mockCoordinatorStudentsPage,
    summary: {
      totalStudents: records.length,
      eligibleStudents: 0,
      notYetEligibleStudents: records.length,
    },
    records,
  };
}

export async function getCoordinatorStudentDetails(id?: string) {
  const session = getSession();
  const active = session?.user;
  if (!active || active.portal !== 'coordinator') throw new Error('Coordinator access is required.');
  const studentId = id || new URLSearchParams(window.location.search).get('id') || '';

  if (!ENV.useMocks) {
    const token = session?.accessToken;
    if (!token) throw new Error('Session expired.');
    const item = await api.get<BackendStudent>(`students/${studentId}`, { accessToken: token });
    const rawStatus = item.eligibility?.status;
    const eligibilityStatus =
      rawStatus === 'ELIGIBLE'
        ? 'Eligible'
        : rawStatus === 'NOT_ELIGIBLE'
          ? 'Not Eligible'
          : 'For Review';
    const approved = item.eligibility?.approvedCount ?? 0;
    const total = item.eligibility?.totalCount ?? 8;
    const hasDeployment = (item.deployments ?? []).some((d) => d.status === 'DEPLOYED');
    return {
      ...coordinatorStudentDetailsMock,
      studentNumber: item.studentNumber || '—',
      fullName: `${item.user.firstName} ${item.user.lastName}`.trim(),
      program: item.program?.code || 'BSIT',
      institutionalEmail: item.user.email,
      ojtInformation: {
        academicYear: 'A.Y. 2026–2027',
        eligibilityStatus,
        approvedRequirements: approved,
        totalRequirements: total,
        completionPercentage: Number(item.eligibility?.completionPercentage ?? 0),
        incompleteRequirements: [] as Array<{ id: string; title: string; status: string }>,
        applicationStatus: (item.applications ?? []).length ? 'Active Application' : 'No Applications',
        deploymentStatus: hasDeployment ? 'Officially Deployed' : 'Not Yet Deployed',
      },
    };
  }

  const user = getRegisteredStudents().find((x) => x.id === studentId);
  if (!user) throw new Error('Student record was not found.');
  const requirements = getCoordinatorStudentRequirementRecords(studentId);
  return {
    ...coordinatorStudentDetailsMock,
    studentNumber: user.identifier || 'Not provided',
    fullName: user.name,
    program: user.program || 'Not provided',
    institutionalEmail: user.email,
    ojtInformation: {
      academicYear: 'A.Y. 2026–2027',
      eligibilityStatus: 'For Review',
      approvedRequirements: 0,
      totalRequirements: requirements.length,
      completionPercentage: 0,
      incompleteRequirements: [] as Array<{ id: string; title: string; status: string }>,
      applicationStatus: 'No Applications',
      deploymentStatus: 'Not Yet Deployed',
    },
  };
}

export function getRegisteredStudentAccounts(): User[] {
  return getRegisteredStudents();
}
