/**
 * The organization role model — pure and client-safe. Three roles, one
 * permission function; every server boundary (server actions, the guarded
 * ledger) asks {@link can} rather than re-deriving what a role means, so the
 * rules live in exactly one place.
 *
 * The load-bearing rule: **viewers are read-only**. They see everything —
 * balances, transfers, the audit log — and can change nothing, most
 * importantly money movement (`initiate_transfers`).
 */

export type OrgRole = "owner" | "admin" | "viewer";

export const ORG_ROLES: readonly OrgRole[] = ["owner", "admin", "viewer"];

/** Roles an invitation may grant. Owners are never invited — only made. */
export const INVITABLE_ROLES: readonly Exclude<OrgRole, "owner">[] = [
  "admin",
  "viewer",
];

export function isOrgRole(value: string): value is OrgRole {
  return (ORG_ROLES as readonly string[]).includes(value);
}

export function isInvitableRole(value: string): value is "admin" | "viewer" {
  return (INVITABLE_ROLES as readonly string[]).includes(value);
}

/** Everything a role can be asked to authorize. */
export type OrgPermission =
  /** Read balances, transfers, positions, and the audit log. */
  | "view"
  /** Draft/submit transfers and post entries — move money. */
  | "initiate_transfers"
  /** Approve or reject submitted transfers. */
  | "approve_transfers"
  /** Invite teammates and revoke pending invitations. */
  | "invite_members"
  /** Change member roles and remove members. */
  | "manage_members"
  /** Rename or delete the organization itself. */
  | "manage_org"
  /** Start checkout, open the billing portal, change the plan. */
  | "manage_billing"
  /** Connect, reconnect, and disconnect read-only bank connections. */
  | "manage_bank_connections";

const GRANTS: Record<OrgRole, readonly OrgPermission[]> = {
  owner: [
    "view",
    "initiate_transfers",
    "approve_transfers",
    "invite_members",
    "manage_members",
    "manage_org",
    "manage_billing",
    "manage_bank_connections",
  ],
  admin: [
    "view",
    "initiate_transfers",
    "approve_transfers",
    "invite_members",
    "manage_bank_connections",
  ],
  viewer: ["view"],
};

export function can(role: OrgRole, permission: OrgPermission): boolean {
  return GRANTS[role].includes(permission);
}

export const ROLE_LABEL: Record<OrgRole, string> = {
  owner: "Owner",
  admin: "Admin",
  viewer: "Viewer",
};

/** One-line role descriptions, shown wherever a role is assigned. */
export const ROLE_DESCRIPTION: Record<OrgRole, string> = {
  owner: "Full control — members, roles, and money movement.",
  admin: "Can move money and invite teammates.",
  viewer: "Read-only — sees everything, can't initiate transfers.",
};
