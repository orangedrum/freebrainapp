import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pencil, Trash2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { updateAdminOrg, deleteAdminOrg, listOrgMembers, resendSignInEmail } from "@/lib/userAdmin";

interface Props {
  orgId: string;
  name: string;
  /** Called after rename / deletion so the panel refetches. */
  onChanged: () => void;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * AdminOrgActions — per-facility row controls (org CRUD): the pencil opens
 * a dialog with BOTH the facility name and its director's email (the two
 * live in different tables — org_memberships/auth.users vs organizations —
 * so the dialog pairs them for the admin). Changing the email always sends
 * a fresh sign-in email to the new address. Delete sits behind a confirm
 * dialog. Backed by the manage-users Edge Function (update_org / delete_org).
 */
export function AdminOrgActions({ orgId, name, onChanged }: Props) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [isLoadingDirector, setIsLoadingDirector] = useState(false);
  const [draftName, setDraftName] = useState(name);
  const [directorEmail, setDirectorEmail] = useState("");
  const [initialDirectorEmail, setInitialDirectorEmail] = useState("");

  const openEdit = async () => {
    setDraftName(name);
    setDirectorEmail("");
    setInitialDirectorEmail("");
    setIsEditOpen(true);
    setIsLoadingDirector(true);
    // The director's email lives in auth.users — only the Edge Function
    // can read it (list_members), so fetch it when the dialog opens.
    const result = await listOrgMembers(orgId);
    setIsLoadingDirector(false);
    const director = result.members.find((member) => member.role === "b2b_director");
    if (director) {
      setDirectorEmail(director.email);
      setInitialDirectorEmail(director.email);
    }
    if (result.error) console.warn("[FB-DEBUG] director lookup failed:", result.error);
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isBusy) return;
    const trimmedName = draftName.trim();
    const trimmedEmail = directorEmail.trim().toLowerCase();
    if (!trimmedName) {
      toast({ variant: "destructive", title: t("adminOrgOps.nameRequired", "Enter a facility name.") });
      return;
    }
    const emailChanged = trimmedEmail !== initialDirectorEmail && trimmedEmail !== "";
    if (emailChanged && !EMAIL_PATTERN.test(trimmedEmail)) {
      toast({ variant: "destructive", title: t("adminOrgOps.invalidEmail", "Enter a valid email address.") });
      return;
    }
    setIsBusy(true);
    const result = await updateAdminOrg(orgId, trimmedName, emailChanged ? trimmedEmail : undefined);
    let inviteError: string | undefined;
    if (result.ok && emailChanged) {
      // Every email change sends a fresh sign-in email to the new address.
      const invite = await resendSignInEmail(trimmedEmail);
      if (!invite.ok) inviteError = invite.error;
    }
    setIsBusy(false);
    if (result.ok) {
      setIsEditOpen(false);
      toast({
        title: t("adminOrgOps.saved", "Facility updated."),
        description: inviteError
          ? t("adminOrgOps.inviteFailed", "Saved, but the sign-in email could not be sent.")
          : emailChanged
            ? t("adminOrgOps.inviteSent", "A sign-in email was sent to the new address.")
            : undefined,
        variant: inviteError ? "destructive" : "default",
      });
      onChanged();
    } else {
      toast({
        variant: "destructive",
        title: t("adminOrgOps.saveFailed", "Could not update the facility."),
        description: result.error,
      });
    }
  };

  const handleDelete = async () => {
    if (isBusy) return;
    setIsBusy(true);
    const result = await deleteAdminOrg(orgId);
    setIsBusy(false);
    setIsDeleteOpen(false);
    if (result.ok) {
      const data = (result.data ?? {}) as { residents?: number; checkins?: number };
      toast({
        title: t("adminOrgOps.deleted", "Facility deleted."),
        description: t(
          "adminOrgOps.deletedDetail",
          "{{residents}} residents and {{checkins}} check-ins removed with it. Member logins are kept.",
          { residents: data.residents ?? 0, checkins: data.checkins ?? 0 }
        ),
      });
      onChanged();
    } else {
      toast({
        variant: "destructive",
        title: t("adminOrgOps.deleteFailed", "Could not delete that facility."),
        description: result.error,
      });
    }
  };

  return (
    <div className="flex items-center gap-1">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => void openEdit()}
        aria-label={t("adminOrgOps.edit", "Edit facility")}
        title={t("adminOrgOps.edit", "Edit facility")}
      >
        <Pencil className="h-4 w-4" />
      </Button>

      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => setIsDeleteOpen(true)}
        aria-label={t("adminOrgOps.delete", "Delete facility")}
        title={t("adminOrgOps.delete", "Delete facility")}
      >
        <Trash2 className="h-4 w-4" />
      </Button>

      <Dialog open={isEditOpen} onOpenChange={setIsEditOpen}>
        <DialogContent className="sm:max-w-md">
          <form onSubmit={handleSave} className="space-y-4" noValidate>
            <DialogHeader>
              <DialogTitle>{t("adminOrgOps.editTitle", "Edit facility")}</DialogTitle>
              <DialogDescription>
                {t(
                  "adminOrgOps.editDesc",
                  "Change the facility name or the director's email. Saving sends the director a new sign-in email if the address changed."
                )}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-2">
              <Label htmlFor={`org-name-${orgId}`}>{t("adminOrgOps.newName", "Facility name")}</Label>
              <Input
                id={`org-name-${orgId}`}
                value={draftName}
                onChange={(event) => setDraftName(event.target.value)}
                disabled={isBusy}
                autoFocus
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor={`org-email-${orgId}`}>{t("adminOrgOps.directorEmail", "Director email")}</Label>
              <Input
                id={`org-email-${orgId}`}
                type="email"
                value={directorEmail}
                onChange={(event) => setDirectorEmail(event.target.value)}
                placeholder={isLoadingDirector ? t("adminOrgOps.loadingDirector", "Loading…") : "director@example.com"}
                disabled={isBusy || isLoadingDirector}
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setIsEditOpen(false)} disabled={isBusy}>
                {t("adminOrgOps.cancel", "Cancel")}
              </Button>
              <Button type="submit" disabled={isBusy || isLoadingDirector}>
                {t("adminOrgOps.save", "Save")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={isDeleteOpen} onOpenChange={setIsDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("adminOrgOps.deleteTitle", "Delete this facility?")}</AlertDialogTitle>
            <AlertDialogDescription>
              {name}
              {" — "}
              {t(
                "adminOrgOps.deleteDesc",
                "Its residents, check-ins and invites are removed too. This cannot be undone. Member logins are kept — delete those accounts from the Users panel."
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isBusy}>{t("adminOrgOps.cancel", "Cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={isBusy}
              onClick={(event) => {
                event.preventDefault();
                void handleDelete();
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                t("adminOrgOps.confirmDelete", "Delete")
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
