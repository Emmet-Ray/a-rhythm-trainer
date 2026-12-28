import { queryOptions } from "@tanstack/react-query";

const url = "/api/assistant/models";
export const modelServices = [
  { id: "deepseek", name: "DeepSeek" },
  { id: "openai-codex", name: "ChatGPT" },
] as const;
export type ModelService = typeof modelServices[number];
export type AssistantModel = { id: string; name: string; supportsImages: boolean; contextWindow: number | null };
type ModelOptions = {
  models: AssistantModel[];
  providers: Partial<Record<ModelService["id"], string>>;
  deepSeekKeySource: "file" | "environment" | null;
};

export class ModelSettingsError extends Error {
  static readonly unconfirmed = "无法确认配置是否已保存，请刷新页面核对。";
}

// 设置接口和聊天流只识别约定的错误码，未知内容可能包含凭证。
export function modelErrorHint(code: unknown, provider?: ModelService["id"]) {
  switch (code) {
    case "model_auth":
      if (provider === "deepseek") return "API Key 无效，请检查后重新输入。";
      if (provider === "openai-codex") return "Codex 登录已失效，请重新登录并重启后端。";
      return "模型凭证无效，请更新 API Key 或重新登录 Codex。";
    case "codex_refresh_failed": return "Codex 登录信息刷新失败，请重新登录并重启后端。";
    case "model_forbidden": return "当前账号没有访问权限，请检查授权或切换模型。";
    case "model_quota": return "可用额度不足，请检查账户余额或订阅额度。";
    case "model_rate_limit": return "请求过于频繁，请稍后重试。";
    case "model_timeout": return "模型服务响应超时，请稍后重试。";
    case "model_unavailable": return "模型服务暂时不可用，请稍后重试或切换模型。";
    case "model_not_found": return "所选模型不存在，请刷新模型列表后重新选择。";
    case "model_catalog_empty": return "未获取到可用模型，请检查账号权限。";
  }
}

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
  if (response.ok) return response.json();
  if (response.status === 422) throw new ModelSettingsError("请检查 API Key 的格式。");
  const code = (await response.json().catch(() => null))?.detail?.code;
  if (code === "key_write_failed") throw new ModelSettingsError("保存失败，请检查 .env 文件的编码和读写权限。");
  if (response.status === 400) {
    const reason = modelErrorHint(code, "deepseek") ?? "无法验证 API Key，请稍后重试。";
    throw new ModelSettingsError("未保存。" + reason);
  }
  if (response.status === 403) throw new ModelSettingsError("请求被拒绝，请检查后端允许的访问来源。");
  throw new ModelSettingsError(ModelSettingsError.unconfirmed);
}
