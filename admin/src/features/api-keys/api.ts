import type { AdminApiKey, ApiKeyCreateInput, CreatedApiKey } from "@portfolio/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { request } from "@/lib/api";

const key = ["admin", "/api-keys"] as const;

export const useApiKeys = () =>
  useQuery({
    queryKey: key,
    queryFn: () => request<{ items: AdminApiKey[] }>("/api-keys").then((r) => r.items),
  });

export const useCreateApiKey = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ApiKeyCreateInput) =>
      request<CreatedApiKey>("/api-keys", { method: "POST", body: input }),
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
  });
};

export const useRevokeApiKey = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => request<void>(`/api-keys/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: key }),
  });
};
