import managerService from "./managerCoreService";
import PAGINATION from "../constants/pagination";

export async function loadFacilityUnits(facilityId) {
  const all = [];
  for (let pageNumber = 1; ; pageNumber++) {
    const result = await managerService.getUnits(facilityId, {
      pageNumber,
      pageSize: PAGINATION.MAX_PAGE_SIZE,
    });
    const rows = result?.items ?? [];
    if (!rows.length || all.some((u) => u.id === rows[0].id)) break;
    all.push(...rows);
    if (all.length >= (result.totalCount ?? all.length)) break;
  }
  return all;
}
