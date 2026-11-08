import type { AdminApiKey } from "@portfolio/shared";
import { useImperativeAlertDialog } from "@astryxdesign/core/AlertDialog";
import { Button } from "@astryxdesign/core/Button";
import { Code } from "@astryxdesign/core/Code";
import { pixel, proportional, type TableColumn } from "@astryxdesign/core/Table";
import { Text } from "@astryxdesign/core/Text";
import { useToast } from "@astryxdesign/core/Toast";
import { VStack } from "@astryxdesign/core/VStack";
import { PlusIcon } from "@heroicons/react/24/outline";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { DataTable } from "@/components/common/DataTable";
import { StatusLabel } from "@/components/common/StatusLabel";
import { Page } from "@/components/layout/Page";
import { PageHeader } from "@/components/layout/PageHeader";
import { formatDate, formatDateTime } from "@/lib/format";
import { ApiKeyExpiryBanner } from "./ApiKeyExpiryBanner";
import { useApiKeys, useCreateApiKey, useRevokeApiKey } from "./api";
import { CreateApiKeyDialog } from "./CreateApiKeyDialog";
import { apiKeyStatus, apiKeyVariant } from "./status";

type Row = AdminApiKey & Record<string, unknown>;

export function ApiKeysPage() {
  const { t } = useTranslation();
  const toast = useToast();
  const confirm = useImperativeAlertDialog();
  const list = useApiKeys();
  const create = useCreateApiKey();
  const revoke = useRevokeApiKey();
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  const handleRevoke = (key: AdminApiKey) =>
    confirm.show({
      title: t("apiKeys.revokeTitle"),
      description: `${t("apiKeys.revokeDescription", { name: key.name })} ${t("common.cannotBeUndone")}`,
      actionLabel: t("apiKeys.revoke"),
      onAction: () => {
        confirm.hide();
        revoke.mutate(key.id, {
          onSuccess: () => toast({ body: t("apiKeys.toastRevoked") }),
          onError: (err) =>
            toast({ body: t("common.saveFailed", { message: err.message }), type: "error" }),
        });
      },
    });

  const columns: TableColumn<Row>[] = [
    {
      key: "name",
      header: t("apiKeys.columns.name"),
      width: proportional(2),
      renderCell: (k) => (
        <VStack gap={1}>
          <Text weight="medium">{k.name}</Text>
          <Code>{`${k.prefix}…`}</Code>
        </VStack>
      ),
    },
    {
      key: "status",
      header: t("apiKeys.columns.status"),
      width: pixel(150),
      renderCell: (k) => {
        const status = apiKeyStatus(k);
        return (
          <StatusLabel variant={apiKeyVariant[status]} label={t(`apiKeys.status.${status}`)} />
        );
      },
    },
    {
      key: "expiresAt",
      header: t("apiKeys.columns.expires"),
      width: pixel(140),
      renderCell: (k) => formatDate(k.expiresAt),
    },
    {
      key: "lastUsedAt",
      header: t("apiKeys.columns.lastUsed"),
      width: pixel(170),
      renderCell: (k) => (k.lastUsedAt ? formatDateTime(k.lastUsedAt) : t("apiKeys.never")),
    },
    {
      key: "actions",
      header: "",
      width: pixel(110),
      renderCell: (k) =>
        k.revokedAt ? null : (
          <Button
            label={t("apiKeys.revoke")}
            size="sm"
            variant="destructive"
            onClick={() => handleRevoke(k)}
          />
        ),
    },
  ];

  return (
    <Page>
      <PageHeader
        title={t("apiKeys.title")}
        description={t("apiKeys.description")}
        actions={
          <Button
            label={t("apiKeys.newItem")}
            variant="primary"
            icon={<PlusIcon />}
            onClick={() => setIsCreateOpen(true)}
          />
        }
      />
      <ApiKeyExpiryBanner />
      <DataTable
        data={(list.data ?? []) as Row[]}
        columns={columns}
        idKey="id"
        isLoading={list.isPending}
        error={list.error}
        onRetry={() => void list.refetch()}
        emptyTitle={t("apiKeys.emptyTitle")}
        emptyDescription={t("apiKeys.emptyDescription")}
        emptyActions={
          <Button
            label={t("apiKeys.newItem")}
            variant="primary"
            onClick={() => setIsCreateOpen(true)}
          />
        }
      />
      <CreateApiKeyDialog
        isOpen={isCreateOpen}
        onOpenChange={setIsCreateOpen}
        onCreate={async (input) => {
          try {
            const created = await create.mutateAsync(input);
            toast({ body: t("apiKeys.toastCreated") });
            return created;
          } catch (err) {
            toast({
              body: t("common.saveFailed", {
                message: err instanceof Error ? err.message : String(err),
              }),
              type: "error",
            });
            throw err;
          }
        }}
      />
      {confirm.element}
    </Page>
  );
}
