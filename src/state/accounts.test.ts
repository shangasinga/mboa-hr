import { describe, expect, it } from "vitest";
import { makeEmployees } from "../data/seed";
import type { Employee } from "../data/types";
import {
  FAKE_INVITATION_SENT_AT,
  accountInvitation,
  accountUserId,
  activateInvitation,
  assignWorkEmail,
  createDefaultEmployeeUser,
  findAccountDuplicate,
  findContactDuplicate,
  invitationExpiry,
  isInvitationExpired,
  isValidEmail,
  isValidPhone,
  normaliseEmail,
  normalisePhone,
  resendInvitation,
  updatePersonalContact,
  verifyAccountContact,
} from "./accounts";

const source = makeEmployees(1)[0];
const employee = (id: string, personalEmail = "", phone = "", workEmail = ""): Employee => ({
  ...source,
  id,
  name: `Account ${id}`,
  phone,
  profile: {
    ...source.profile,
    contacts: {
      work: { email: workEmail },
      personal: { email: personalEmail, mobile: phone },
    },
  },
});

describe("account contact normalisation", () => {
  it("normalises email and Nigerian phone variants and rejects malformed values", () => {
    expect(normaliseEmail("  PERSON@Example.INVALID ")).toBe("person@example.invalid");
    expect(normalisePhone("+234 801 234 5678")).toBe("08012345678");
    expect(normalisePhone("00234 801 234 5678")).toBe("08012345678");
    expect(isValidEmail("person@example.invalid")).toBe(true);
    expect(isValidEmail("not-an-email")).toBe(false);
    expect(isValidPhone("0801 234 5678")).toBe(true);
    expect(isValidPhone("phone: 08012345678")).toBe(false);
  });

  it("finds employee ID, email and phone duplicates using normalised values", () => {
    const existing = employee("KM-90001", "person@example.invalid", "08012345678", "work@example.invalid");
    expect(findAccountDuplicate(existing, [existing])?.kind).toBe("employeeId");
    expect(findContactDuplicate(employee("KM-90002", " PERSON@example.invalid "), [existing])?.kind).toBe("email");
    expect(findContactDuplicate(employee("KM-90002", "", "+234 801 234 5678"), [existing])?.kind).toBe("phone");
    expect(findContactDuplicate(employee("KM-90002", "other@example.invalid", "08087654321"), [existing])).toBeNull();
  });
});

describe("default employee accounts", () => {
  it("prefers personal email and uses a stable identity and seven-day fake invitation", () => {
    const person = employee("KM-90003", "person@example.invalid", "08012345678", "work@example.invalid");
    const account = createDefaultEmployeeUser(person);
    expect(account.userId).toBe(accountUserId(person.id));
    expect(account.role).toBe("Employee");
    expect(account.status).toBe("Invited");
    expect(account.invitationChannel).toBe("Email");
    expect(account.email).toBe("person@example.invalid");
    expect(account.invitationSentAt).toBe(FAKE_INVITATION_SENT_AT);
    expect(account.invitationExpiresAt).toBe(invitationExpiry(FAKE_INVITATION_SENT_AT));
  });

  it("falls back to SMS, then Pending contact details", () => {
    const sms = employee("KM-90004", "", "08012345678", "work@example.invalid");
    expect(accountInvitation(sms)).toEqual({ status: "Invited", invitationChannel: "SMS", destination: "08012345678" });
    expect(createDefaultEmployeeUser(sms).invitationChannel).toBe("SMS");
    const pending = employee("KM-90005", "invalid", "bad", "work@example.invalid");
    expect(createDefaultEmployeeUser(pending).status).toBe("Pending contact details");
    expect(createDefaultEmployeeUser(pending).invitationChannel).toBeUndefined();
  });

  it("resends an expired invitation and activates it without changing identity or role", () => {
    const original = { ...createDefaultEmployeeUser(employee("KM-90006", "person@example.invalid")), role: "HR business partner", label: "HR business partner" };
    const expired = { ...original, invitationExpiresAt: "2027-01-01T00:00:00.000Z" };
    expect(isInvitationExpired(expired, "2027-01-02T00:00:00.000Z")).toBe(true);
    const resent = resendInvitation(expired, "2027-01-02T00:00:00.000Z");
    expect(resent.invitationExpiresAt).toBe("2027-01-09T00:00:00.000Z");
    const active = activateInvitation(resent, "2027-01-03T00:00:00.000Z");
    expect(active.status).toBe("Active");
    expect(active.activatedAt).toBe("2027-01-03T00:00:00.000Z");
    expect(active.userId).toBe(original.userId);
    expect(active.employeeId).toBe(original.employeeId);
    expect(active.role).toBe(original.role);
  });
});

describe("account contact updates", () => {
  it("assigns and verifies work email while retaining personal contacts, role and histories", () => {
    const person = employee("KM-90007", "personal@example.invalid", "08012345678", "old@example.invalid");
    const original = { ...createDefaultEmployeeUser(person, "Finance head"), status: "Active" as const };
    const assigned = assignWorkEmail(original, person, " NEW@Example.INVALID ");
    expect(assigned.user.workEmailVerifiedAt).toBeUndefined();
    expect(assigned.user.email).toBe("new@example.invalid");
    const verified = verifyAccountContact(assigned.user, assigned.employee, "workEmail", "2027-01-02T00:00:00.000Z");
    expect(verified.user.workEmailVerifiedAt).toBe("2027-01-02T00:00:00.000Z");
    expect(verified.user.role).toBe("Finance head");
    expect(verified.user.userId).toBe(original.userId);
    expect(verified.employee.profile?.contacts?.personal?.email).toBe("personal@example.invalid");
    expect(verified.employee.workHistory).toBe(person.workHistory);
    expect(verified.employee.salaryHistory).toBe(person.salaryHistory);
  });

  it("adds a pending contact, starts the preferred invitation, and verifies without replacing identity", () => {
    const person = employee("KM-90008");
    const pending = createDefaultEmployeeUser(person);
    const updated = updatePersonalContact(pending, person, "personalEmail", " PERSON@Example.INVALID ", "2027-01-02T00:00:00.000Z");
    expect(updated.user.status).toBe("Invited");
    expect(updated.user.invitationChannel).toBe("Email");
    expect(updated.user.userId).toBe(pending.userId);
    const verified = verifyAccountContact(updated.user, updated.employee, "personalEmail");
    expect(verified.user.personalEmailVerifiedAt).toBeDefined();
    expect(verified.employee.profile?.contacts?.personal?.email).toBe("person@example.invalid");
    expect(verified.user.role).toBe(pending.role);
  });
});
