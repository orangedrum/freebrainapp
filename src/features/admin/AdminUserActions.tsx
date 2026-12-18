import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Mail, Pencil, Trash2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { resendSignInEmail, updateUserEmail, deleteAdminUser } from "@/lib/userAdmin";

interface Props {
  userId: string;
  email: string;
  /** Called after email change / deletion so the panel refetches. */
  onChanged: () => void;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * AdminUserActions — per-user row controls on the platform admin's Users
 * panel: resend a sign-in email, change the login email, delete the account
 * (adapted from product-shift-site AdminDashboard row actions; server side
 * is the manage-users Edge Function with its admin-only safety rails).
 * Every email change also sends a fresh sign-in email to the new address.
 */
export function AdminUserActions({ userId, email, onChanged }: Props) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [isEmailOpen, setIsEmailOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [draftEmail, setDraftEmail] = useState(email);

  const handleResend = async () => {
    if (isBusy) return;
    setIsBusy(true);
    const result = await resendSignInEmail(email);
    setIsBusy(false);
    toast({
      variant: result.ok ? "default" : "destructive",
      title: result.ok
        ? t("adminUserOps.resent", "Sign-in email sent.")
        : t("adminUserOps.resendFailed", "Could not send the email."),
      description: result.ok ? undefined : result.error,
    });
  };

  const handleChangeEmail = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isBusy) return;
    const trimmed = draftEmail.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(trimmed)) {
      toast({
        variant: "destructive",
        title: t("adminUserOps.invalidEmail", "Enter a valid email address."),
      });
      return;
    }
    setIsBusy(true);
    const result = await updateUserEmail(userId, trimmed);
    let inviteError: string | undefined;
    if (result.ok && trimmed !== email) {
      // Every email change sends a fresh sign-in email to the new address.
      const invite = await resendSignInEmail(trimmed);
      if (!invite.ok) inviteError = invite.error;
    }
    setIsBusy(false);
    if (result.ok) {
      setIsEmailOpen(false);
      toast({
        title: t("adminUserOps.emailUpdated", "Email updated."),
        description: inviteError
          ? t("adminUserOps.inviteFailed", "Saved, but the sign-in email could not be sent.")
          : trimmed !== email
            ? t("adminUserOps.inviteSent", "A sign-in email was sent to the new address.")
            : undefined,
        variant: inviteError ? "destructive" : "default",
      });
      onChanged();
    } else {
      toast({
        variant: "destructive",
        title: t("adminUserOps.emailUpdateFailed", "Could not update the email."),
        description: result.error,
      });
    }
  };

  const handleDelete = async () => {
    if (isBusy) return;
    setIsBusy(true);
    const result = await deleteAdminUser(userId);
    setIsBusy(false);
    setIsDeleteOpen(false);
    if (result.ok) {
      const data = (result.data ?? {}) as { orgs?: number; residents?: number; checkins?: number };
      toast({
        title: t("adminUserOps.deleted", "Account deleted."),
        description: t(
          "adminUserOps.deletedDetail",
          "{{orgs}} facilities, {{residents}} residents and {{checkins}} check-ins removed with it.",
          { orgs: data.orgs ?? 0, residents: data.residents ?? 0, checkins: data.checkins ?? 0 }
        ),
      });
      onChanged();
    } else {
      toast({
        variant: "destructive",
        title: t("adminUserOps.deleteFailed", "Could not delete that account."),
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
        disabled={isBusy}
        onClick={() => void handleResend()}
        aria-label={t("adminUserOps.resend", "Resend sign-in email")}
        title={t("adminUserOps.resend", "Resend sign-in email")}
      >
        {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
      </Button>

      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => {
          setDraftEmail(email);
          setIsEmailOpen(true);
        }}
        aria-label={t("adminUserOps.changeEmail", "Change email")}
        title={t("adminUserOps.changeEmail", "Change email")}
      >
        <Pencil className="h-4 w-4" />
      </Button>

      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => setIsDeleteOpen(true)}
        aria-label={t("adminUserOps.delete", "Delete account")}
        title={t("adminUserOps.delete", "Delete account")}
      >
        <Trash2 className="h-4 w-4" />
      </Button>

      <Dialog open={isEmailOpen} onOpenChange={setIsEmailOpen}>
        <DialogContent className="sm:max-w-md">
          <form onSubmit={handleChangeEmail} className="space-y-4" noValidate>
            <DialogHeader>
              <DialogTitle>{t("adminUserOps.changeEmailTitle", "Change email")}</DialogTitle>
              <DialogDescription>
                {t("adminUserOps.changeEmailDesc", "The account will sign in with the new address.")}
              </DialogDescription>
            </DialogHeader>
            <Input
              type="email"
              value={draftEmail}
              onChange={(event) => setDraftEmail(event.target.value)}
              aria-label={t("adminUserOps.newEmail", "New email")}
              disabled={isBusy}
              autoFocus
            />
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setIsEmailOpen(false)} disabled={isBusy}>
                {t("adminUserOps.cancel", "Cancel")}
              </Button>
              <Button type="submit" disabled={isBusy}>
                {t("adminUserOps.save", "Save")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={isDeleteOpen} onOpenChange={setIsDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("adminUserOps.deleteTitle", "Delete this account?")}</AlertDialogTitle>
            <AlertDialogDescription>
              {email}
              {" — "}
              {t(
                "adminUserOps.deleteDesc",
                "Everything they own is removed too: facilities, residents, check-ins and roles. This cannot be undone. Platform admins and your own account are protected."
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isBusy}>{t("adminUserOps.cancel", "Cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={isBusy}
              onClick={(event) => {
                event.preventDefault();
                void handleDelete();
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isBusy ? t("adminUserOps.deleting", "Deleting…") : t("adminUserOps.confirmDelete", "Delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
