import { useTranslation } from "react-i18next";
import { Share2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { useCurrentOrg } from "@/features/pro/org/useCurrentOrg";
import { useOrgSharing } from "@/features/pro/org/useOrgSharing";

/**
 * ResidentSharingToggle — the director's public/private switch for resident
 * data outside the org (PRO_B2B_PLAN step 5.4).
 *
 * Director-only, same capability gate as FacultyInvite/OrgMembers
 * (`org.role === "b2b_director"`). Flipping it updates
 * `organizations.share_residents` (migration 70); the community feed hides
 * org-attributed posts the moment it is off. Renders null for faculty and
 * on every consumer surface.
 */
export function ResidentSharingToggle() {
  const { t } = useTranslation();
  const { org } = useCurrentOrg();
  const { toast } = useToast();
  const { shareResidents, isSaving, setSharing } = useOrgSharing(org?.id ?? null);

  const canManage = org?.role === "b2b_director";
  if (!org || !canManage) return null;

  const onToggle = async (checked: boolean) => {
    const saved = await setSharing(checked);
    toast({
      title: saved
        ? t("proShare.saved", "Sharing preference saved")
        : t("proShare.saveFailed", "Couldn't save the sharing preference"),
      variant: saved ? "default" : "destructive",
    });
  };

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <Share2 className="h-4 w-4 text-gold" />
          {t("proShare.title", "Share resident data outside the org")}
        </CardTitle>
        <CardDescription>
          {t(
            "proShare.desc",
            "When this is off, resident names and activity never appear outside your care team — including in the community feed."
          )}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm text-muted-foreground">
            {shareResidents
              ? t("proShare.statusOn", "Sharing is on")
              : t("proShare.statusOff", "Sharing is off")}
          </span>
          <Switch
            checked={shareResidents}
            disabled={isSaving}
            onCheckedChange={onToggle}
            aria-label={t("proShare.title", "Share resident data outside the org")}
          />
        </div>
      </CardContent>
    </Card>
  );
}
