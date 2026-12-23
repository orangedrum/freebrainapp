/**
 * roles.ts — shared role predicates (docs/ROLES.md).
 *
 * Reasoning: the "which roles act on OTHER people's FreeBrainers" list was
 * hand-copied into useProfileData / InviteCaregiverModal /
 * useLinkedFreeBrainers and never updated when the Pro roles arrived —
 * which is exactly how a b2b_faculty member lost the "Me/Them" profile
 * tabs. One list, imported everywhere (AGENTS.md §1 Non-Redundant).
 *
 * Role ≠ role tag (AGENTS.md §14.3): these read `user_roles.role` values
 * only. Attributes like caregiver_type / management_mode never appear here.
 */

/**
 * FreeBrain Pro roles (AGENTS.md §13.3, docs/ROLES.md §1).
 * `managed_freebrainer` is intentionally absent — hosted residents have no
 * login. Identifiers are `b2b_*` since migrations 63a/63b.
 */
export const PRO_ROLES = ["b2b_director", "b2b_faculty", "b2b_trainer"];

/** Whether a role string is a FreeBrain Pro role. */
export const isProRole = (role: string | null): boolean =>
  !!role && PRO_ROLES.includes(role);

/** Consumer-tier roles that manage other people's FreeBrainers. */
const CAREGIVER_PERSPECTIVE_ROLES = ["caregiver", "pro", "brainlover"];

/**
 * Whether this role views/manages OTHER people's FreeBrainers — i.e. the
 * Profile page must render the Me/Them tabbed layout instead of the
 * FreeBrainer 3-section layout, and list surfaces read linked or
 * org-scoped FreeBrainers rather than only the user's own.
 *
 * Includes the `b2b_*` Pro roles: faculty and directors manage every
 * resident of their org (docs/PRO_B2B_PLAN.md).
 * `admin` is deliberately absent — the platform admin is their own
 * FreeBrainer and uses "Dev: Preview Role" to see other perspectives.
 */
export const isCaregiverRole = (role: string | null): boolean =>
  !!role && (CAREGIVER_PERSPECTIVE_ROLES.includes(role) || isProRole(role));
