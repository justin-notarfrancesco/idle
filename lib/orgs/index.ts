/**
 * Client-safe entry point for the organization domain: the role model, the
 * audit "from where" formatting, and the role-guarded ledger wrapper.
 *
 * Server code (context resolution, the membership service, server actions)
 * lives in `./server`, `./service`, and `./actions` — none of it can be
 * re-exported here without dragging secrets into client bundles.
 */

export {
  INVITABLE_ROLES,
  ORG_ROLES,
  ROLE_DESCRIPTION,
  ROLE_LABEL,
  can,
  isInvitableRole,
  isOrgRole,
  type OrgPermission,
  type OrgRole,
} from "./roles";

export { clientIp, describeClient, describeSource } from "./source";

export { guardLedger } from "./guard";
