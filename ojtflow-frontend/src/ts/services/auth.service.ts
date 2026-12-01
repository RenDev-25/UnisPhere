// src/ts/services/auth.service.ts

import { ENV } from '../core/env';
import { api } from '../core/api-client';
import { mockCoordinator } from '../mocks/user.mock';
import type { Portal, Session, User } from '../types/user.types';
import { getSession, setSession, clearSession } from '../core/session';

const COORDINATOR_EMAIL = 'coordinator@unisphere.edu.ph';
const COORDINATOR_PASSWORD = 'OJTFlow@2026';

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
  program: string;
}

export interface SupervisorRegistrationInput {
  name: string;
  email: string;
  password: string;
}

interface BackendAuthUser {
  id: string;
  email: string;
  role: 'STUDENT' | 'COORDINATOR' | 'SUPERVISOR';
  firstName: string;
  lastName: string;
  middleName?: string | null;
  studentProfile?: {
    studentNumber?: string;
    program?: { code?: string; name?: string };
  } | null;
  coordinatorProfile?: {
    employeeCode?: string | null;
  } | null;
}

interface BackendAuthResponse {
  accessToken: string;
  user: BackendAuthUser;
}

function mapBackendUser(raw: BackendAuthUser): User {
  const portalMap: Record<BackendAuthUser['role'], Portal> = {
    STUDENT: 'student',
    COORDINATOR: 'coordinator',
    SUPERVISOR: 'supervisor',
  };
  const roleLabelMap: Record<BackendAuthUser['role'], string> = {
    STUDENT: 'Student',
    COORDINATOR: 'OJT Coordinator',
    SUPERVISOR: 'Company Supervisor',
  };

  const fullName = [raw.firstName, raw.middleName, raw.lastName]
    .filter(Boolean)
    .join(' ')
    .trim();

  return {
    id: raw.id,
    name: fullName || raw.email,
    email: raw.email,
    portal: portalMap[raw.role],
    roleLabel: roleLabelMap[raw.role],
    identifier:
      raw.studentProfile?.studentNumber ??
      raw.coordinatorProfile?.employeeCode ??
      undefined,
    program:
      raw.studentProfile?.program?.name ??
      raw.studentProfile?.program?.code ??
      undefined,
  };
}

function mapProgramToCode(program: string): string {
  const normalized = program.trim().toLowerCase();
  if (normalized === 'bsit' || normalized.includes('information technology')) return 'BSIT';
  if (normalized === 'bscs' || normalized.includes('computer science')) return 'BSCS';
  if (normalized === 'bsis' || normalized.includes('information systems')) return 'BSIS';
  return program.trim().toUpperCase();
}

function splitFullName(fullName: string): { firstName: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: 'Student', lastName: 'User' };
  if (parts.length === 1) return { firstName: parts[0], lastName: 'Student' };
  const lastName = parts.pop()!;
  return { firstName: parts.join(' '), lastName };
}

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

function saveStudentAccounts(accounts: StoredStudentAccount[]): void {
  localStorage.setItem(STUDENT_ACCOUNTS_KEY, JSON.stringify(accounts));
}

async function hashPassword(password: string, salt: string): Promise<string> {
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
    { name: 'PBKDF2', salt: saltBytes, iterations: 310000, hash: 'SHA-256' },
    key,
    256,
  );
  return Array.from(new Uint8Array(bits))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

export async function registerStudent(
  input: StudentRegistrationInput,
): Promise<User> {
  const name = input.name.trim();
  const email = normalizeEmail(input.email);
  const password = input.password;
  const studentNumber = input.studentNumber.trim();
  const program = typeof input.program === 'string' ? input.program.trim() : '';

  if (!name || !email || !password || !studentNumber || !program) {
    throw new Error('Please complete all required student information.');
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Please enter a valid email address.');
  }

  if (password.length < 8) {
    throw new Error('Password must contain at least 8 characters.');
  }

  if (!ENV.useMocks) {
    const { firstName, lastName } = splitFullName(name);
    const programCode = mapProgramToCode(program);
    const response = await api.post<BackendAuthResponse>('auth/register-student', {
      email,
      password,
      studentNumber,
      programCode,
      firstName,
      lastName,
    });
    return mapBackendUser(response.user);
  }

  const allowedPrograms = new Set([
    'BS Information Technology',
    'BS Computer Science',
  ]);
  if (!allowedPrograms.has(program)) {
    throw new Error('Only BS Information Technology and BS Computer Science are allowed.');
  }

  await delay();
  const accounts = getStudentAccounts();
  if (accounts.some((account) => normalizeEmail(account.user.email) === email)) {
    throw new Error('An account with this email address already exists.');
  }
  if (
    accounts.some(
      (account) =>
        account.user.identifier?.trim().toLowerCase() === studentNumber.toLowerCase(),
    )
  ) {
    throw new Error('This student number is already registered.');
  }

  const user: User = {
    id: `STU-${crypto.randomUUID()}`,
    name,
    email,
    portal: 'student',
    roleLabel: 'Student',
    identifier: studentNumber,
    program,
  };

  const salt = generateSalt();
  const passwordHash = await hashPassword(password, salt);
  accounts.push({ user, passwordHash, salt });
  saveStudentAccounts(accounts);
  return user;
}

function getSupervisorAccounts(): StoredSupervisorAccount[] {
  try {
    const raw = localStorage.getItem(SUPERVISOR_ACCOUNTS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveSupervisorAccounts(accounts: StoredSupervisorAccount[]): void {
  localStorage.setItem(SUPERVISOR_ACCOUNTS_KEY, JSON.stringify(accounts));
}

export async function registerSupervisor(input: SupervisorRegistrationInput): Promise<User> {
  if (!ENV.useMocks) {
    throw new Error(
      'Supervisor accounts are provisioned by the OJT Coordinator. Use supervisor@ojtflow.local to sign in.',
    );
  }
  const name = input.name.trim();
  const email = normalizeEmail(input.email);
  const password = input.password;
  if (!name || !email || !password) throw new Error('Full name, email, and password are required.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Please enter a valid email address.');
  if (password.length < 8) throw new Error('Password must contain at least 8 characters.');
  await delay();
  const accounts = getSupervisorAccounts();
  if (accounts.some((a) => normalizeEmail(a.user.email) === email)) {
    throw new Error('A Supervisor account with this email already exists.');
  }
  const user: User = {
    id: `SUP-${crypto.randomUUID()}`,
    name,
    email,
    portal: 'supervisor',
    roleLabel: 'Company Supervisor',
  };
  const salt = generateSalt();
  const passwordHash = await hashPassword(password, salt);
  accounts.push({ user, passwordHash, salt });
  saveSupervisorAccounts(accounts);
  return user;
}

export function initializeMockAccounts(): Promise<void> {
  return Promise.resolve();
}

export async function login(credentials: LoginCredentials): Promise<Session> {
  const email = normalizeEmail(credentials.email);
  const password = credentials.password;

  if (!email || !password) {
    throw new Error('Email and password are required.');
  }

  if (!ENV.useMocks) {
    const response = await api.post<BackendAuthResponse>('auth/login', {
      email,
      password,
    });

    const mappedUser = mapBackendUser(response.user);
    if (mappedUser.portal !== credentials.portal) {
      throw new Error(
        `This account belongs to the ${mappedUser.roleLabel} portal, not the ${credentials.portal} portal.`,
      );
    }

    const session: Session = {
      user: mappedUser,
      rememberMe: credentials.rememberMe,
      accessToken: response.accessToken,
    };

    setSession(session);
    return session;
  }

  await delay();
  let user: User;

  if (credentials.portal === 'student') {
    const account = getStudentAccounts().find(
      (item) => normalizeEmail(item.user.email) === email,
    );
    if (!account) {
      throw new Error('Incorrect email or password. Please check your credentials or register first.');
    }
    const enteredPasswordHash = await hashPassword(password, account.salt);
    if (enteredPasswordHash !== account.passwordHash) {
      throw new Error('Incorrect email or password.');
    }
    user = { ...account.user };
  } else if (credentials.portal === 'supervisor') {
    const account = getSupervisorAccounts().find(
      (item) => normalizeEmail(item.user.email) === email,
    );
    if (!account) {
      throw new Error('Incorrect email or password. Please check your credentials or register first.');
    }
    const enteredPasswordHash = await hashPassword(password, account.salt);
    if (enteredPasswordHash !== account.passwordHash) {
      throw new Error('Incorrect email or password.');
    }
    user = { ...account.user };
  } else if (credentials.portal === 'coordinator') {
    if (email !== normalizeEmail(COORDINATOR_EMAIL) || password !== COORDINATOR_PASSWORD) {
      throw new Error('Invalid coordinator email or password.');
    }
    user = {
      ...mockCoordinator,
      email: COORDINATOR_EMAIL,
      portal: 'coordinator',
      roleLabel: 'OJT Coordinator',
    };
  } else {
    throw new Error('Invalid portal selected.');
  }

  const session: Session = {
    user,
    rememberMe: credentials.rememberMe,
  };
  setSession(session);
  return session;
}

export function getCurrentSession(): Session | null {
  return getSession();
}

export function logout(): void {
  const current = getSession();
  if (!ENV.useMocks && current?.accessToken) {
    void api.post('auth/logout', undefined, { accessToken: current.accessToken }).catch(() => {});
  }
  clearSession();
}

export function getAuthenticatedUser(): User | null {
  return getSession()?.user ?? null;
}
