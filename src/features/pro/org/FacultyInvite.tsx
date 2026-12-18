import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { UserPlus, RotateCw, X, Loader2, MailCheck } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { useCurrentOrg } from "@/features/pro/org/useCurrentOrg";
import { useAuth } from "@/contexts/AuthContext";
import {
  createOrgInvite,
  listOrgInvites,
  revokeOrgInvite,
  sendInviteEmail,
  normalizeInviteEmail,
  type OrgInvite,
} from "@/features/pro/org/orgInvites";

/** Only directors add seats — capability matrix, docs/ROLES.md §3. */
const INVITE_ROLE = "b2b_faculty" as const;

interface Notice {
  kind: "success" | "error";
  text: string;
}

/**
 * FacultyInvite — director-side seat invites (PRO_B2B_PLAN step 2.2).
 *
 * Reachable from the Pro dashboard. The invitee's half of the flow lives in
 * `src/pages/ProJoin.tsx`; this component only creates, resends and revokes.
 *
 * All reads/writes go through `orgInvites.ts` — there is no second invite
 * path, so a fix here fixes every caller.
 */
export function FacultyInvite() {
  const { t } = useTranslation();
  const { org } = useCurrentOrg();
  const { user } = useAuth();

  const [email, setEmail] = useState("");
  const [invites, setInvites] = useState<OrgInvite[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  // Capability gate (docs/ROLES.md §3): only directors add seats — the
  // org_invites INSERT policy is is_org_director, so a non-director's form
  // could only ever fail. Trainer is ✅ in the matrix but has no flow yet and
  // would hit the same RLS wall; revisit when trainer onboarding lands.
  const canInvite = org?.role === "b2b_director";

  const loadInvites = useCallback(async (orgId: string) => {
    const result = await listOrgInvites(orgId);
    setInvites(result.invites);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    if (!org || !canInvite) return;
    setIsLoading(true);
    void loadInvites(org.id);
  }, [org, canInvite, loadInvites]);

  if (!org || !canInvite) return null;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalized = normalizeInviteEmail(email);
    if (!normalized || isSending) return;

    setIsSending(true);
    setNotice(null);
    const result = await createOrgInvite({
      orgId: org.id,
      email: normalized,
      role: INVITE_ROLE,
      orgName: org.name,
      invitedBy: user?.id ?? "",
    });
    setIsSending(false);

    if (result.error) {
      setNotice({
        kind: "error",
        text:
          result.error === "already_invited"
            ? t("proInvite.alreadyInvited", "That address already has an invite for this organization.")
            : result.error === "invalid_email"
              ? t("proInvite.invalidEmail", "Enter a valid email address.")
              : t("proInvite.sendFailed", "Could not send the invite. Try again."),
      });
    } else {
      setNotice({
        kind: "success",
        text: t("proInvite.sent", "Invite sent — check your sent mail if it does not arrive."),
      });
      setEmail("");
    }
    await loadInvites(org.id);
  };

  const handleRevoke = async (invite: OrgInvite) => {
    setBusyId(invite.id);
    setNotice(null);
    const result = await revokeOrgInvite(invite.id);
    setBusyId(null);
    setNotice(
      result.ok
        ? { kind: "success", text: t("proInvite.revoked", "Invite withdrawn.") }
        : { kind: "error", text: t("proInvite.revokeFailed", "Could not withdraw that invite.") }
    );
    await loadInvites(org.id);
  };

  const handleResend = async (invite: OrgInvite) => {
    setBusyId(invite.id);
    setNotice(null);
    const result = await sendInviteEmail(invite.email, org.name);
    setBusyId(null);
    setNotice(
      result.ok
        ? { kind: "success", text: t("proInvite.resent", "Invite email sent again.") }
        : { kind: "error", text: t("proInvite.resendFailed", "Could not resend the email.") }
    );
  };

  const pendingCount = invites.filter((invite) => invite.status === "pending").length;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <UserPlus className="h-5 w-5 text-primary" />
          {t("proInvite.title", "Invite faculty")}
        </CardTitle>
        <CardDescription>
          {t(
            "proInvite.subtitle",
            "Faculty can check residents in and see your organization's data. Only you can bill or manage seats."
          )}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        <form onSubmit={handleSubmit} className="flex flex-col gap-2 sm:flex-row" noValidate>
          <div className="flex-1 space-y-1">
            <Label htmlFor="faculty-email" className="sr-only">
              {t("proInvite.emailLabel", "Faculty email")}
            </Label>
            <Input
              id="faculty-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder={t("proInvite.emailPlaceholder", "colleague@example.com")}
              autoComplete="email"
              disabled={isSending}
            />
          </div>
          <Button type="submit" disabled={isSending || !normalizeInviteEmail(email)}>
            {isSending ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <MailCheck className="mr-2 h-4 w-4" />
            )}
            {t("proInvite.send", "Send invite")}
          </Button>
        </form>

        {notice && (
          <p
            role="status"
            className={
              notice.kind === "error"
                ? "rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
                : "rounded-lg border border-success/40 bg-success/10 p-3 text-sm text-success"
            }
          >
            {notice.text}
          </p>
        )}

        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t("proInvite.pendingCount", "{{count}} pending", { count: pendingCount })}
          </p>

          {isLoading ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              {t("proInvite.loading", "Loading invites…")}
            </p>
          ) : invites.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t("proInvite.empty", "No invites yet.")}
            </p>
          ) : (
            <ul className="divide-y divide-border/40">
              {invites.map((invite) => (
                <li key={invite.id} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm">{invite.email}</p>
                    <p className="text-xs text-muted-foreground">
                      {new Date(invite.created_at).toLocaleDateString()}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <Badge
                      variant={invite.status === "pending" ? "secondary" : "outline"}
                      className="text-[10px]"
                    >
                      {invite.status === "pending"
                        ? t("proInvite.statusPending", "Pending")
                        : invite.status === "accepted"
                          ? t("proInvite.statusAccepted", "Joined")
                          : t("proInvite.statusRevoked", "Withdrawn")}
                    </Badge>

                    {invite.status === "pending" && (
                      <>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={busyId === invite.id}
                          onClick={() => void handleResend(invite)}
                          aria-label={t("proInvite.resend", "Resend invite")}
                        >
                          <RotateCw className="h-4 w-4" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={busyId === invite.id}
                          onClick={() => void handleRevoke(invite)}
                          aria-label={t("proInvite.revoke", "Withdraw invite")}
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
