import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Users, Trash2, Loader2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { useCurrentOrg } from "@/features/pro/org/useCurrentOrg";
import { useAuth } from "@/contexts/AuthContext";
import { listOrgMembers, removeOrgMember, type OrgMember } from "@/lib/userAdmin";
import { getRoleLocaleKey } from "@/lib/userDirectory";

/**
 * OrgMembers — the director's seat list with per-member removal
 * (docs/ROLES.md §3: "Add/remove faculty → Director ✅").
 *
 * Emails only exist in auth.users, which the client can't read — the list
 * comes from the manage-users Edge Function (list_members), and removal
 * goes through remove_member, which deletes the login only when nothing
 * would be orphaned. Same capability gate as FacultyInvite.
 */
export function OrgMembers() {
  const { t } = useTranslation();
  const { org } = useCurrentOrg();
  const { user } = useAuth();
  const { toast } = useToast();

  const [members, setMembers] = useState<OrgMember[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [pendingRemoval, setPendingRemoval] = useState<OrgMember | null>(null);
  const [isRemoving, setIsRemoving] = useState(false);

  // Capability gate (docs/ROLES.md §3) — same rule as FacultyInvite.
  const canManage = org?.role === "b2b_director";

  const loadMembers = useCallback(async (orgId: string) => {
    const result = await listOrgMembers(orgId);
    setMembers(result.members);
    setIsLoading(false);
    if (result.error) {
      console.warn("[FB-DEBUG] OrgMembers load failed:", result.error);
    }
  }, []);

  useEffect(() => {
    if (!org || !canManage) return;
    setIsLoading(true);
    void loadMembers(org.id);
  }, [org, canManage, loadMembers]);

  if (!org || !canManage) return null;

  const confirmRemoval = async () => {
    if (!pendingRemoval || isRemoving) return;
    setIsRemoving(true);
    const result = await removeOrgMember(org.id, pendingRemoval.user_id);
    setIsRemoving(false);
    setPendingRemoval(null);
    toast({
      variant: result.ok ? "default" : "destructive",
      title: result.ok
        ? t("orgMembers.removed", "Member removed.")
        : t("orgMembers.removeFailed", "Could not remove that member."),
      description: result.ok ? undefined : result.error,
    });
    if (result.ok) {
      await loadMembers(org.id);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Users className="h-5 w-5 text-primary" />
          {t("orgMembers.title", "Facility members")}
        </CardTitle>
        <CardDescription>
          {t("orgMembers.subtitle", "Everyone with a login to this facility. Removing a seat also removes their login when this is their only facility.")}
        </CardDescription>
      </CardHeader>

      <CardContent>
        {isLoading ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            {t("orgMembers.loading", "Loading members…")}
          </p>
        ) : members.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("orgMembers.empty", "No members yet.")}</p>
        ) : (
          <ul className="divide-y divide-border/40">
            {members.map((member) => {
              const isSelf = member.user_id === user?.id;
              return (
                <li key={member.user_id} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm">{member.email}</p>
                    <p className="text-xs text-muted-foreground">
                      {new Date(member.joined_at).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="secondary" className="text-[10px]">
                      {t(`roles.${getRoleLocaleKey(member.role)}`, member.role)}
                    </Badge>
                    {!isSelf && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={isRemoving}
                        onClick={() => setPendingRemoval(member)}
                        aria-label={t("orgMembers.remove", "Remove member")}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>

      <AlertDialog open={!!pendingRemoval} onOpenChange={(open) => !open && setPendingRemoval(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("orgMembers.confirmTitle", "Remove this member?")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pendingRemoval?.email}
              {" — "}
              {t(
                "orgMembers.confirmDesc",
                "They lose access to this facility immediately. If this is their only facility and they have no personal account, their login is deleted too."
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isRemoving}>{t("orgMembers.cancel", "Cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={isRemoving}
              onClick={(event) => {
                event.preventDefault();
                void confirmRemoval();
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isRemoving ? t("orgMembers.removing", "Removing…") : t("orgMembers.confirm", "Remove")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
