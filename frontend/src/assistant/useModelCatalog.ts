import { useQuery } from "@tanstack/react-query";
import { connectionsOptions, type ModelSelection } from "../api/modelConnections";

export function useModelCatalog(session: { model_selection?: ModelSelection | null } | null, preference?: ModelSelection) {
  const { data, isPending, refetch } = useQuery(connectionsOptions);
  const choice = session ? session.model_selection : preference;
  const config = choice && data?.[choice.provider];
  const model = config?.models?.find(item => item.id === choice?.model);
  const available = !!(config?.configured && !config.needs_authorization && model);
  // 已有会话仍显示失效的选择。新对话不能静默改用另一家服务。
  return {
    data, available, selected: session || available ? choice : undefined,
    model, supportsImages: model?.supports_images !== false,
    ready: !!data && Object.values(data).some(service => service.configured),
    loading: isPending, retry: () => void refetch(),
  };
}
