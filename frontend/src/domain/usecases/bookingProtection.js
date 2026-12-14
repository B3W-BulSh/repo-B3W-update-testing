export const plans = [
  {code: "BASIC", vi: "Cơ bản", en: "Basic", fee: 0, limit: 100_000},
  {code: "ADVANCED", vi: "Nâng cao", en: "Advanced", fee: 2_000, limit: 500_000},
  {code: "PREMIUM", vi: "Cao cấp", en: "Premium", fee: 5_000, limit: 1_000_000},
];

export function coverageOptions(declaredValue, code) {
  const value = Number(declaredValue);
  const eligible = plans.filter(plan => value <= plan.limit);
  return {
    selected: eligible.find(plan => plan.code === code),
    recommended: value > 0 ? eligible[0] : undefined,
    maximum: plans[plans.length - 1].limit,
  };
}
