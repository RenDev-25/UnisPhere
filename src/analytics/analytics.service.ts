import { Injectable } from '@nestjs/common';
import {
  ApplicationStatus,
  DeploymentRequestStatus,
  DeploymentStatus,
  EligibilityStatus,
  RequirementVerificationStatus,
  UserRole,
} from '@prisma/client';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getOverview(actor: AuthenticatedUser) {
    if (actor.role === UserRole.COORDINATOR) {
      return this.getCoordinatorOverview();
    }

    if (actor.role === UserRole.SUPERVISOR) {
      return this.getSupervisorOverview(actor.supervisorCompanyId ?? '');
    }

    return this.getStudentOverview(actor.studentId ?? '');
  }

  private async getCoordinatorOverview() {
    const [
      totalStudents,
      eligibilityGroups,
      activeDeployments,
      completedDeployments,
      pendingRequirementReviews,
      pendingDeploymentRequests,
      companyAgg,
      programs,
    ] = await this.prisma.$transaction([
      this.prisma.student.count(),
      this.prisma.eligibility.groupBy({
        by: ['status'],
        orderBy: { status: 'asc' },
        _count: { status: true },
      }),
      this.prisma.deployment.count({ where: { status: DeploymentStatus.DEPLOYED } }),
      this.prisma.deployment.count({ where: { status: DeploymentStatus.COMPLETED } }),
      this.prisma.studentRequirement.count({
        where: {
          status: {
            in: [
              RequirementVerificationStatus.SUBMITTED,
              RequirementVerificationStatus.UNDER_REVIEW,
            ],
          },
        },
      }),
      this.prisma.application.count({
        where: { deploymentRequestStatus: DeploymentRequestStatus.REQUESTED },
      }),
      this.prisma.company.aggregate({
        where: { deletedAt: null, isActive: true },
        _count: { id: true },
        _sum: { totalSlots: true, occupiedSlots: true },
      }),
      this.prisma.program.findMany({
        where: { isActive: true },
        select: {
          code: true,
          name: true,
          _count: { select: { students: true } },
        },
      }),
    ]);

    const eligibilityBreakdown: Record<EligibilityStatus, number> = {
      PENDING: 0,
      ELIGIBLE: 0,
      NOT_ELIGIBLE: 0,
    };
    for (const row of eligibilityGroups) {
      const countVal =
        typeof row._count === 'object' && row._count !== null ? (row._count.status ?? 0) : 0;
      eligibilityBreakdown[row.status] = countVal;
    }

    const totalSlots = companyAgg._sum.totalSlots ?? 0;
    const occupiedSlots = companyAgg._sum.occupiedSlots ?? 0;

    return {
      role: UserRole.COORDINATOR,
      students: {
        total: totalStudents,
        byEligibility: eligibilityBreakdown,
      },
      deployments: {
        active: activeDeployments,
        completed: completedDeployments,
        pendingDeploymentRequests,
      },
      requirements: {
        pendingReviews: pendingRequirementReviews,
      },
      companies: {
        activeCompanies: companyAgg._count.id,
        totalSlots,
        occupiedSlots,
        availableSlots: Math.max(0, totalSlots - occupiedSlots),
        utilizationPercentage: totalSlots > 0 ? Math.round((occupiedSlots / totalSlots) * 100) : 0,
      },
      programs: programs.map((p) => ({
        code: p.code,
        name: p.name,
        studentCount: p._count.students,
      })),
    };
  }

  private async getSupervisorOverview(companyId: string) {
    const [company, appGroups, activeInterns, completedInterns] = await this.prisma.$transaction([
      this.prisma.company.findUnique({
        where: { id: companyId },
        select: { id: true, name: true, totalSlots: true, occupiedSlots: true },
      }),
      this.prisma.application.groupBy({
        by: ['status'],
        where: { companyId },
        orderBy: { status: 'asc' },
        _count: { status: true },
      }),
      this.prisma.deployment.count({
        where: { companyId, status: DeploymentStatus.DEPLOYED },
      }),
      this.prisma.deployment.count({
        where: { companyId, status: DeploymentStatus.COMPLETED },
      }),
    ]);

    const applicationsByStatus: Record<ApplicationStatus, number> = {
      PENDING: 0,
      UNDER_REVIEW: 0,
      ACCEPTED: 0,
      REJECTED: 0,
      CANCELLED: 0,
    };

    for (const row of appGroups) {
      const countVal =
        typeof row._count === 'object' && row._count !== null ? (row._count.status ?? 0) : 0;
      applicationsByStatus[row.status] = countVal;
    }

    const totalSlots = company?.totalSlots ?? 0;
    const occupiedSlots = company?.occupiedSlots ?? 0;

    return {
      role: UserRole.SUPERVISOR,
      company: company
        ? {
            ...company,
            availableSlots: Math.max(0, totalSlots - occupiedSlots),
          }
        : null,
      applicationsByStatus,
      interns: {
        active: activeInterns,
        completed: completedInterns,
      },
    };
  }

  private async getStudentOverview(studentId: string) {
    const [student, appGroups, activeDeployment] = await this.prisma.$transaction([
      this.prisma.student.findUnique({
        where: { id: studentId },
        include: {
          program: true,
          eligibility: true,
        },
      }),
      this.prisma.application.groupBy({
        by: ['status'],
        where: { studentId },
        orderBy: { status: 'asc' },
        _count: { status: true },
      }),
      this.prisma.deployment.findFirst({
        where: { studentId, status: DeploymentStatus.DEPLOYED },
        include: {
          company: { select: { id: true, name: true, industry: true, city: true } },
        },
      }),
    ]);

    const applicationsByStatus: Record<ApplicationStatus, number> = {
      PENDING: 0,
      UNDER_REVIEW: 0,
      ACCEPTED: 0,
      REJECTED: 0,
      CANCELLED: 0,
    };

    for (const row of appGroups) {
      const countVal =
        typeof row._count === 'object' && row._count !== null ? (row._count.status ?? 0) : 0;
      applicationsByStatus[row.status] = countVal;
    }

    const requiredHours = student?.program.requiredOjtHours ?? 486;
    const accumulatedHours = student?.accumulatedOjtHours ?? 0;

    return {
      role: UserRole.STUDENT,
      eligibility: student?.eligibility ?? null,
      hours: {
        accumulated: accumulatedHours,
        required: requiredHours,
        completionPercentage:
          requiredHours > 0
            ? Math.min(100, Math.round((accumulatedHours / requiredHours) * 100))
            : 0,
      },
      applicationsByStatus,
      activeDeployment,
    };
  }
}