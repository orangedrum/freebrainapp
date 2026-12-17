import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ClipboardCheck, Loader2 } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { POINTS_PER_CHECKIN } from "@/features/pro/checkin/useOrgCheckins";
import type { OrgResident } from "@/features/pro/residents/useOrgResidents";

interface Props {
  residents: OrgResident[];
  recordCheckIn: (residentId: string) => Promise<boolean>;
}

interface Notice {
  kind: "success" | "error";
  text: string;
}

/**
 * ProxyCheckIn — faculty records a resident's check-in
 * (PRO_B2B_PLAN step 2.5).
 *
 * The faculty does the movement WITH the resident, then records it here for
 * today. The underlying write upserts on UNIQUE(managed_freebrainer_id,
 * checkin_date) — a second click the same day updates the row, never
 * duplicates it. Success notice carries the points credited; `ProDashboard`
 * refetches inside `recordCheckIn`, so the summary card moves immediately.
 */
export function ProxyCheckIn({ residents, recordCheckIn }: Props) {
  const { t } = useTranslation();
  const [residentId, setResidentId] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  const selected = residents.find((resident) => resident.id === residentId) ?? null;

  const handleRecord = async () => {
    if (!selected || isRecording) return;
    setIsRecording(true);
    setNotice(null);
    const ok = await recordCheckIn(selected.id);
    setIsRecording(false);
    setNotice(
      ok
        ? {
            kind: "success",
            text: t(
              "proCheckin.recorded",
              "Checked in {{name}} — {{count}} points.",
              { name: selected.display_name, count: POINTS_PER_CHECKIN }
            ),
          }
        : {
            kind: "error",
            text: t("proCheckin.recordFailed", "Could not record the check-in. Try again."),
          }
    );
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ClipboardCheck className="h-5 w-5" />
          {t("proCheckin.title", "Record a check-in")}
        </CardTitle>
        <CardDescription>
          {t("proCheckin.subtitle", "You move with the resident — record it for today.")}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {residents.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {t("proCheckin.noResidents", "Add a resident before recording check-ins.")}
          </p>
        ) : (
          <>
            <div className="space-y-1">
              <Label htmlFor="proxy-resident">{t("proCheckin.selectLabel", "Resident")}</Label>
              <Select value={residentId} onValueChange={setResidentId}>
                <SelectTrigger id="proxy-resident">
                  <SelectValue
                    placeholder={t("proCheckin.selectPlaceholder", "Select a resident")}
                  />
                </SelectTrigger>
                <SelectContent>
                  {residents.map((resident) => (
                    <SelectItem key={resident.id} value={resident.id}>
                      {resident.display_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <Button
              type="button"
              className="w-full gap-2"
              onClick={() => void handleRecord()}
              disabled={!selected || isRecording}
            >
              {isRecording ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ClipboardCheck className="h-4 w-4" />
              )}
              {t("proCheckin.record", "Record check-in")}
            </Button>
          </>
        )}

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
      </CardContent>
    </Card>
  );
}
