import apiClient from "./apiClient";
const base = "/v1/warehouse-plans";
const data = response => {
  if (!response?.success) throw new Error(response?.message);
  return response.data;
};
export const listWarehouses = () => apiClient.get(base).then(data);
export const getPlan = id => apiClient.get(base + "/" + id).then(data);
export function savePlan(id, revision, zones, publish) {
  const path = base + "/" + id;
  const body = { revision, zones };
  return (publish ? apiClient.post(path + "/publish", body) : apiClient.put(path + "/draft", body)).then(data);
}

export const discardDraft = (id, revision) =>
  apiClient.put(base + "/" + id + "/draft", { revision, zones: [], discardDraft: true }).then(data);

export const archiveUnit = (id, unitId, revision) =>
  apiClient.post(base + "/" + id + "/units/" + unitId + "/archive", { revision }).then(data);
