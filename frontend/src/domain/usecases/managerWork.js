export const isUnassigned = item => !item.assignee?.trim();
export const workTypes = ["check_in", "check_out", "inspection", "support", "maintenance", "other"];
export const workStates = ["open", "in_progress", "overdue"];
export const localDay = time => new Date(time).toLocaleDateString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" });

export function workForDay(schedule, now, day = localDay(now)) {
  if (!schedule?.workItems) return null;
  const today = localDay(now);
  return schedule.workItems.filter(item => {
    const date = localDay(item.dueAt);
    return date === day || (day === today && date < today);
  }).map(item => ({
    ...item,
    state: Date.parse(item.dueAt) < now ? "overdue" : item.status === "in_progress" ? "in_progress" : "open",
  })).sort((a, b) => Number(!!b.urgent) - Number(!!a.urgent) || Date.parse(a.dueAt) - Date.parse(b.dueAt));
}

export function workDeadline(day, closing, now) {
  const at = date => date + "T" + closing.slice(0, 5) + ":00+07:00";
  return Date.parse(at(day)) < now ? at(localDay(now + 86400000)) : at(day);
}
