import { queryOptions } from "@tanstack/react-query";

export type ModelSelection = { provider: string; model: string };
export type Connection = {
  name: string;
  auth: "api_key" | "oauth";
  configured: boolean;
  models: { id: string; name: string; supports_images?: boolean | null }[];
  needs_authorization?: boolean;
  account?: string;
  usage_url?: string;
};
export type Connections = Record<string, Connection>;

async function request(path: string, method: string, body?: unknown, signal?: AbortSignal) {
  const response = await fetch(`/api/model-connections${path}`, {
    method, cache: "no-store", headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(65_000)]) : AbortSignal.timeout(65_000),
  });
  const value = await response.json();
  if (!response.ok) throw new Error(typeof value.detail === "string" ? value.detail : "模型服务请求失败");
  return value;
}

function parseConnections(value: unknown): Connections {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("模型服务配置格式异常");
  for (const service of Object.values(value)) {
    if (!service || typeof service.name !== "string" || !["api_key", "oauth"].includes(service.auth)
      || typeof service.configured !== "boolean" || !Array.isArray(service.models)
      || service.models.some((item: Connection["models"][number]) => !item || typeof item.id !== "string" || typeof item.name !== "string"))
      throw new Error("模型服务配置格式异常");
  }
  return value as Connections;
}

export const connectionsOptions = queryOptions({
  queryKey: ["model-connections"],
  staleTime: Infinity,
  queryFn: async ({ signal }) => parseConnections(await request("", "GET", undefined, signal)),
});

export async function refreshModels(provider: string): Promise<Connections> {
  return parseConnections(await request(`/${encodeURIComponent(provider)}/models`, "POST"));
}

export async function saveApiKey(provider: string, key: string): Promise<Connections> {
  return parseConnections(await request(`/${encodeURIComponent(provider)}/key`, "PUT", { key }));
}

export async function removeApiKey(provider: string): Promise<Connections> {
  return parseConnections(await request(`/${encodeURIComponent(provider)}/key`, "DELETE"));
}

export async function authorize(provider: string): Promise<string> {
  const { url } = await request(`/${encodeURIComponent(provider)}/authorize`, "POST");
  return url;
}

export async function disconnect(provider: string): Promise<{ connections: Connections; message: string }> {
  const { connections, message } = await request(`/${encodeURIComponent(provider)}/authorization`, "DELETE");
  return { connections: parseConnections(connections), message };
}
