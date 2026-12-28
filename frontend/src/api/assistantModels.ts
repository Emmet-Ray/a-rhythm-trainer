import { queryOptions } from "@tanstack/react-query";

const url = "/api/assistant/models";
export const modelServices = [
  { id: "deepseek", name: "DeepSeek" },
  { id: "openai-codex", name: "ChatGPT" },
] as const;
export type ModelService = typeof modelServices[number];
export type AssistantModel = { id: string; name: string; supportsImages: boolean };
type ModelOptions = {
  models: AssistantModel[];
  providers: Partial<Record<ModelService["id"], "ready" | "error">>;
  deepSeekKeySource: "file" | "environment" | null;
};

export async function fetchAssistantModels(refresh = false): Promise<ModelOptions> {
  const response = await fetch(refresh ? url + "?refresh=true" : url);
  if (!response.ok) throw new Error("无法读取模型配置");
  return response.json();
}

export const assistantModels = queryOptions({
  queryKey: ["assistant-models"],
  // 助手和设置页共享目录，组件短暂卸载时让查询继续，重新挂载可复用同一请求。
  queryFn: () => fetchAssistantModels(),
  staleTime: Infinity,
});

export async function saveDeepSeekKey(apiKey: string | null): Promise<ModelOptions> {
  const response = await fetch(url + "/deepseek", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ apiKey }),
  });
  if (response.status === 422) throw new Error("请检查 API Key 的格式。");
  if (response.status === 503) throw new Error("保存失败，请检查 .env 文件的编码和读写权限。");
  if (!response.ok) throw new Error("保存失败，请检查后端配置。");
  return response.json();
}
