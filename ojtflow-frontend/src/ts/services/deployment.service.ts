import { ENV } from '../core/env';
import { api } from '../core/api-client';
import { getSession } from '../core/session';
import type { DeploymentData } from '../types/deployment.types';

const KEY = 'ojtflow_deployments';

export interface StoredDeployment {
  id: string;
  studentId: string;
  status: 'Placement Confirmed' | 'Deployed' | 'Not Yet Deployed' | 'Undeployed';
  companyId?: string;
  companyName?: string;
  location?: string;
  applicationId?: string;
  program?: string;
  deploymentDate?: string;
  deploymentStartDate?: string;
  deploymentEndDate?: string;
  companySupervisor?: string;
  requiredOjtHours?: number;
  accumulatedOjtHours?: number;
  undeployedAt?: string;
  undeploymentRemarks?: string;
}

interface BackendDeployment {
  id: string;
  applicationId: string;
  studentId: string;
  companyId: string;
  status: 'DEPLOYED' | 'COMPLETED' | 'UNDEPLOYED';
  startDate: string;
  endDate: string;
  undeployedAt?: string | null;
  undeployReason?: string | null;
  student?: {
    accumulatedOjtHours?: number;
    program?: { code?: string; requiredOjtHours?: number };
  };
  company?: {
    name?: string;
    city?: string | null;
    address?: string | null;
    contactPerson?: string | null;
  };
}

export function getStoredDeployments(): StoredDeployment[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(value) ? (value as StoredDeployment[]) : [];
  } catch {
    return [];
  }
}

function duration(start?: string, end?: string): string | null {
  if (!start || !end) return null;
  const days =
    Math.floor(
      (new Date(`${end.slice(0, 10)}T00:00:00`).getTime() -
        new Date(`${start.slice(0, 10)}T00:00:00`).getTime()) /
        86400000,
    ) + 1;
  return Number.isFinite(days) && days > 0 ? `${days} calendar days` : null;
}

function buildDeploymentView(records: StoredDeployment[]): DeploymentData {
  const active = records.filter((item) => item.status === 'Deployed');
  const latest = records[0];
  const deployment = active[0] || latest;
  const isUndeployed = active.length === 0 && Boolean(latest && latest.status === 'Undeployed');
  const start = deployment?.deploymentStartDate || deployment?.deploymentDate || '';
  const history = records.map((item) => ({
    id: item.id,
    companyName: item.companyName || 'Company not recorded',
    location: item.location || null,
    deploymentStartDate: item.deploymentStartDate || item.deploymentDate || null,
    deploymentEndDate: item.deploymentEndDate || null,
    status: item.status,
    undeployedAt: item.undeployedAt || null,
    undeploymentRemarks: item.undeploymentRemarks || null,
    accumulatedOjtHours: Number(item.accumulatedOjtHours || 0),
  }));

  return {
    heading: {
      title: 'My Deployment',
      subtitle: 'View your official OJT company assignment and deployment schedule.',
    },
    deployments: active.map((item) => ({
      companyName: item.companyName || 'Not assigned',
      location: item.location || null,
      deploymentStartDate: item.deploymentStartDate || item.deploymentDate || null,
      deploymentEndDate: item.deploymentEndDate || null,
      applicationId: item.applicationId || null,
    })),
    history,
    placement: deployment
      ? {
          status: {
            title: 'Deployment Status',
            status: isUndeployed ? 'Undeployed' : 'Deployed',
            message: isUndeployed
              ? 'Your previous deployment has ended. Submit a new company application and complete the offer and coordinator review process before being deployed again.'
              : 'You have been officially deployed by the OJT Coordinator.',
          },
          company: {
            companyName: isUndeployed
              ? 'Previous deployment ended (historical information only)'
              : deployment.companyName || 'Not assigned',
            location: isUndeployed ? null : deployment.location || null,
          },
          information: {
            academicProgram: deployment.program || null,
            companySupervisor: isUndeployed ? null : deployment.companySupervisor || null,
            deploymentDate: isUndeployed ? null : start || null,
            deploymentEndDate: isUndeployed ? null : deployment.deploymentEndDate || null,
            deploymentDuration: isUndeployed ? null : duration(start, deployment.deploymentEndDate),
            ojtCoordinator: 'OJT Coordinator',
            requiredOjtHours: deployment.requiredOjtHours ?? 486,
            accumulatedOjtHours: Number(deployment.accumulatedOjtHours || 0),
          },
          progress: isUndeployed ? 'undeployed' : 'deployed',
          placementStatus: isUndeployed ? 'Previous Deployment Ended' : 'Officially Deployed',
          previousDeploymentEnded: isUndeployed,
          undeploymentRemarks: isUndeployed ? deployment.undeploymentRemarks || null : null,
        }
      : null,
  } as DeploymentData;
}

export async function getMyDeployment(): Promise<DeploymentData> {
  const session = getSession();
  const user = session?.user;

  if (!ENV.useMocks) {
    const token = session?.accessToken;
    if (!token || user?.portal !== 'student') return buildDeploymentView([]);
    const res = await api.get<{ items: BackendDeployment[] }>('deployments?limit=50', {
      accessToken: token,
    });
    const mapped: StoredDeployment[] = (res?.items ?? []).map((item) => ({
      id: item.id,
      studentId: item.studentId,
      status:
        item.status === 'DEPLOYED'
          ? 'Deployed'
          : item.status === 'UNDEPLOYED'
            ? 'Undeployed'
            : 'Placement Confirmed',
      companyId: item.companyId,
      companyName: item.company?.name || 'Partner Company',
      location: item.company?.city || item.company?.address || 'Philippines',
      applicationId: item.applicationId,
      program: item.student?.program?.code || user.program || 'BSIT',
      deploymentDate: (item.startDate || '').slice(0, 10),
      deploymentStartDate: (item.startDate || '').slice(0, 10),
      deploymentEndDate: (item.endDate || '').slice(0, 10),
      companySupervisor: item.company?.contactPerson || 'Company Supervisor',
      requiredOjtHours: item.student?.program?.requiredOjtHours ?? 486,
      accumulatedOjtHours: Number(item.student?.accumulatedOjtHours ?? 0),
      undeployedAt: item.undeployedAt || undefined,
      undeploymentRemarks: item.undeployReason || undefined,
    }));
    return buildDeploymentView(mapped);
  }

  const records =
    user?.portal === 'student'
      ? getStoredDeployments().filter((item) => item.studentId === user.id)
      : [];
  return buildDeploymentView(records);
}
