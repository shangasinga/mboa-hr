import type { Employee } from "../data/types";
import type { AccountStatus, InvitationChannel, Role, User } from "./permissions";

export const FAKE_INVITATION_SENT_AT = "2026-12-30T09:00:00.000Z";
export const FAKE_ACTIVATED_AT = "2026-12-30T10:00:00.000Z";
export const FAKE_CONTACT_VERIFIED_AT = "2026-12-30T11:00:00.000Z";
export const INVITATION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

export type AccountContactKind = "personalEmail" | "phone" | "workEmail";
export type PersonalContactKind = Exclude<AccountContactKind, "workEmail">;

export interface EmployeeAccountContacts {
  personalEmail: string;
  phone: string;
  workEmail: string;
}

export interface AccountInvitation {
  status: Extract<AccountStatus, "Invited" | "Pending contact details">;
  invitationChannel?: InvitationChannel;
  destination?: string;
}

export interface AccountDuplicate {
  kind: "employeeId" | "email" | "phone";
  value: string;
  employeeId: string;
  userId?: string;
}

export interface AccountContactUpdate {
  user: User;
  employee: Employee;
}

export const accountUserId = (employeeId: string) => `user-${employeeId}`;
export const normaliseEmail = (value?: string) => (value ?? "").trim().toLowerCase();
export const isValidEmail = (value?: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normaliseEmail(value));

export function normalisePhone(value?: string): string {
  const digits = (value ?? "").replace(/\D/g, "");
  if (digits.startsWith("00234")) return `0${digits.slice(5)}`;
  if (digits.startsWith("234") && digits.length === 13) return `0${digits.slice(3)}`;
  return digits;
}

export function isValidPhone(value?: string): boolean {
  const raw = (value ?? "").trim();
  return !!raw && !/[a-z]/i.test(raw) && /^[+()\d\s.-]+$/.test(raw) && /^\d{7,15}$/.test(normalisePhone(raw));
}

export function employeeAccountContacts(employee: Employee): EmployeeAccountContacts {
  const personal = employee.profile?.contacts?.personal;
  const phoneCandidates = [personal?.mobile, employee.phone, personal?.phone];
  const phone = phoneCandidates.map(normalisePhone).find((candidate) => isValidPhone(candidate))
    ?? normalisePhone(phoneCandidates.find((candidate) => candidate?.trim()));
  return {
    personalEmail: normaliseEmail(personal?.email),
    phone,
    workEmail: normaliseEmail(employee.profile?.contacts?.work?.email),
  };
}

export function accountInvitation(employee: Employee): AccountInvitation {
  const contacts = employeeAccountContacts(employee);
  if (isValidEmail(contacts.personalEmail)) return { status: "Invited", invitationChannel: "Email", destination: contacts.personalEmail };
  if (isValidPhone(contacts.phone)) return { status: "Invited", invitationChannel: "SMS", destination: contacts.phone };
  return { status: "Pending contact details" };
}

export function invitationExpiry(sentAt: string): string {
  const time = Date.parse(sentAt);
  if (!Number.isFinite(time)) throw new Error("Invitation timestamp is invalid");
  return new Date(time + INVITATION_LIFETIME_MS).toISOString();
}

export function createDefaultEmployeeUser(employee: Employee, role: Role = "Employee"): User {
  const contacts = employeeAccountContacts(employee);
  const invitation = accountInvitation(employee);
  return {
    userId: accountUserId(employee.id),
    name: employee.name,
    role,
    employeeId: employee.id,
    label: role,
    email: invitation.invitationChannel === "Email" ? contacts.personalEmail : contacts.workEmail,
    status: invitation.status,
    invitationChannel: invitation.invitationChannel,
    invitationSentAt: invitation.invitationChannel ? FAKE_INVITATION_SENT_AT : undefined,
    invitationExpiresAt: invitation.invitationChannel ? invitationExpiry(FAKE_INVITATION_SENT_AT) : undefined,
  };
}

export function resendInvitation(user: User, sentAt = FAKE_INVITATION_SENT_AT): User {
  return { ...user, status: "Invited", invitationSentAt: sentAt, invitationExpiresAt: invitationExpiry(sentAt) };
}

export function isInvitationExpired(user: User, at = FAKE_ACTIVATED_AT): boolean {
  if (!user.invitationExpiresAt) return true;
  const expires = Date.parse(user.invitationExpiresAt);
  const now = Date.parse(at);
  return !Number.isFinite(expires) || !Number.isFinite(now) || now >= expires;
}

export function activateInvitation(user: User, activatedAt = FAKE_ACTIVATED_AT): User {
  return { ...user, status: "Active", activatedAt };
}

function emailsOf(employee: Employee): Set<string> {
  const contacts = employee.profile?.contacts;
  return new Set([contacts?.personal?.email, contacts?.work?.email].map(normaliseEmail).filter(Boolean));
}

function phonesOf(employee: Employee): Set<string> {
  const contacts = employee.profile?.contacts;
  return new Set([
    employee.phone,
    contacts?.personal?.mobile,
    contacts?.personal?.phone,
    contacts?.work?.mobile,
    contacts?.work?.phone,
  ].map(normalisePhone).filter(Boolean));
}

export function findContactDuplicate(candidate: Employee, employees: Employee[], users: User[] = []): AccountDuplicate | null {
  const emails = emailsOf(candidate);
  const phones = phonesOf(candidate);
  for (const employee of employees) {
    if (employee.id === candidate.id) continue;
    const email = [...emails].find((value) => emailsOf(employee).has(value));
    if (email) return { kind: "email", value: email, employeeId: employee.id };
    const phone = [...phones].find((value) => phonesOf(employee).has(value));
    if (phone) return { kind: "phone", value: phone, employeeId: employee.id };
  }
  for (const user of users) {
    if (user.employeeId === candidate.id) continue;
    const email = [...emails].find((value) => normaliseEmail(user.email) === value);
    if (email) return { kind: "email", value: email, employeeId: user.employeeId, userId: user.userId };
  }
  return null;
}

export function findAccountDuplicate(candidate: Employee, employees: Employee[], users: User[] = []): AccountDuplicate | null {
  const employee = employees.find((item) => item.id === candidate.id);
  if (employee) return { kind: "employeeId", value: candidate.id, employeeId: employee.id };
  const user = users.find((item) => item.employeeId === candidate.id);
  if (user) return { kind: "employeeId", value: candidate.id, employeeId: user.employeeId, userId: user.userId };
  return findContactDuplicate(candidate, employees, users);
}

function withContacts(employee: Employee, contacts: NonNullable<NonNullable<Employee["profile"]>["contacts"]>): Employee {
  return { ...employee, profile: { ...employee.profile, contacts } };
}

export function assignWorkEmail(user: User, employee: Employee, value: string): AccountContactUpdate {
  const email = normaliseEmail(value);
  if (!isValidEmail(email)) throw new Error("Enter a valid work email");
  const contacts = employee.profile?.contacts;
  const nextEmployee = withContacts(employee, { ...contacts, work: { ...contacts?.work, email } });
  return { user: { ...user, email, workEmailVerifiedAt: undefined }, employee: nextEmployee };
}

export function updatePersonalContact(user: User, employee: Employee, kind: PersonalContactKind, value: string, sentAt = FAKE_INVITATION_SENT_AT): AccountContactUpdate {
  const contacts = employee.profile?.contacts;
  const personal = { ...contacts?.personal };
  let nextUser: User;
  let nextEmployee: Employee;
  if (kind === "personalEmail") {
    const email = normaliseEmail(value);
    if (!isValidEmail(email)) throw new Error("Enter a valid personal email");
    personal.email = email;
    nextEmployee = withContacts(employee, { ...contacts, personal });
    nextUser = { ...user, email, personalEmailVerifiedAt: undefined, invitationChannel: "Email" };
  } else {
    const phone = normalisePhone(value);
    if (!isValidPhone(phone)) throw new Error("Enter a valid phone number");
    personal.mobile = phone;
    nextEmployee = { ...withContacts(employee, { ...contacts, personal }), phone };
    nextUser = { ...user, phoneVerifiedAt: undefined, invitationChannel: "SMS" };
  }
  const inviting = ["Pending contact details", "Provisioning", "Invited"].includes(nextUser.status);
  if (inviting) nextUser = resendInvitation(nextUser, sentAt);
  return { user: nextUser, employee: nextEmployee };
}

export function verifyAccountContact(user: User, employee: Employee, kind: AccountContactKind, verifiedAt = FAKE_CONTACT_VERIFIED_AT): AccountContactUpdate {
  const values = employeeAccountContacts(employee);
  const contacts = employee.profile?.contacts;
  if (kind === "personalEmail") {
    if (!isValidEmail(values.personalEmail)) throw new Error("Add a valid personal email before verification");
    const nextEmployee = withContacts(employee, { ...contacts, personal: { ...contacts?.personal, email: values.personalEmail } });
    return {
      user: { ...user, personalEmailVerifiedAt: verifiedAt, email: user.workEmailVerifiedAt ? user.email : values.personalEmail },
      employee: nextEmployee,
    };
  }
  if (kind === "phone") {
    if (!isValidPhone(values.phone)) throw new Error("Add a valid phone before verification");
    const nextEmployee = { ...withContacts(employee, { ...contacts, personal: { ...contacts?.personal, mobile: values.phone } }), phone: values.phone };
    return { user: { ...user, phoneVerifiedAt: verifiedAt }, employee: nextEmployee };
  }
  if (!isValidEmail(values.workEmail)) throw new Error("Assign a valid work email before verification");
  const nextEmployee = withContacts(employee, { ...contacts, work: { ...contacts?.work, email: values.workEmail } });
  return { user: { ...user, workEmailVerifiedAt: verifiedAt, email: values.workEmail }, employee: nextEmployee };
}
