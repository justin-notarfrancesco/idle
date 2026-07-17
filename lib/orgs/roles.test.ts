import { describe, expect, it } from "vitest";
import {
  INVITABLE_ROLES,
  ORG_ROLES,
  ROLE_DESCRIPTION,
  ROLE_LABEL,
  can,
  isInvitableRole,
  isOrgRole,
} from "./roles";

describe("the role model", () => {
  it("owners can do everything", () => {
    for (const permission of [
      "view",
      "initiate_transfers",
      "approve_transfers",
      "invite_members",
      "manage_members",
      "manage_org",
      "manage_billing",
    ] as const) {
      expect(can("owner", permission)).toBe(true);
    }
  });

  it("admins move money and invite, but never manage members, the org, or billing", () => {
    expect(can("admin", "view")).toBe(true);
    expect(can("admin", "initiate_transfers")).toBe(true);
    expect(can("admin", "approve_transfers")).toBe(true);
    expect(can("admin", "invite_members")).toBe(true);
    expect(can("admin", "manage_members")).toBe(false);
    expect(can("admin", "manage_org")).toBe(false);
    expect(can("admin", "manage_billing")).toBe(false);
  });

  it("viewers are read-only — most importantly, they can't initiate transfers", () => {
    expect(can("viewer", "view")).toBe(true);
    expect(can("viewer", "initiate_transfers")).toBe(false);
    expect(can("viewer", "approve_transfers")).toBe(false);
    expect(can("viewer", "invite_members")).toBe(false);
    expect(can("viewer", "manage_members")).toBe(false);
    expect(can("viewer", "manage_org")).toBe(false);
    expect(can("viewer", "manage_billing")).toBe(false);
  });

  it("owner is never an invitable role", () => {
    expect(INVITABLE_ROLES).not.toContain("owner");
    expect(isInvitableRole("owner")).toBe(false);
    expect(isInvitableRole("admin")).toBe(true);
    expect(isInvitableRole("viewer")).toBe(true);
  });

  it("recognizes exactly the three roles", () => {
    for (const role of ORG_ROLES) expect(isOrgRole(role)).toBe(true);
    expect(isOrgRole("superadmin")).toBe(false);
    expect(isOrgRole("")).toBe(false);
  });

  it("every role has a label and description", () => {
    for (const role of ORG_ROLES) {
      expect(ROLE_LABEL[role]).toBeTruthy();
      expect(ROLE_DESCRIPTION[role]).toBeTruthy();
    }
  });
});
