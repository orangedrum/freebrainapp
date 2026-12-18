import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { provisionFacility, facilityAccessUrl } from "@/features/admin/provisionFacility";
import { FacilityAccessUrl } from "@/features/admin/FacilityAccessUrl";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called after a successful provision so the panel can refetch stats. */
  onProvisioned: () => void;
}

const MAX_NAME_LENGTH = 80;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface SuccessState {
  email: string;
  url: string;
  userReused: boolean;
  emailFailed: boolean;
}

/**
 * AddFacilityDialog — platform admin creates a facility + director in one
 * modal (plan 2.7). Two fields → provision-facility Edge Function → success
 * state showing the access URL and the sign-in-email status.
 */
export function AddFacilityDialog({ open, onOpenChange, onProvisioned }: Props) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [success, setSuccess] = useState<SuccessState | null>(null);

  const resetAndClose = () => {
    setName("");
    setEmail("");
    setErrorMessage(null);
    setSuccess(null);
    onOpenChange(false);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isCreating) return;

    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedName || trimmedName.length > MAX_NAME_LENGTH) {
      setErrorMessage(t("adminFacility.errorName", "Enter a facility name."));
      return;
    }
    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setErrorMessage(t("adminFacility.errorEmail", "Enter a valid email address."));
      return;
    }

    setErrorMessage(null);
    setIsCreating(true);
    try {
      const result = await provisionFacility(trimmedName, trimmedEmail);
      if (!result.ok) {
        setErrorMessage(
          result.error === "dev_bypass"
            ? t("adminFacility.errorDevBypass", "Provisioning needs a real signed-in session — turn off Preview Role.")
            : result.error || t("adminFacility.errorGeneric", "Could not create the facility.")
        );
        return;
      }
      setSuccess({
        email: trimmedEmail,
        url: facilityAccessUrl(),
        userReused: !!result.userReused,
        emailFailed: !!result.emailError,
      });
      onProvisioned();
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(next) : resetAndClose())}>
      <DialogContent className="sm:max-w-md">
        {success ? (
          <>
            <DialogHeader>
              <DialogTitle>{t("adminFacility.successTitle", "Facility created")}</DialogTitle>
              <DialogDescription>
                {success.emailFailed
                  ? t("adminFacility.successEmailFailed", "The facility exists, but the sign-in email could not be sent — share this link instead:")
                  : t("adminFacility.successBody", "The sign-in email was sent. You can also share this link with the director:")}
              </DialogDescription>
            </DialogHeader>
            <p className="text-sm text-muted-foreground">
              {success.email}
              {success.userReused
                ? ` — ${t("adminFacility.reusedAccount", "an existing account was reused")}`
                : ""}
            </p>
            <FacilityAccessUrl url={success.url} />
            <DialogFooter>
              <Button type="button" onClick={resetAndClose}>
                {t("adminFacility.close", "Close")}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <DialogHeader>
              <DialogTitle>{t("adminFacility.title", "Add facility with director")}</DialogTitle>
              <DialogDescription>
                {t("adminFacility.subtitle", "Creates the organization and the director's account in one step.")}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-2">
              <Label htmlFor="facility-name">{t("adminFacility.nameLabel", "Facility name")}</Label>
              <Input
                id="facility-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder={t("adminFacility.namePlaceholder", "Sunrise Senior Living")}
                maxLength={MAX_NAME_LENGTH}
                disabled={isCreating}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="director-email">{t("adminFacility.emailLabel", "Director email")}</Label>
              <Input
                id="director-email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder={t("adminFacility.emailPlaceholder", "director@example.com")}
                disabled={isCreating}
              />
            </div>

            {errorMessage && (
              <p className="text-sm text-danger" role="alert">
                {errorMessage}
              </p>
            )}

            <DialogFooter>
              <Button type="button" variant="ghost" onClick={resetAndClose} disabled={isCreating}>
                {t("adminFacility.cancel", "Cancel")}
              </Button>
              <Button type="submit" disabled={isCreating}>
                {isCreating && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {isCreating
                  ? t("adminFacility.creating", "Creating…")
                  : t("adminFacility.submit", "Create facility")}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
