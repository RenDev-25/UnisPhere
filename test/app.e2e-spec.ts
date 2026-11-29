import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import cookieParser = require('cookie-parser');
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

interface Envelope<T> {
  success: boolean;
  data: T;
  meta?: Record<string, unknown>;
}

describe('UniSphere OJTFlow API (E2E)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const runSuffix = Date.now().toString();
  const studentEmail = `e2e.student.${runSuffix}@g.batstate-u.edu.ph`;
  const studentNumber = `23-9${runSuffix.slice(-4)}`;
  const studentPassword = 'StudentPass123!';
  const supervisorEmail = `e2e.sup.${runSuffix}@partner.example.com`;
  const companyName = `E2E Partner Tech ${runSuffix}`;

  let coordinatorToken = '';
  let studentToken = '';
  let supervisorToken = '';
  let createdStudentId = '';
  let createdStudentUserId = '';
  let createdCompanyId = '';
  let createdApplicationId = '';
  let createdDeploymentId = '';

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: false },
      }),
    );

    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    if (createdDeploymentId) {
      await prisma.deployment.deleteMany({ where: { id: createdDeploymentId } });
    }
    if (createdApplicationId) {
      await prisma.applicationHistory.deleteMany({
        where: { applicationId: createdApplicationId },
      });
      await prisma.application.deleteMany({ where: { id: createdApplicationId } });
    }
    if (createdCompanyId) {
      const companySupervisors = await prisma.supervisor.findMany({
        where: { companyId: createdCompanyId },
        select: { id: true, userId: true },
      });
      const supUserIds = companySupervisors.map((s) => s.userId);
      if (supUserIds.length > 0) {
        await prisma.notification.deleteMany({ where: { userId: { in: supUserIds } } });
      }
      await prisma.supervisor.deleteMany({ where: { companyId: createdCompanyId } });
      if (supUserIds.length > 0) {
        await prisma.user.deleteMany({ where: { id: { in: supUserIds } } });
      }
      await prisma.companyProgram.deleteMany({ where: { companyId: createdCompanyId } });
      await prisma.company.deleteMany({ where: { id: createdCompanyId } });
    }
    if (createdStudentId) {
      await prisma.studentRequirement.deleteMany({ where: { studentId: createdStudentId } });
      await prisma.eligibility.deleteMany({ where: { studentId: createdStudentId } });
      await prisma.student.deleteMany({ where: { id: createdStudentId } });
    }
    if (createdStudentUserId) {
      await prisma.notification.deleteMany({ where: { userId: createdStudentUserId } });
      await prisma.user.deleteMany({ where: { id: createdStudentUserId } });
    }

    await app.close();
  });

  it('GET /api/v1/health/live and /ready return healthy statuses', async () => {
    const liveRes = await request(app.getHttpServer()).get('/api/v1/health/live').expect(200);
    const liveBody = liveRes.body as Envelope<{ status: string }>;
    expect(liveBody.success).toBe(true);
    expect(liveBody.data.status).toBe('ok');

    const readyRes = await request(app.getHttpServer()).get('/api/v1/health/ready').expect(200);
    const readyBody = readyRes.body as Envelope<{ status: string; database: string }>;
    expect(readyBody.success).toBe(true);
    expect(readyBody.data.status).toBe('ready');
    expect(readyBody.data.database).toBe('connected');
  });

  it('Authenticates seeded coordinator account', async () => {
    const coordinatorPassword = process.env.SEED_COORDINATOR_PASSWORD || 'Coordinator123!';
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: 'coordinator@ojtflow.local',
        password: coordinatorPassword,
      })
      .expect(200);

    const body = res.body as Envelope<{ accessToken: string }>;
    expect(body.success).toBe(true);
    expect(body.data.accessToken).toBeTruthy();
    coordinatorToken = body.data.accessToken;
  });

  it('Registers a student and logs in', async () => {
    const regRes = await request(app.getHttpServer())
      .post('/api/v1/auth/register-student')
      .send({
        email: studentEmail,
        password: studentPassword,
        studentNumber,
        programCode: 'BSIT',
        firstName: 'E2E',
        lastName: 'Student',
        section: 'IT BA - 3103',
        yearLevel: 3,
      })
      .expect(201);

    const regBody = regRes.body as Envelope<{
      user: { id: string };
    }>;
    createdStudentUserId = regBody.data.user.id;

    const studentRecord = await prisma.student.findUniqueOrThrow({
      where: { userId: createdStudentUserId },
    });
    createdStudentId = studentRecord.id;

    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: studentEmail, password: studentPassword })
      .expect(200);

    studentToken = (loginRes.body as Envelope<{ accessToken: string }>).data.accessToken;
    expect(studentToken).toBeTruthy();
  });

  it('Creates a host company, provisions a supervisor, and enforces first-login password change', async () => {
    const compRes = await request(app.getHttpServer())
      .post('/api/v1/companies')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({
        name: companyName,
        industry: 'Software Engineering',
        address: 'Alangilan Innovation Hub, Batangas City',
        city: 'Batangas City',
        totalSlots: 2,
        isPublished: true,
        programCodes: ['BSIT'],
      })
      .expect(201);

    createdCompanyId = (compRes.body as Envelope<{ id: string }>).data.id;
    expect(createdCompanyId).toBeTruthy();

    const supRes = await request(app.getHttpServer())
      .post('/api/v1/supervisors')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({
        email: supervisorEmail,
        companyId: createdCompanyId,
        firstName: 'E2E',
        lastName: 'Supervisor',
        position: 'Engineering Lead',
        department: 'Software Development',
      })
      .expect(201);

    const supBody = supRes.body as Envelope<{
      temporaryPassword: string;
    }>;
    const supTempPass = supBody.data.temporaryPassword;
    expect(supTempPass).toBeTruthy();

    const supLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: supervisorEmail, password: supTempPass })
      .expect(200);

    const supTempToken = (supLogin.body as Envelope<{ accessToken: string }>).data.accessToken;
    const supNewPass = 'SupPass123!';

    await request(app.getHttpServer())
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${supTempToken}`)
      .send({ currentPassword: supTempPass, newPassword: supNewPass })
      .expect(200);

    const supFinalLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: supervisorEmail, password: supNewPass })
      .expect(200);

    supervisorToken = (supFinalLogin.body as Envelope<{ accessToken: string }>).data.accessToken;
    expect(supervisorToken).toBeTruthy();
  });

  it('Submits and verifies all 8 OJT requirements, transitioning student to ELIGIBLE', async () => {
    const checklistRes = await request(app.getHttpServer())
      .get('/api/v1/requirements/me')
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(200);

    const checklist = (
      checklistRes.body as Envelope<{
        items: Array<{ id: string; requirementId: string }>;
      }>
    ).data;

    expect(checklist.items.length).toBeGreaterThanOrEqual(8);

    for (const item of checklist.items) {
      await request(app.getHttpServer())
        .post(`/api/v1/requirements/me/${item.requirementId}/submit`)
        .set('Authorization', `Bearer ${studentToken}`)
        .send({
          fileUrl: `https://storage.example.com/ojt/${item.requirementId}.pdf`,
          fileName: `${item.requirementId}.pdf`,
          mimeType: 'application/pdf',
          fileSizeBytes: 102400,
        })
        .expect(201);

      await request(app.getHttpServer())
        .patch(`/api/v1/requirements/submissions/${item.id}/review`)
        .set('Authorization', `Bearer ${coordinatorToken}`)
        .send({ status: 'VERIFIED' })
        .expect(200);
    }

    const eligRes = await request(app.getHttpServer())
      .get('/api/v1/eligibility/me')
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(200);

    const elig = (
      eligRes.body as Envelope<{ status: string; completionPercentage: number }>
    ).data;
    expect(elig.status).toBe('ELIGIBLE');
    expect(elig.completionPercentage).toBe(100);
  });

  it('Completes full application -> decision -> offer acceptance -> deployment -> undeploy cycle', async () => {
    const appRes = await request(app.getHttpServer())
      .post('/api/v1/applications')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        companyId: createdCompanyId,
        resumeStorageKey: 'resumes/e2e-resume.pdf',
        resumeFileName: 'e2e-resume.pdf',
        resumeMimeType: 'application/pdf',
        resumeSizeBytes: 204800,
        coverLetter: 'Excited to contribute to your engineering team.',
      })
      .expect(201);

    createdApplicationId = (appRes.body as Envelope<{ id: string }>).data.id;

    await request(app.getHttpServer())
      .patch(`/api/v1/applications/${createdApplicationId}/decision`)
      .set('Authorization', `Bearer ${supervisorToken}`)
      .send({
        status: 'ACCEPTED',
        supervisorNotes: 'Strong technical profile.',
      })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/applications/${createdApplicationId}/accept-offer`)
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(200);

    const deployRes = await request(app.getHttpServer())
      .post('/api/v1/deployments/confirm')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({
        applicationId: createdApplicationId,
        startDate: '2026-06-01T00:00:00.000Z',
        endDate: '2026-09-15T00:00:00.000Z',
        coordinatorNotes: 'Endorsed and deployed.',
      })
      .expect(201);

    createdDeploymentId = (deployRes.body as Envelope<{ id: string }>).data.id;

    const compAfterDeploy = await prisma.company.findUniqueOrThrow({
      where: { id: createdCompanyId },
    });
    expect(compAfterDeploy.occupiedSlots).toBe(1);

    await request(app.getHttpServer())
      .post(`/api/v1/deployments/${createdDeploymentId}/undeploy`)
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ undeployReason: 'E2E lifecycle test cleanup.' })
      .expect(200);

    const compAfterUndeploy = await prisma.company.findUniqueOrThrow({
      where: { id: createdCompanyId },
    });
    expect(compAfterUndeploy.occupiedSlots).toBe(0);
  });

  it('Retrieves notifications, dashboard analytics, and coordinator audit logs', async () => {
    const notifRes = await request(app.getHttpServer())
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(200);

    const notifBody = notifRes.body as Envelope<unknown[]>;
    expect(Array.isArray(notifBody.data)).toBe(true);
    expect(notifBody.data.length).toBeGreaterThan(0);

    await request(app.getHttpServer())
      .patch('/api/v1/notifications/read-all')
      .set('Authorization', `Bearer ${studentToken}`)
      .expect(200);

    const analyticsRes = await request(app.getHttpServer())
      .get('/api/v1/analytics/overview')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .expect(200);

    expect((analyticsRes.body as Envelope<{ role: string }>).data.role).toBe('COORDINATOR');

    const auditRes = await request(app.getHttpServer())
      .get('/api/v1/audit-logs?limit=10')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .expect(200);

    const auditBody = auditRes.body as Envelope<unknown[]>;
    expect(Array.isArray(auditBody.data)).toBe(true);
    expect(auditBody.data.length).toBeGreaterThan(0);
  });
});