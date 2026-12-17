const englishNames = { BASIC: "Basic", ADVANCED: "Advanced", PREMIUM: "Premium" };

export function insurancePlans(rows) {
  if (!Array.isArray(rows) || !rows.length || rows.some(p =>
    !p?.code || !p.label || !Number.isFinite(p.monthlyFee) || p.monthlyFee < 0 ||
    !Number.isFinite(p.coverCap) || p.coverCap <= 0
  )) throw new Error("Invalid insurance catalog");
  return rows.map(({ code, label, monthlyFee, coverCap }) => ({
    code, vi: label, en: englishNames[code] ?? label, fee: monthlyFee, limit: coverCap,
  })).sort((a, b) => a.limit - b.limit);
}

export function coverageOptions(declaredValue, code, plans) {
  const value = Number(declaredValue);
  const eligible = plans.filter(plan => value <= plan.limit);
  return {
    selected: eligible.find(plan => plan.code === code),
    recommended: value > 0 ? eligible[0] : undefined,
    maximum: plans.at(-1)?.limit ?? 0,
  };
}
