import type { ImportPlan } from '../db/repo';

/** „+5 neu, 12 geändert, 2 entfernt, Lernstand bleibt erhalten“ */
export function importSummary(plan: ImportPlan): string {
  const parts = [`+${plan.added} neu`, `${plan.changed} geändert`, `${plan.removed} entfernt`];
  if (plan.changed + plan.removed === 0 && plan.added === 0) parts.splice(0, 3, 'keine Änderungen');
  return `${parts.join(', ')}, Lernstand bleibt erhalten`;
}
