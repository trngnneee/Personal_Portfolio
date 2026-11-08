import {
  API_KEY_TTL_DAYS,
  apiKeyCreateSchema,
  type ApiKeyCreateInput,
  type CreatedApiKey,
} from "@portfolio/shared";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { DateInput } from "@astryxdesign/core/DateInput";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { HStack } from "@astryxdesign/core/HStack";
import { Selector } from "@astryxdesign/core/Selector";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useToast } from "@astryxdesign/core/Toast";
import { ClipboardDocumentIcon } from "@heroicons/react/24/outline";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { DialogFrame } from "@/components/common/DialogFrame";
import { formatDateTime } from "@/lib/format";
import { fieldErrors, statusFor } from "@/lib/validation";
import { endOfLocalDay, localDate } from "./status";

const CUSTOM = "custom";

interface Props {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onCreate: (input: ApiKeyCreateInput) => Promise<CreatedApiKey>;
}

function CreateApiKeyDialogBody({ onOpenChange, onCreate }: Props) {
  const { t } = useTranslation();
  const toast = useToast();
  const [name, setName] = useState("");
  const [expiry, setExpiry] = useState<string>("90");
  const [customDate, setCustomDate] = useState<string | undefined>(undefined);
  const [showErrors, setShowErrors] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  // The secret lives only in this dialog's state: closing it drops the last copy.
  const [created, setCreated] = useState<CreatedApiKey | null>(null);

  const values =
    expiry === CUSTOM
      ? { name: name.trim(), expiresAt: customDate ? endOfLocalDay(customDate) : undefined }
      : { name: name.trim(), expiresInDays: Number(expiry) };
  const result = apiKeyCreateSchema.safeParse(values);
  const errors = fieldErrors(result, t);

  const handleCreate = async () => {
    if (!result.success) {
      setShowErrors(true);
      return;
    }
    setIsSaving(true);
    try {
      setCreated(await onCreate(result.data));
    } catch {
      // The page already toasted the error; keep the form open.
    } finally {
      setIsSaving(false);
    }
  };

  const copy = (text: string) =>
    void navigator.clipboard.writeText(text).then(
      () => toast({ body: t("common.toastCopied") }),
      () => toast({ body: t("apiKeys.copyFailed"), type: "error" }),
    );

  if (created) {
    return (
      <DialogFrame
        header={
          <DialogHeader
            title={t("apiKeys.createdTitle")}
            subtitle={created.key.name}
            onOpenChange={onOpenChange}
          />
        }
        footer={
          <HStack gap={2} hAlign="end">
            <Button
              label={t("apiKeys.done")}
              variant="primary"
              onClick={() => onOpenChange(false)}
            />
          </HStack>
        }
      >
        <FormLayout>
          <Banner
            status="warning"
            collapsible={false}
            title={t("apiKeys.copyNowTitle")}
            description={t("apiKeys.copyNowDescription", {
              date: formatDateTime(created.key.expiresAt),
            })}
          />
          <TextInput label={t("apiKeys.secret")} value={created.token} isReadOnly />
          <HStack>
            <Button
              label={t("apiKeys.copy")}
              icon={<ClipboardDocumentIcon />}
              onClick={() => copy(created.token)}
            />
          </HStack>
        </FormLayout>
      </DialogFrame>
    );
  }

  return (
    <DialogFrame
      header={
        <DialogHeader
          title={t("apiKeys.form.title")}
          subtitle={t("apiKeys.form.subtitle")}
          onOpenChange={onOpenChange}
        />
      }
      footer={
        <HStack gap={2} hAlign="end">
          <Button label={t("common.cancel")} variant="ghost" onClick={() => onOpenChange(false)} />
          <Button
            label={t("apiKeys.form.submit")}
            variant="primary"
            isLoading={isSaving}
            onClick={() => void handleCreate()}
          />
        </HStack>
      }
    >
      <FormLayout>
        <TextInput
          label={t("apiKeys.form.name")}
          description={t("apiKeys.form.nameDescription")}
          value={name}
          onChange={setName}
          isRequired
          status={statusFor(showErrors, errors.name)}
        />
        <Selector
          label={t("apiKeys.form.expiry")}
          options={[
            ...API_KEY_TTL_DAYS.map((d) => ({ value: String(d), label: t(`apiKeys.ttl.${d}`) })),
            { value: CUSTOM, label: t("apiKeys.ttl.custom") },
          ]}
          value={expiry}
          onChange={setExpiry}
          isRequired
        />
        {expiry === CUSTOM && (
          <DateInput
            label={t("apiKeys.form.expiresOn")}
            description={t("apiKeys.form.expiresOnDescription")}
            value={customDate as never}
            onChange={(v) => setCustomDate(v)}
            min={localDate(1) as never}
            max={localDate(365) as never}
            isRequired
            status={statusFor(showErrors, errors.expiresAt ?? errors.expiresInDays)}
          />
        )}
      </FormLayout>
    </DialogFrame>
  );
}

/** Remounts on every open: a fresh form, and no secret left over from last time. */
export function CreateApiKeyDialog(props: Props) {
  return (
    <Dialog isOpen={props.isOpen} onOpenChange={props.onOpenChange} purpose="form" width={480}>
      {props.isOpen && <CreateApiKeyDialogBody {...props} />}
    </Dialog>
  );
}
