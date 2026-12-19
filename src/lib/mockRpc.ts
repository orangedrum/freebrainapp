/**
 * mockRpc — RPC handlers for the dev-bypass mock Supabase client.
 *
 * Split out of `mockSupabase.ts` (one concern per file, AGENTS.md §1). Each
 * handler mirrors a real RPC from a migration — the point being that
 * dev-bypass runs the SAME call sites as production, only the data store
 * differs (AGENTS.md §1, "One Code Path").
 *
 * Table access comes from `mockTables.ts`, so this file has no import of
 * `mockSupabase.ts` and the two cannot form a cycle.
 */

import { readTable, writeTable, genId } from "./mockTables";

/** The dev-bypass mock user id (see AuthContext's dev_bypass_auth branch). */
const DEV_USER_ID = "dev-user-id";

type RpcResult = Promise<{ data: unknown; error: Error | null }>;

const searchProfiles = (params: Record<string, unknown> | undefined, limit: number) => {
  const query = String(params?.search_query ?? "").trim().toLowerCase();
  return readTable("profiles")
    .filter((row) => {
      if (!query) return false;
      const name = String(row.display_name ?? "").toLowerCase();
      const email = String(row.email ?? "").toLowerCase();
      return name.includes(query) || email.includes(query);
    })
    .slice(0, limit)
    .map((row) => ({
      user_id: row.user_id,
      display_name: row.display_name ?? null,
      avatar_url: row.avatar_url ?? null,
    }));
};

/**
 * Mirrors accept_org_invite() from migration 64: prove ownership, create the
 * membership, write the app-wide role, consume the invite — all-or-nothing.
 */
function acceptOrgInvite(inviteId: string): RpcResult {
  const invites = readTable("org_invites");
  const invite = invites.find((r) => r.id === inviteId);
  if (!invite) {
    return Promise.resolve({ data: null, error: new Error("Invite not found") });
  }
  if (invite.status !== "pending") {
    return Promise.resolve({ data: null, error: new Error("Invite is no longer pending") });
  }

  const memberships = readTable("org_memberships");
  if (!memberships.some((m) => m.org_id === invite.org_id && m.user_id === DEV_USER_ID)) {
    memberships.push({
      id: `om-${Date.now()}`,
      org_id: invite.org_id,
      user_id: DEV_USER_ID,
      role: invite.role,
      status: "active",
      invited_by: invite.invited_by ?? null,
    });
    writeTable("org_memberships", memberships);
  }

  const roles = readTable("user_roles");
  if (!roles.some((r) => r.user_id === DEV_USER_ID && r.role === invite.role)) {
    roles.push({ id: `ur-${Date.now()}`, user_id: DEV_USER_ID, role: invite.role });
    writeTable("user_roles", roles);
  }

  invite.status = "accepted";
  invite.accepted_at = new Date().toISOString();
  writeTable("org_invites", invites);

  const org = readTable("organizations").find((o) => o.id === invite.org_id);
  return Promise.resolve({
    data: [
      {
        invited_org_id: invite.org_id,
        invited_org_name: org?.name ?? null,
        invited_role: invite.role,
      },
    ],
    error: null,
  });
}

/**
 * Mirrors ensure_org_team() from migrations 67 + 69: create the org's
 * team if missing, link it via organizations.team_id, and put the member
 * on it — ORG MEMBERSHIP REPLACES A PERSONAL TEAM (owner decision
 * 2026-12-19): any other team membership is dropped first — one team
 * per person.
 */
function ensureOrgTeam(params: Record<string, unknown> | undefined): RpcResult {
  const orgId = String(params?.p_org_id ?? "");
  const orgs = readTable("organizations");
  const org = orgs.find((o) => o.id === orgId);
  if (!org) {
    return Promise.resolve({ data: null, error: new Error("Organization not found") });
  }

  const memberId = String(params?.p_member_id ?? DEV_USER_ID) || DEV_USER_ID;
  const teams = readTable("teams");
  const members = readTable("team_members");

  let teamId = (org.team_id as string | undefined) ?? null;
  if (!teamId) {
    teamId = `dev-team-${Date.now()}`;
    teams.push({
      id: teamId,
      name: org.name,
      code: Math.floor(100000 + Math.random() * 900000).toString(),
      conditions: ["Org Team"],
      created_by: DEV_USER_ID,
      created_at: new Date().toISOString(),
    });
    writeTable("teams", teams);
    org.team_id = teamId;
    writeTable("organizations", orgs);
  }

  if (!members.some((m) => m.user_id === memberId && m.team_id === teamId)) {
    // Leave any other team first (org replaces personal), then join.
    const nextMembers = members.filter(
      (m) => !(m.user_id === memberId && m.team_id !== teamId)
    );
    nextMembers.push({
      id: genId(),
      team_id: teamId,
      user_id: memberId,
      role: "member",
      created_at: new Date().toISOString(),
    });
    writeTable("team_members", nextMembers);
  }

  return Promise.resolve({ data: teamId, error: null });
}

export function handleRpc(name: string, params?: Record<string, unknown>): RpcResult {
  if (name === "search_profiles") {
    return Promise.resolve({ data: searchProfiles(params, 5), error: null });
  }

  if (name === "search_users_for_invite") {
    const roles = readTable("user_roles");
    const data = searchProfiles(params, 8).map((row) => ({
      ...row,
      role: roles.find((r) => r.user_id === row.user_id)?.role ?? "freebrainer",
    }));
    return Promise.resolve({ data, error: null });
  }

  if (name === "lookup_user_by_email") {
    const target = String(params?.target_email ?? "").trim().toLowerCase();
    const roles = readTable("user_roles");
    const row = readTable("profiles").find(
      (r) => String(r.email ?? "").trim().toLowerCase() === target
    );
    const data = row
      ? [
          {
            user_id: row.user_id,
            display_name: row.display_name ?? null,
            avatar_url: row.avatar_url ?? null,
            role: roles.find((r) => r.user_id === row.user_id)?.role ?? "freebrainer",
          },
        ]
      : [];
    return Promise.resolve({ data, error: null });
  }

  if (name === "accept_org_invite") {
    return acceptOrgInvite(String(params?.p_invite_id ?? ""));
  }

  if (name === "ensure_org_team") {
    return ensureOrgTeam(params);
  }

  return Promise.resolve({
    data: null,
    error: new Error(`Mock RPC not implemented: ${name}`),
  });
}
