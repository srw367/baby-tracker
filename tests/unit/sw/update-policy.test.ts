import { describe, it, expect } from 'vitest';
import { decideUpdate } from '../../../src/sw/update-policy';

type In = Parameters<typeof decideUpdate>[0];
const base: In = {
  phase: 'running',
  waiting: true,
  hadController: true,
  screen: 'main',
  formDirty: false,
  writePending: false,
  userAsked: false,
  recentAutoApply: false,
};
const d = (o: Partial<In>) => decideUpdate({ ...base, ...o });

describe('F-04.U1 decideUpdate (design 6.2 table)', () => {
  it('F-04.U1 nothing waiting -> none, in any phase', () => {
    expect(d({ waiting: false })).toBe('none');
    expect(d({ waiting: false, phase: 'boot' })).toBe('none');
    expect(d({ waiting: false, userAsked: true })).toBe('none');
  });
  it('F-04.U1 first install (no controller at load) -> none', () => {
    expect(d({ hadController: false })).toBe('none');
    expect(d({ hadController: false, phase: 'boot' })).toBe('none');
    expect(d({ hadController: false, userAsked: true })).toBe('none');
  });
  it('F-04.U1 cold start with a waiting worker -> apply', () => {
    expect(d({ phase: 'boot' })).toBe('apply');
  });
  it('F-04.U1 cold start right after an auto-apply -> offer (loop guard)', () => {
    expect(d({ phase: 'boot', recentAutoApply: true })).toBe('offer');
  });
  it('F-04.U1 running, main screen, clean, user tapped Reload -> apply', () => {
    expect(d({ userAsked: true })).toBe('apply');
  });
  it('F-04.U1 running, main screen, user did not ask -> offer (banner)', () => {
    expect(d({})).toBe('offer');
  });
  it('F-04.U1 running on an entry form -> none, even when the user asked', () => {
    expect(d({ screen: 'form' })).toBe('none');
    expect(d({ screen: 'form', userAsked: true })).toBe('none');
    expect(d({ screen: 'form', formDirty: true, userAsked: true })).toBe('none');
  });
  it('F-04.U1 running, dirty form flag, user asked -> offer, not apply (guard)', () => {
    expect(d({ formDirty: true, userAsked: true })).toBe('offer');
  });
  it('F-04.U1 while running, no combination without userAsked gives apply (never applied mid-use)', () => {
    for (const screen of ['main', 'form'] as const)
      for (const formDirty of [true, false])
        for (const recentAutoApply of [true, false])
          expect(d({ screen, formDirty, recentAutoApply, userAsked: false })).not.toBe('apply');
  });
});
