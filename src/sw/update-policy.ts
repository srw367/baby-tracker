// Pure update policy (ADR 0014, design 6.2).
export interface UpdateInput {
  phase: 'boot' | 'running';
  waiting: boolean;
  hadController: boolean;
  screen: 'main' | 'form';
  formDirty: boolean;
  userAsked: boolean;
  recentAutoApply: boolean;
}
export type UpdateAction = 'apply' | 'offer' | 'none';

export function decideUpdate(s: UpdateInput): UpdateAction {
  if (!s.waiting || !s.hadController) return 'none';
  if (s.phase === 'boot') return s.recentAutoApply ? 'offer' : 'apply';
  if (s.screen === 'form') return 'none';
  if (s.userAsked && !s.formDirty) return 'apply';
  return 'offer';
}
