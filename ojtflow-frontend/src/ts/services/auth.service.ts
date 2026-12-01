
// src/ts/services/auth.service.ts

import { ENV } from '../core/env';
import { mockCoordinator } from '../mocks/user.mock';

import type {
  Portal,
  Session,
  User,
} from '../types/user.types';

import {
  getSession,
  setSession,
  clearSession,
} from '../core/session';

// Visiting an authentication/registration page starts a clean account-switch
// flow. This removes only the previous session, never registered accounts.
clearSession();

// =====================================================
// DEFAULT AND ONLY COORDINATOR CREDENTIALS
// =====================================================

const COORDINATOR_EMAIL = 'coordinator@unisphere.edu.ph';
const COORDINATOR_PASSWORD = 'OJTFlow@2026';

// =====================================================
// STUDENT ACCOUNT STORAGE
// =====================================================

const STUDENT_ACCOUNTS_KEY = 'ojtflow_student_accounts';
const SUPERVISOR_ACCOUNTS_KEY = 'ojtflow_supervisor_accounts';

interface StoredStudentAccount { user: User; passwordHash: string; salt: string; }
interface StoredSupervisorAccount { user: User; passwordHash: string; salt: string; }

export interface LoginCredentials {
  email: string;
  password: string;
  portal: Portal;
  rememberMe: boolean;
}

export interface StudentRegistrationInput {
  name: string;
  email: string;
  password: string;
  studentNumber: string;
  program: 'BS Information Technology' | 'BS Computer Science';
}
export interface SupervisorRegistrationInput { name: string; email: string; password: string; }

// =====================================================
// HELPER FUNCTIONS
// =====================================================

const delay = (ms = 250): Promise<void> =>
  new Promise((resolve) => window.setTimeout(resolve, ms));

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function generateSalt(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));

  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

function getStudentAccounts(): StoredStudentAccount[] {
  try {
    const raw = localStorage.getItem(STUDENT_ACCOUNTS_KEY);

    if (!raw) return [];

    const parsed: unknown = JSON.parse(raw);

    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveStudentAccounts(
  accounts: StoredStudentAccount[],
): void {
  localStorage.setItem(
    STUDENT_ACCOUNTS_KEY,
    JSON.stringify(accounts),
  );
}

// =====================================================
// PASSWORD HASHING - PBKDF2 SHA-256
// =====================================================

async function hashPassword(
  password: string,
  salt: string,
): Promise<string> {

  const saltBytes = Uint8Array.from(
    salt.match(/.{2}/g)!.map((byte) => parseInt(byte, 16)),
  );

  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );

  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: 310000,
      hash: 'SHA-256',
    },
    key,
    256,
  );

  return Array.from(new Uint8Array(bits))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

// =====================================================
// REGISTER NEW STUDENT
// =====================================================

export async function registerStudent(
  input: StudentRegistrationInput,
): Promise<User> {

  if (!ENV.useMocks) {
    throw new Error(
      'Student registration API integration is not available yet.',
    );
  }

  const name = input.name.trim();
  const email = normalizeEmail(input.email);
  const password = input.password;
  const studentNumber = input.studentNumber.trim();
  const program = typeof input.program === 'string' ? input.program.trim() : '';
  const allowedPrograms = new Set([
    'BS Information Technology',
    'BS Computer Science',
  ]);

  if (!name || !email || !password || !studentNumber || !program) {
    throw new Error(
      'Please complete all required student information.',
    );
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Please enter a valid email address.');
  }

  if (!allowedPrograms.has(program)) {
    throw new Error(
      'Only BS Information Technology and BS Computer Science are allowed.',
    );
  }

  if (password.length < 8) {
    throw new Error(
      'Password must contain at least 8 characters.',
    );
  }

  await delay();

  const accounts = getStudentAccounts();

  // Check duplicate student email.
  const existingAccount = accounts.find(
    (account) =>
      normalizeEmail(account.user.email) === email,
  );

  if (existingAccount) {
    throw new Error(
      'An account with this email address already exists.',
    );
  }

  // Check duplicate student number.
  const existingStudentNumber = accounts.find(
    (account) =>
      account.user.identifier?.trim().toLowerCase() ===
      studentNumber.toLowerCase(),
  );

  if (existingStudentNumber) {
    throw new Error(
      'This student number is already registered.',
    );
  }

  // Create student account.
  const user: User = {
    id: `STU-${crypto.randomUUID()}`,
    name,
    email,
    portal: 'student',
    roleLabel: 'Student',
    identifier: studentNumber,
    program,
  };

  // Generate unique salt and password hash.
  const salt = generateSalt();

  const passwordHash = await hashPassword(
    password,
    salt,
  );

  // Save student account.
  accounts.push({
    user,
    passwordHash,
    salt,
  });

  saveStudentAccounts(accounts);

  return user;
}


function getSupervisorAccounts(): StoredSupervisorAccount[] {
  try { const raw = localStorage.getItem(SUPERVISOR_ACCOUNTS_KEY); const parsed: unknown = raw ? JSON.parse(raw) : []; return Array.isArray(parsed) ? parsed : []; }
  catch { return []; }
}
function saveSupervisorAccounts(accounts: StoredSupervisorAccount[]): void {
  localStorage.setItem(SUPERVISOR_ACCOUNTS_KEY, JSON.stringify(accounts));
}

export async function registerSupervisor(input: SupervisorRegistrationInput): Promise<User> {
  if (!ENV.useMocks) throw new Error('Supervisor registration API integration is not available yet.');
  const name = input.name.trim(); const email = normalizeEmail(input.email); const password = input.password;
  if (!name || !email || !password) throw new Error('Full name, email, and password are required.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Please enter a valid email address.');
  if (password.length < 8) throw new Error('Password must contain at least 8 characters.');
  await delay();
  const accounts = getSupervisorAccounts();
  if (accounts.some(a => normalizeEmail(a.user.email) === email)) throw new Error('A Supervisor account with this email already exists.');
  const user: User = { id: `SUP-${crypto.randomUUID()}`, name, email, portal: 'supervisor', roleLabel: 'Company Supervisor' };
  const salt = generateSalt(); const passwordHash = await hashPassword(password, salt);
  accounts.push({ user, passwordHash, salt }); saveSupervisorAccounts(accounts);
  return user;
}

const MOCK_STUDENTS = [
  [
    "Alden Marquez",
    "alden.marquez",
    "24-01001",
    "BS Information Technology"
  ],
  [
    "Bea Villanueva",
    "bea.villanueva",
    "24-01002",
    "BS Information Technology"
  ],
  [
    "Calix Mendoza",
    "calix.mendoza",
    "24-01003",
    "BS Computer Science"
  ],
  [
    "Daria Salonga",
    "daria.salonga",
    "24-01004",
    "BS Information Technology"
  ],
  [
    "Eli Navarro",
    "eli.navarro",
    "24-01005",
    "BS Computer Science"
  ],
  [
    "Faye Manalo",
    "faye.manalo",
    "24-01006",
    "BS Information Technology"
  ],
  [
    "Gavin Rosales",
    "gavin.rosales",
    "24-01007",
    "BS Information Technology"
  ],
  [
    "Hana Castillo",
    "hana.castillo",
    "24-01008",
    "BS Computer Science"
  ],
  [
    "Ivo Mercado",
    "ivo.mercado",
    "24-01009",
    "BS Information Technology"
  ],
  [
    "Jessa Alvarado",
    "jessa.alvarado",
    "24-01010",
    "BS Information Technology"
  ],
  [
    "Kian Bautista",
    "kian.bautista",
    "24-01011",
    "BS Computer Science"
  ],
  [
    "Lara Dizon",
    "lara.dizon",
    "24-01012",
    "BS Information Technology"
  ],
  [
    "Miko Panganiban",
    "miko.panganiban",
    "24-01013",
    "BS Information Technology"
  ],
  [
    "Nina de Vera",
    "nina.devera",
    "24-01014",
    "BS Computer Science"
  ],
  [
    "Owen Macalino",
    "owen.macalino",
    "24-01015",
    "BS Information Technology"
  ],
  [
    "Pia Lacsamana",
    "pia.lacsamana",
    "24-01016",
    "BS Information Technology"
  ],
  [
    "Quinn Abad",
    "quinn.abad",
    "24-01017",
    "BS Computer Science"
  ],
  [
    "Rafi Soriano",
    "rafi.soriano",
    "24-01018",
    "BS Information Technology"
  ],
  [
    "Sela Domingo",
    "sela.domingo",
    "24-01019",
    "BS Information Technology"
  ],
  [
    "Tomas Evangelista",
    "tomas.evangelista",
    "24-01020",
    "BS Computer Science"
  ],
  [
    "Uma Ferrer",
    "uma.ferrer",
    "24-01021",
    "BS Information Technology"
  ],
  [
    "Vince Galang",
    "vince.galang",
    "24-01022",
    "BS Information Technology"
  ],
  [
    "Wina Herrera",
    "wina.herrera",
    "24-01023",
    "BS Computer Science"
  ],
  [
    "Xander Ignacio",
    "xander.ignacio",
    "24-01024",
    "BS Information Technology"
  ],
  [
    "Yana Jimenez",
    "yana.jimenez",
    "24-01025",
    "BS Information Technology"
  ],
  [
    "Zeke Katigbak",
    "zeke.katigbak",
    "24-01026",
    "BS Computer Science"
  ],
  [
    "Aira Lim",
    "aira.lim",
    "24-01027",
    "BS Information Technology"
  ],
  [
    "Brennan Maliksi",
    "brennan.maliksi",
    "24-01028",
    "BS Information Technology"
  ],
  [
    "Celine Natividad",
    "celine.natividad",
    "24-01029",
    "BS Computer Science"
  ],
  [
    "Dante Ocampo",
    "dante.ocampo",
    "24-01030",
    "BS Information Technology"
  ],
  [
    "Elise Pascual",
    "elise.pascual",
    "24-01031",
    "BS Information Technology"
  ],
  [
    "Franco Quiambao",
    "franco.quiambao",
    "24-01032",
    "BS Computer Science"
  ],
  [
    "Gia Ramos",
    "gia.ramos",
    "24-01033",
    "BS Information Technology"
  ],
  [
    "Hugo Samonte",
    "hugo.samonte",
    "24-01034",
    "BS Information Technology"
  ],
  [
    "Isla Tolentino",
    "isla.tolentino",
    "24-01035",
    "BS Computer Science"
  ],
  [
    "Jiro Umali",
    "jiro.umali",
    "24-01036",
    "BS Information Technology"
  ],
  [
    "Kara Valdez",
    "kara.valdez",
    "24-01037",
    "BS Information Technology"
  ],
  [
    "Lio Yambao",
    "lio.yambao",
    "24-01038",
    "BS Computer Science"
  ],
  [
    "Mara Zulueta",
    "mara.zulueta",
    "24-01039",
    "BS Information Technology"
  ],
  [
    "Noel Agustin",
    "noel.agustin",
    "24-01040",
    "BS Information Technology"
  ],
  [
    "Orla Beltran",
    "orla.beltran",
    "24-01041",
    "BS Computer Science"
  ],
  [
    "Paolo Castañeda",
    "paolo.castaneda",
    "24-01042",
    "BS Information Technology"
  ],
  [
    "Rina Dela Cruz",
    "rina.delacruz",
    "24-01043",
    "BS Information Technology"
  ],
  [
    "Santino Estrella",
    "santino.estrella",
    "24-01044",
    "BS Computer Science"
  ],
  [
    "Talia Francisco",
    "talia.francisco",
    "24-01045",
    "BS Information Technology"
  ],
  [
    "Uri Gonzales",
    "uri.gonzales",
    "24-01046",
    "BS Information Technology"
  ],
  [
    "Vera Hilario",
    "vera.hilario",
    "24-01047",
    "BS Computer Science"
  ],
  [
    "Wesley Isidro",
    "wesley.isidro",
    "24-01048",
    "BS Information Technology"
  ],
  [
    "Yuri Javier",
    "yuri.javier",
    "24-01049",
    "BS Information Technology"
  ],
  [
    "Zia Kasilag",
    "zia.kasilag",
    "24-01050",
    "BS Computer Science"
  ]
] as const;
const MOCK_SUPERVISORS = [
  [
    "Maraine Alonzo",
    "maraine.alonzo",
    "SUP-MOCK-001"
  ],
  [
    "Dario Benitez",
    "dario.benitez",
    "SUP-MOCK-002"
  ],
  [
    "Celestine Cabrera",
    "celestine.cabrera",
    "SUP-MOCK-003"
  ],
  [
    "Renzo Dela Peña",
    "renzo.delapena",
    "SUP-MOCK-004"
  ],
  [
    "Teresita Esguerra",
    "teresita.esguerra",
    "SUP-MOCK-005"
  ]
] as const;

const MOCK_STUDENT_SALT = '6f6a74666c6f772d6d6f636b2d73747564656e742d32303236';
const MOCK_STUDENT_HASH = '7bdad216a4457b2c36d237743a3d1c9458b9d7c3e6677da1bf1867b074ee3c8a';
const MOCK_SUPERVISOR_SALT = '6f6a74666c6f772d6d6f636b2d73757065727669736f722d32303236';
const MOCK_SUPERVISOR_HASH = 'e104f682db274464d3a6744268ad078ae8c5b5bc70888c7dc51d4ba7863ea219';

let mockAccountsInitialization: Promise<void> | null = null;

/**
 * Creates or repairs the built-in demonstration accounts in persistent
 * localStorage. Existing user-created accounts are preserved.
 */
export function initializeMockAccounts(): Promise<void> {
  if (!ENV.useMocks) return Promise.resolve();
  if (mockAccountsInitialization) return mockAccountsInitialization;

  mockAccountsInitialization = (async () => {
    const studentAccounts = getStudentAccounts();
    const canonicalStudents: StoredStudentAccount[] = MOCK_STUDENTS.map(
      ([name, username, studentNumber, program], index) => ({
        user: {
          id: `STU-MOCK-${String(index + 1).padStart(3, '0')}`,
          name,
          email: `${username}@students.ojtflow.test`,
          portal: 'student',
          roleLabel: 'Student',
          identifier: studentNumber,
          program,
        },
        salt: MOCK_STUDENT_SALT,
        passwordHash: MOCK_STUDENT_HASH,
      }),
    );
    const canonicalStudentEmails = new Set(canonicalStudents.map(a => normalizeEmail(a.user.email)));
    const canonicalStudentIds = new Set(canonicalStudents.map(a => a.user.identifier));
    const preservedStudents = studentAccounts.filter(a =>
      !canonicalStudentEmails.has(normalizeEmail(a.user.email)) &&
      !canonicalStudentIds.has(a.user.identifier ?? '')
    );
    saveStudentAccounts([...preservedStudents, ...canonicalStudents]);

    const supervisorAccounts = getSupervisorAccounts();
    const canonicalSupervisors: StoredSupervisorAccount[] = MOCK_SUPERVISORS.map(
      ([name, username, id]) => ({
        user: {
          id,
          name,
          email: `${username}@partners.ojtflow.test`,
          portal: 'supervisor',
          roleLabel: 'Company Supervisor',
        },
        salt: MOCK_SUPERVISOR_SALT,
        passwordHash: MOCK_SUPERVISOR_HASH,
      }),
    );
    const canonicalSupervisorEmails = new Set(canonicalSupervisors.map(a => normalizeEmail(a.user.email)));
    const canonicalSupervisorIds = new Set(canonicalSupervisors.map(a => a.user.id));
    const preservedSupervisors = supervisorAccounts.filter(a =>
      !canonicalSupervisorEmails.has(normalizeEmail(a.user.email)) &&
      !canonicalSupervisorIds.has(a.user.id)
    );
    saveSupervisorAccounts([...preservedSupervisors, ...canonicalSupervisors]);
  })().catch(error => {
    mockAccountsInitialization = null;
    throw error;
  });

  return mockAccountsInitialization;
}

// Backward-compatible internal name used by the login service.
const ensureMockAccountsSeeded = initializeMockAccounts;

// =====================================================
// LOGIN
// =====================================================

export async function login(
  credentials: LoginCredentials,
): Promise<Session> {

  if (!ENV.useMocks) {
    throw new Error(
      'Authentication API integration is not available yet. Configure the backend or enable mock mode.',
    );
  }

  const email = normalizeEmail(credentials.email);
  const password = credentials.password;

  if (!email || !password) {
    throw new Error(
      'Email and password are required.',
    );
  }

  await delay();
  await ensureMockAccountsSeeded();

  let user: User;

  // ===================================================
  // STUDENT AUTHENTICATION
  // ===================================================

  if (credentials.portal === 'student') {

    const accounts = getStudentAccounts();

    // Find student using email.
    const account = accounts.find(
      (item) =>
        normalizeEmail(item.user.email) === email,
    );

    if (!account) {
      throw new Error(
        'Incorrect email or password. Please check your credentials or register first.',
      );
    }

    // Verify student password.
    const enteredPasswordHash = await hashPassword(
      password,
      account.salt,
    );

    if (enteredPasswordHash !== account.passwordHash) {
      throw new Error(
        'Incorrect email or password.',
      );
    }

    user = { ...account.user };

  }

  // ===================================================
  // SUPERVISOR AUTHENTICATION
  // ===================================================
  else if (credentials.portal === 'supervisor') {
    const account = getSupervisorAccounts().find(item => normalizeEmail(item.user.email) === email);
    if (!account) throw new Error('Incorrect email or password. Please check your credentials or register first.');
    const enteredPasswordHash = await hashPassword(password, account.salt);
    if (enteredPasswordHash !== account.passwordHash) throw new Error('Incorrect email or password.');
    user = { ...account.user };
  }

  // ===================================================
  // COORDINATOR AUTHENTICATION
  // ONLY ONE FIXED COORDINATOR ACCOUNT IS ALLOWED
  // ===================================================

  else if (credentials.portal === 'coordinator') {

    const isValidEmail =
      email === normalizeEmail(COORDINATOR_EMAIL);

    const isValidPassword =
      password === COORDINATOR_PASSWORD;

    if (!isValidEmail || !isValidPassword) {
      throw new Error(
        'Invalid coordinator email or password.',
      );
    }

    // Use the official coordinator account.
    user = {
      ...mockCoordinator,
      email: COORDINATOR_EMAIL,
      portal: 'coordinator',
      roleLabel: 'OJT Coordinator',
    };

  }

  else {
    throw new Error('Invalid portal selected.');
  }

  // ===================================================
  // CREATE AUTHENTICATED SESSION
  // ===================================================

  const session: Session = {
    user,
    rememberMe: credentials.rememberMe,
  };

  setSession(session);

  return session;
}

// =====================================================
// SESSION MANAGEMENT
// =====================================================

export function getCurrentSession(): Session | null {
  return getSession();
}

export function logout(): void {
  clearSession();
}

export function getAuthenticatedUser(): User | null {
  return getSession()?.user ?? null;
}
