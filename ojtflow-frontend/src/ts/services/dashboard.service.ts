import { getCoordinatorCompanyStats, getCoordinatorCompanySlotStats } from './company.service';
import { getCoordinatorStudents, getStudentProfile } from './student.service';
import { getCoordinatorApplications, getStudentApplications } from './application.service';
import { getEligibilityPage } from './eligibility.service';
import { getStudentRequirements } from './requirement.service';
import { getMyDeployment } from './deployment.service';
import { ENV } from '../core/env';
import { api } from '../core/api-client';
import { getSession } from '../core/session';
import { mockCoordinatorDashboard } from '../mocks/coordinator-dashboard.mock';
import type { StudentDashboardData } from '../types/student.types';
import type { CoordinatorDashboardMock } from '../types/analytics.types';
import type { DonutChartItem } from '../charts/donut-chart';

export async function getStudentDashboard(): Promise<StudentDashboardData> {
  const session = getSession();
  const [student, appData, requirementData, deployment] = await Promise.all([
    getStudentProfile(),
    getStudentApplications(),
    getStudentRequirements(),
    getMyDeployment(),
  ]);

  let studentEligibility = 'For Review';
  if (!ENV.useMocks && session?.accessToken) {
    try {
      const elig = await api.get<{ status?: string }>('eligibility/me', {
        accessToken: session.accessToken,
      });
      studentEligibility =
        elig?.status === 'ELIGIBLE'
          ? 'Eligible'
          : elig?.status === 'NOT_ELIGIBLE'
            ? 'Not Eligible'
            : 'For Review';
    } catch {
      studentEligibility = 'For Review';
    }
  }

  const studentApps = appData.records;
  const uploaded = requirementData.records.filter((x) => x.status === 'Passed').length;
  const deployed = Boolean(
    deployment.placement && deployment.placement.status.status === 'Deployed',
  );

  return {
    student,
    eligibility: studentEligibility,
    deploymentStatus: deployed ? 'Deployed' : 'Not Yet Deployed',
    applications: {
      total: studentApps.length,
      underReview: studentApps.filter((x) => x.status === 'Under Review').length,
      accepted: studentApps.filter((x) => x.status === 'Accepted').length,
      rejected: studentApps.filter((x) => x.status === 'Rejected').length,
      pending: studentApps.filter((x) => x.status === 'Pending Decision').length,
      cancelled: studentApps.filter((x) => x.status === 'Cancelled').length,
    },
    requirements: {
      total: requirementData.records.length,
      completed: uploaded,
      pendingVerification: requirementData.records.filter((x) => x.status === 'Pending').length,
      forRevision: requirementData.records.filter((x) => x.status === 'Missing').length,
    },
  };
}

export async function getCoordinatorDashboard(
  selectedProgram = 'All Programs (CICS)',
): Promise<CoordinatorDashboardMock> {
  const [students, apps, eligibility, companyStats, slotStats] = await Promise.all([
    getCoordinatorStudents(),
    getCoordinatorApplications(),
    getEligibilityPage(),
    getCoordinatorCompanyStats(selectedProgram),
    getCoordinatorCompanySlotStats(selectedProgram),
  ]);

  const isAll = !selectedProgram || selectedProgram === 'All Programs (CICS)';
  const matchesProgram = (program: string) => isAll || program === selectedProgram;

  const filteredStudents = students.records.filter((s) => matchesProgram(s.program));
  const filteredApps = apps.records.filter((a) => matchesProgram(a.academicProgram));
  const filteredEligibility = eligibility.records.filter((e) => matchesProgram(e.program));

  const eligibleCount = filteredEligibility.filter((e) => e.status === 'Eligible').length;
  const pendingApplications = filteredApps.filter(
    (item) => item.status === 'Pending' || item.status === 'Under Review',
  ).length;
  const placementConfirmed = filteredStudents.filter((s) => s.ojtStatus === 'In Progress').length;

  const dashboard = JSON.parse(
    JSON.stringify(mockCoordinatorDashboard),
  ) as CoordinatorDashboardMock;

  const values: Record<string, number> = {
    'Total OJT Students': filteredStudents.length,
    'Eligible Students': eligibleCount,
    'Pending Applications': pendingApplications,
    'Available Company Slots': slotStats.available,
    'Placement Confirmed': placementConfirmed,
    'Total Companies': companyStats.totalCompanies,
  };

  dashboard.kpis = dashboard.kpis.map((kpi) => ({
    ...kpi,
    value: values[kpi.label] ?? 0,
  }));

  const statusDistribution: DonutChartItem[] = [
    {
      label: 'Pending',
      value: filteredApps.filter((a) => a.status === 'Pending').length,
      color: '#E5A000',
    },
    {
      label: 'Under Review',
      value: filteredApps.filter((a) => a.status === 'Under Review').length,
      color: '#3976B9',
    },
    {
      label: 'Accepted',
      value: filteredApps.filter((a) => a.status === 'Accepted').length,
      color: '#2A9D8F',
    },
    {
      label: 'Rejected',
      value: filteredApps.filter((a) => a.status === 'Rejected').length,
      color: '#D95D5D',
    },
  ].filter((item) => item.value > 0);

  dashboard.statusDistribution = statusDistribution;
  dashboard.slotTotals = {
    occupied: slotStats.occupied,
    available: slotStats.available,
    total: slotStats.total,
  };
  dashboard.slotUtilization = [
    { label: 'Occupied Slots', value: slotStats.occupied, color: '#B00D26' },
    { label: 'Available Slots', value: slotStats.available, color: '#2A9D8F' },
  ].filter((item) => item.value > 0);

  dashboard.readinessDistribution = [
    {
      label: 'Awaiting Eligibility Review',
      value: filteredEligibility.filter((e) => e.status === 'For Review').length,
      color: '#8B95A5',
    },
    {
      label: 'Eligible',
      value: eligibleCount,
      color: '#2A9D8F',
    },
    {
      label: 'Not Eligible',
      value: filteredEligibility.filter((e) => e.status === 'Not Eligible').length,
      color: '#D95D5D',
    },
  ].filter((item) => item.value > 0);

  dashboard.readinessTotal = filteredStudents.length;
  dashboard.monthlyAnalytics = [];
  dashboard.velocityLabel = 'Live Database Snapshot';
  dashboard.chartSubtitle = 'Real-time metrics synchronized from Neon PostgreSQL.';
  dashboard.chartFootnote = 'Live production data.';

  return dashboard;
}
