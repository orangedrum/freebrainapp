import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pencil, Trash2, Loader2 } from "lucide-react";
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
import { renameAdminOrg, deleteAdminOrg } from "@/lib/userAdmin";

interface Props {
  orgId: string;
  name: string;
  /** Called after rename / deletion so the panel refetches. */
  onChanged: () => void;
}

/**
 * AdminOrgActions — per-facility row controls (CRUD, matching the Users
 * panel): rename via dialog, delete behind a confirm dialog that spells out
 * what is removed. Backed by the manage-users Edge Function (rename_org /
 * delete_org, platform-admin only).
 */
export function AdminOrgActions({ orgId, name, onChanged }: Props) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [isRenameOpen, setIsRenameOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [draftName, setDraftName] = useState(name);

  const handleRename = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isBusy) return;
    const trimmed = draftName.trim();
    if (!trimmed) {
      toast({ variant: "destructive", title: t("adminOrgOps.nameRequired", "Enter a facility name.") });
      return;
    }
    setIsBusy(true);
    const result = await renameAdminOrg(orgId, trimmed);
    setIsBusy(false);
    if (result.ok) {
      setIsRenameOpen(false);
      toast({ title: t("adminOrgOps.renamed", "Facility renamed.") });
      onChanged();
    } else {
      toast({
        variant: "destructive",
        title: t("adminOrgOps.renameFailed", "Could not rename the facility."),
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
        onClick={() => {
          setDraftName(name);
          setIsRenameOpen(true);
        }}
        aria-label={t("adminOrgOps.rename", "Rename facility")}
        title={t("adminOrgOps.rename", "Rename facility")}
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

      <Dialog open={isRenameOpen} onOpenChange={setIsRenameOpen}>
        <DialogContent className="sm:max-w-md">
          <form onSubmit={handleRename} className="space-y-4" noValidate>
            <DialogHeader>
              <DialogTitle>{t("adminOrgOps.renameTitle", "Rename facility")}</DialogTitle>
              <DialogDescription>
                {t("adminOrgOps.renameDesc", "The new name appears everywhere this facility is shown.")}
              </DialogDescription>
            </DialogHeader>
            <Input
              value={draftName}
              onChange={(event) => setDraftName(event.target.value)}
              aria-label={t("adminOrgOps.newName", "Facility name")}
              disabled={isBusy}
              autoFocus
            />
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setIsRenameOpen(false)} disabled={isBusy}>
                {t("adminOrgOps.cancel", "Cancel")}
              </Button>
              <Button type="submit" disabled={isBusy}>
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
