export function effectiveOfficeRules(office, branch) {
  if (!office) return null;
  const fields = ['timeZone', 'workingDays', 'workDayStart', 'workDayEnd', 'annualLeaveDays', 'sickLeaveDays'];
  const rules = { ...office };
  for (const field of fields) {
    const override = branch?.[field];
    const hasOverride = field === 'workingDays' ? Array.isArray(override) && override.length > 0 : override !== null && override !== undefined;
    if (hasOverride) rules[field] = override;
  }
  rules.workingDays = (rules.workingDays ?? []).map(Number);
  rules.annualLeaveDays = Number(rules.annualLeaveDays);
  rules.sickLeaveDays = Number(rules.sickLeaveDays);
  return rules;
}
