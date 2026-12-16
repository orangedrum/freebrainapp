import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { UserPlus, Loader2, CheckCircle2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/contexts/AuthContext";
import {
  listMyPendingInvites,
  acceptOrgInvite,
  type PendingInvite,
} from "@/features/pro/org/orgInvites";

/**
 * ProJoin — the invitee half of the faculty invite (PRO_B2B_PLAN step 2.2).
 *
 * Reached from the magic link sent by `FacultyInvite`. Deliberately carries NO
 * token in the URL: the seat is looked up by the authenticated session's
 * email, so a long token can never be truncated by a mail client or Safari
 * (AGENTS.md §12.5). Accepting is one atomic RPC, then the role is refreshed
 * into context before navigating — without that refresh ProGuard would bounce
 * a brand-new faculty member straight back here.
 */
export function ProJoin() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, refreshRole } = useAuth();

  const [invites, setInvites] = useState<PendingInvite[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const viewerEmail = user?.email ?? "";
  const load = useCallback(async () => {
    const result = await listMyPendingInvites(viewerEmail);
    setInvites(result.invites);
    if (result.error) setErrorMessage(t("proJoin.loadFailed", "Could not load your invites."));
    setIsLoading(false);
  }, [viewerEmail, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleAccept = async (invite: PendingInvite) => {
    setBusyId(invite.id);
    setErrorMessage(null);
    const result = await acceptOrgInvite(invite.id);
    setBusyId(null);

    if (!result.ok) {
      const detail = result.error?.trim();
      // Fail loud (AGENTS.md §12): the generic string hid the server's real
      // verdict behind "Try again" — surface it on screen so the failure is
      // diagnosable without opening the console.
      if (detail?.includes("no longer pending")) {
        setErrorMessage(t("proJoin.noLongerPending", "That invite has already been used."));
      } else {
        setErrorMessage(
          detail
            ? t("proJoin.acceptFailedDetail", "Could not accept the invite. Try again. ({{detail}})", { detail })
            : t("proJoin.acceptFailed", "Could not accept the invite. Try again.")
        );
      }
      await load();
      return;
    }

    // The role was just written to user_roles — pull it into context before
    // navigating, or ProGuard reads the stale value and redirects back.
    await refreshRole();
    // Land on the Pro welcome first (org + how it works), like the invited
    // BrainLover flow does — it releases to the dashboard when finished.
    navigate("/pro/account/welcome", { replace: true });
  };

  return (
    <div className="mx-auto max-w-lg space-y-6 pb-20">
      <div className="flex items-center gap-3">
        <UserPlus className="h-8 w-8 text-primary" />
        <div>
          <h1 className="text-3xl font-heading font-bold">
            {t("proJoin.title", "You've been invited")}
          </h1>
          <p className="text-muted-foreground">
            {t("proJoin.subtitle", "Join an organization as a team member.")}
          </p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t("proJoin.cardTitle", "Pending invitations")}</CardTitle>
          <CardDescription>
            {t("proJoin.cardDescription", "Accept to start working with your organization's data.")}
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          {errorMessage && (
            <p
              role="alert"
              className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
            >
              {errorMessage}
            </p>
          )}

          {isLoading ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              {t("proJoin.loading", "Looking for invitations…")}
            </p>
          ) : invites.length === 0 ? (
            <div className="space-y-1 text-center">
              <CheckCircle2 className="mx-auto h-8 w-8 text-success" />
              <p className="text-sm text-muted-foreground">
                {t("proJoin.empty", "No invitations are waiting for this address.")}
              </p>
              <Button type="button" variant="ghost" size="sm" onClick={() => navigate("/overview")}>
                {t("proJoin.backToDashboard", "Back to dashboard")}
              </Button>
            </div>
          ) : (
            <ul className="space-y-3">
              {invites.map((invite) => (
                <li
                  key={invite.id}
                  className="flex flex-col gap-3 rounded-lg border border-border/50 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">
                      {invite.org_name ?? t("proJoin.unknownOrg", "An organization")}
                    </p>
                    <div className="mt-1 flex items-center gap-2">
                      <Badge variant="secondary" className="text-[10px]">
                        {t(`roles.${invite.role}`, invite.role)}
                      </Badge>
                      <span className="text-xs text-muted-foreground">{invite.email}</span>
                    </div>
                  </div>
                  <Button
                    type="button"
                    disabled={busyId === invite.id}
                    onClick={() => void handleAccept(invite)}
                    className="shrink-0"
                  >
                    {busyId === invite.id ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="mr-2 h-4 w-4" />
                    )}
                    {t("proJoin.accept", "Accept invitation")}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
