import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { UserPlus, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ResidentInput } from "@/features/pro/residents/useOrgResidents";

interface Props {
  onAdd: (input: ResidentInput) => Promise<boolean>;
  onCancel: () => void;
}

/**
 * ManagedFreeBrainerForm — add a resident to the organization
 * (PRO_B2B_PLAN step 2.3).
 *
 * Presentational: the parent (`ResidentsSection`) owns `useOrgResidents` and
 * closes the form on success. Only the name is required; conditions and
 * location are optional context for the roster. All strings via `t()`.
 */
export function ManagedFreeBrainerForm({ onAdd, onCancel }: Props) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [conditions, setConditions] = useState("");
  const [location, setLocation] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError(t("proResident.nameRequired", "Enter the resident's name."));
      return;
    }
    if (isSubmitting) return;

    setIsSubmitting(true);
    setError(null);
    const ok = await onAdd({
      display_name: trimmed,
      conditions: conditions.trim(),
      location: location.trim(),
    });
    setIsSubmitting(false);
    if (!ok) setError(t("proResident.addFailed", "Could not add the resident. Try again."));
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3" noValidate>
      <div className="space-y-1">
        <Label htmlFor="resident-name">{t("proResident.nameLabel", "Name")}</Label>
        <Input
          id="resident-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={t("proResident.namePlaceholder", "Resident's full name")}
          autoComplete="off"
          disabled={isSubmitting}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="resident-conditions" className="sr-only">
            {t("proResident.conditionsLabel", "Conditions")}
          </Label>
          <Input
            id="resident-conditions"
            value={conditions}
            onChange={(event) => setConditions(event.target.value)}
            placeholder={t("proResident.conditionsPlaceholder", "Conditions (optional)")}
            autoComplete="off"
            disabled={isSubmitting}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="resident-location" className="sr-only">
            {t("proResident.locationLabel", "Location")}
          </Label>
          <Input
            id="resident-location"
            value={location}
            onChange={(event) => setLocation(event.target.value)}
            placeholder={t("proResident.locationPlaceholder", "Location (optional)")}
            autoComplete="off"
            disabled={isSubmitting}
          />
        </div>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
        >
          {error}
        </p>
      )}

      <div className="flex gap-2">
        <Button type="submit" disabled={isSubmitting} className="gap-2">
          {isSubmitting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <UserPlus className="h-4 w-4" />
          )}
          {t("proResident.addBtn", "Add resident")}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel} disabled={isSubmitting} className="gap-2">
          <X className="h-4 w-4" />
          {t("proResident.cancel", "Cancel")}
        </Button>
      </div>
    </form>
  );
}
