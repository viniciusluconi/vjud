/** generatedRulesSummary says how many rules the AI wrote, how many it replaced and its own summary. */
export function generatedRulesSummary(t, { regras, substituidas, resumo }) {
  const created = regras?.length || 0
  const replaced = substituidas?.length || 0
  return [
    t('viajud.rules.generated', { count: created }, created),
    replaced && t('viajud.rules.replaced', { count: replaced }, replaced),
    resumo
  ]
    .filter(Boolean)
    .join(' ')
}
