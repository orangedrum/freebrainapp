import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Copy, Check } from "lucide-react";
import { Button } from "@/components/ui/button";

interface Props {
  /** Absolute facility URL, e.g. https://host/pro/account */
  url: string;
  /** Compact single-row variant for organization list rows. */
  compact?: boolean;
}

const COPY_RESET_MS = 2000;

/**
 * FacilityAccessUrl — the copyable access URL a platform admin hands to a
 * facility director (plan 2.7). Rendered in the provision-facility modal
 * success state and on every Organizations panel row.
 */
export function FacilityAccessUrl({ url, compact = false }: Props) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), COPY_RESET_MS);
    } catch (err) {
      console.warn("[FB-DEBUG] FacilityAccessUrl copy failed:", err);
    }
  };

  return (
    <div className={`flex items-center gap-2 ${compact ? "" : "rounded-lg border border-border/50 bg-muted/40 p-3"}`}>
      <div className="min-w-0 flex-1">
        {!compact && (
          <p className="mb-1 text-xs font-medium text-muted-foreground">
            {t("adminFacility.accessUrl", "Access URL")}
          </p>
        )}
        <p className="truncate font-mono text-xs text-foreground" title={url}>
          {url}
        </p>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={handleCopy}
        aria-label={t("adminFacility.copyUrl", "Copy link")}
        title={copied ? t("adminFacility.copied", "Copied!") : t("adminFacility.copyUrl", "Copy link")}
      >
        {copied ? (
          <Check className="h-4 w-4 text-success" />
        ) : (
          <Copy className="h-4 w-4" />
        )}
      </Button>
    </div>
  );
}
