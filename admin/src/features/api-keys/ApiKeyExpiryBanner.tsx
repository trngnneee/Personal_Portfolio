import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { useTranslation } from "react-i18next";
import { ROUTES } from "@/config/app";
import { useApiKeys } from "./api";
import { apiKeyStatus, EXPIRY_WARNING_DAYS } from "./status";

/** Warns when a usable key expires within a week. Renders nothing otherwise. */
export function ApiKeyExpiryBanner({ hasLink }: { hasLink?: boolean }) {
  const { t } = useTranslation();
  const { data } = useApiKeys();
  const expiring = (data ?? []).filter((k) => apiKeyStatus(k) === "expiringSoon");
  if (expiring.length === 0) return null;
  return (
    <Banner
      status="warning"
      collapsible={false}
      title={t("apiKeys.expiringTitle", { count: expiring.length, days: EXPIRY_WARNING_DAYS })}
      description={expiring.map((k) => k.name).join(", ")}
      endContent={
        hasLink ? <Button label={t("apiKeys.manage")} size="sm" href={ROUTES.apiKeys} /> : undefined
      }
    />
  );
}
