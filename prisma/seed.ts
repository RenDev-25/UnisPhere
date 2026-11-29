import { PrismaClient, UserRole } from '@prisma/client';
import * as argon2 from 'argon2';

const prisma = new PrismaClient();

async function main(): Promise<void> {
  // 1. Seed BatStateU CICS Academic Programs
  const programs = [
    {
      code: 'BSIT',
      name: 'Bachelor of Science in Information Technology',
      college: 'College of Informatics and Computing Sciences',
      requiredOjtHours: 486,
    },
    {
      code: 'BSCS',
      name: 'Bachelor of Science in Computer Science',
      college: 'College of Informatics and Computing Sciences',
      requiredOjtHours: 486,
    },
    {
      code: 'BSIS',
      name: 'Bachelor of Science in Information Systems',
      college: 'College of Informatics and Computing Sciences',
      requiredOjtHours: 486,
    },
  ];

  for (const program of programs) {
    await prisma.program.upsert({
      where: { code: program.code },
      update: {
        name: program.name,
        college: program.college,
        requiredOjtHours: program.requiredOjtHours,
      },
      create: program,
    });
  }

  // 2. Seed Active Academic Term
  await prisma.academicTerm.upsert({
    where: { code: 'AY2026-2027-2S' },
    update: { isActive: true },
    create: {
      code: 'AY2026-2027-2S',
      name: '2nd Semester, AY 2026-2027',
      isActive: true,
    },
  });

  // 3. Seed 8 OJT Requirement Definitions (REQ-001 to REQ-008)
  const requirements = [
    {
      code: 'REQ-001',
      title: 'Endorsement Letter',
      description: 'Official OJT endorsement letter signed by the OJT Coordinator and Dean.',
      sortOrder: 1,
      isRequired: true,
    },
    {
      code: 'REQ-002',
      title: 'Parent/Guardian Waiver',
      description: 'Notarized consent and waiver signed by parent or legal guardian.',
      sortOrder: 2,
      isRequired: true,
    },
    {
      code: 'REQ-003',
      title: 'Medical Certificate',
      description: 'Valid medical clearance issued by the university clinic or accredited physician.',
      sortOrder: 3,
      isRequired: true,
    },
    {
      code: 'REQ-004',
      title: 'Curriculum Vitae / Resume',
      description: 'Updated student curriculum vitae approved by the OJT office.',
      sortOrder: 4,
      isRequired: true,
    },
    {
      code: 'REQ-005',
      title: 'Certificate of Registration (COR)',
      description: 'Current semester Certificate of Registration showing OJT enrollment.',
      sortOrder: 5,
      isRequired: true,
    },
    {
      code: 'REQ-006',
      title: 'Good Moral Certificate',
      description: 'Certificate of Good Moral Character from the Office of Student Affairs.',
      sortOrder: 6,
      isRequired: true,
    },
    {
      code: 'REQ-007',
      title: 'Student Insurance Policy',
      description: 'Proof of active student accident insurance coverage for the internship term.',
      sortOrder: 7,
      isRequired: true,
    },
    {
      code: 'REQ-008',
      title: 'Memorandum of Agreement (MOA)',
      description: 'Signed Memorandum of Agreement between the university and host training establishment.',
      sortOrder: 8,
      isRequired: true,
    },
  ];

  for (const req of requirements) {
    await prisma.requirementDefinition.upsert({
      where: { code: req.code },
      update: {
        title: req.title,
        description: req.description,
        sortOrder: req.sortOrder,
        isRequired: req.isRequired,
      },
      create: req,
    });
  }

  // 4. Seed Initial OJT Coordinator Account
  const coordinatorEmail = 'coordinator@ojtflow.local';
  const rawPassword = process.env.SEED_COORDINATOR_PASSWORD || 'Coordinator123!';
  const passwordHash = await argon2.hash(rawPassword, { type: argon2.argon2id });

  const coordinatorUser = await prisma.user.upsert({
    where: { email: coordinatorEmail },
    update: {},
    create: {
      email: coordinatorEmail,
      passwordHash,
      role: UserRole.COORDINATOR,
      firstName: 'OJT',
      lastName: 'Coordinator',
      isActive: true,
      mustChangePassword: false,
    },
  });

  await prisma.coordinator.upsert({
    where: { userId: coordinatorUser.id },
    update: {},
    create: {
      userId: coordinatorUser.id,
      employeeCode: 'COORD-001',
      department: 'College of Informatics and Computing Sciences',
    },
  });

  console.log('Seed completed successfully: Programs, Academic Term, REQ-001..REQ-008, and Coordinator.');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
