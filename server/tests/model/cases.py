"""Hand-written histories: the findings of the reviews. Prints the faults and what the parent ends up with."""
import sys
from model import RULES, World
c = [('conn', 0), ('conn', 1)]; S = lambda p: ('sync', p); n = [('new', 0, 0)]; both = c + n + [S(0), S(1)]
lost = lambda p: [('req', p, 0), ('srv', -1), ('rep', -1, True), ('tmo', p)]
CASES = {
 '1 lost reply, notice': both + [('dose', 1, 0, 3), S(1), ('com', 0, 0, 2)] + lost(0),
 '2 stop there, comment and delete here': c + [('new', 0, 1), S(0), S(1), ('stop', 1, 0), S(1), ('com', 0, 0, 2), ('del', 0, 0)],
 '3 undo after a lost reply': both + [('dose', 0, 0, 3)] + lost(0) + [S(1), ('com', 1, 0, 2), S(1), ('undo', 0)],
 '4 phone restored, caught up, delete': c + n + [S(0), ('psnap', 0), ('dose', 0, 0, 1), ('dose', 0, 0, 2), ('dose', 0, 0, 3), S(0), S(1), ('prest', 0), S(0), ('del', 0, 0)],
 '5 phone restored, edited twice': c + n + [S(0), ('psnap', 0), ('dose', 0, 0, 3), S(0), S(1), ('prest', 0), ('com', 0, 0, 1), ('com', 0, 0, 2)],
 '5b the same, but 3 tries offline first': c + n + [S(0), ('psnap', 0), ('dose', 0, 0, 3), S(0), S(1), ('prest', 0), ('com', 0, 0, 1), ('com', 0, 0, 2), ('off', 0, 3)],
 '6a server restored, delete': both + [('snap',), ('del', 0, 0), S(0), ('srest',), ('com', 1, 0, 2), S(1), ('new', 0, 0)],
 '6b server restored, dose': both + [('snap',), ('dose', 0, 0, 3), S(0), ('srest',), ('com', 1, 0, 2), S(1), ('new', 0, 0)],
 '7 damaged row, old backup': c + n + [S(0), ('file', 0), ('dose', 0, 0, 3), S(0), S(1), ('dmg', 0, 0), ('imp', 0, 0)],
 '9 home zone': c + [('zone', 0, 2)],
 '12 as 6a, phone connected again': both + [('snap',), ('del', 0, 0), S(0), ('srest',), ('com', 1, 0, 2), S(1), ('conn', 0)],
 '12b as 6b, phone connected again': both + [('snap',), ('dose', 0, 0, 3), S(0), ('srest',), ('com', 1, 0, 2), S(1), ('conn', 0)],
 '14 server restored twice': c + n + [('snap',), S(0), S(1), ('dose', 0, 0, 3), S(0), ('srest',), S(1), ('srest',), S(1)],
 '13 first try arrives late, then a correction': c + n + [('req', 0, 0), ('tmo', 0), ('req', 0, 0), ('srv', 1), ('rep', 0, True), ('tmo', 0), ('srv', 0), ('dose', 0, 0, 3)],
}
# Issue #245. Each: the rules to switch off, and a history that then ends in a fault. With all rules it ends without one.
overtaken = lambda then: [('req', 0, 0), ('req', 0, 1), then, ('srv', 1), ('rep', -1, True), ('srv', 0), ('rep', -1, False)]
CASES_245 = {
 'f1 undo while the change is on its way': (('newest', 'phone'), both + [('dose', 0, 0, 1)] + overtaken(('undo', 0))),
 'f1 the same, and connected again': (('phone',), both + [('dose', 0, 0, 1)] + lost(0) + [('undo', 0), ('conn', 0)]),
 'f2 stop while the start is on its way': (('newest',), c + [('new', 0, 1)] + overtaken(('stop', 0, 0))),
 'f2 undo of a stop, the other parent edited too': (('top',), c + [('new', 0, 1), S(0), S(1), ('com', 1, 0, 2), S(1), ('stop', 0, 0)] + lost(0) + [('undo', 0)]),
 'f3 unrelated server, synced entry': (('beat',), both + [('other', 0, 1)]),
 'f3 unrelated server, unsent edit': (('base', 'apart'), both + [('other', 0, 1), ('com', 0, 0, 1)]),
 'f3 an older copy restored, then a newer one': (('base',), both + [('snap',), ('com', 0, 0, 1), S(0), ('snap',), ('sback',), ('com', 1, 0, 2), S(1),
     ('com', 1, 0, 3), ('srest',)]),
 'f4 server restored twice': (('beat',), both + [('snap',), ('com', 0, 0, 1), S(0), ('srest',), ('com', 1, 0, 2), S(1), ('srest',)]),
 'f4 new server id after its clock ran ahead': (('beat',), c + [('snap',), ('skew', 1)] + n + [S(0), S(1), ('skew', 0), ('com', 0, 0, 1), ('newid',)]),
 'f4 the same rev given out by both servers': (('apart',), c + [('skew', 1)] + n + [S(0), S(1), ('snap',), ('skew', 0), ('com', 0, 0, 1), S(0),
     ('newid',), ('conn', 1), ('com', 1, 0, 2), S(1), ('com', 0, 0, 3)]),
 # Found by the long run of these rules. C: a real fault, cured by `oneid`.
 'C the old id back after a new one: they differ': (('oneid',), both + [('snap', 0), ('skew', 1), ('del', 1, 2), ('dose', 0, 0, 1), S(0), S(1), ('skew', 0),
     ('newid', 0), ('srest', 0)]),
 'C the same, an edit replaced silently': (('oneid',), c + [('new', 0, 1), S(0), S(1), ('snap', 0), ('stop', 1, 0), ('skew', 1), ('com', 0, 0, 2), S(0), S(1),
     ('skew', 0), ('com', 0, 0, 1), ('newid', 0), ('srest', 0), ('dose', 1, 2, 2)]),
 # A and B: the model was wrong, not the rules, so there is nothing to switch off.
 'A1 undone and deleted, connected again': ((), [('new', 0, 1), ('conn', 0), ('req', 0, 1), ('dose', 0, 2, 2), ('conn', 0), ('dose', 0, 0, 0), ('del', 0, 2), ('req', 0, 0)]),
 'A1 the same, the first try was stored': ((), [('conn', 0)] + n + lost(0) + [('dose', 0, 0, 1), ('dose', 0, 0, 0), ('del', 0, 0), ('conn', 0), ('req', 0, 0), ('srv', 0)]),
 'A1 deleted here, other values there': ((), c + n + [('file', 0), ('imp', 1, 0), ('req', 1, 1), ('com', 0, 0, 1), ('del', 0, 0), ('req', 0, 1)]),
 'A2 a request from before connecting again': ((), [('conn', 0), ('new', 0, 1), S(0), ('dose', 0, 1, 3), ('req', 0, 1), ('com', 0, 0, 1), ('conn', 0), ('req', 0, 1), ('srv', 1)]),
 'B1 import deletes a running timer': ((), c + [('new', 0, 1), S(0), ('one', 0, 2), ('file', 0), S(1), ('wipe', 0), ('imp', 1, 0)]),
 'B2 the same, before connecting': ((), [('new', 0, 1), ('file', 0), ('one', 0, 0), ('imp', 1, 0), ('file', 0), ('wipe', 0), ('imp', 1, 0)]),
}
def play(name, ops, off):
    w = World([r for r in RULES if r not in off], tabs=True)
    for o in ops: w.do(o)
    bad = w.end(); e = {v['id']: v['rec'] for v in w.V}.get('e1', {})
    print(f"{name:48} {'without ' + ' '.join(off) if off else 'all rules':21} {' '.join(bad) or 'ok':12} dose={e.get('d')} comment={e.get('c')} running={e.get('r')} deleted={e.get('x')} zone={[p['rows']['s-zone']['d'] for p in w.P]}")
    return bad
if __name__ == '__main__':
    wrong = []
    for k, ops in CASES.items():
        play(k, ops, ('ids', 'keepseen', 'late', 'list'))
        if play(k, ops, ()): wrong.append(k)
    for k, (off, ops) in CASES_245.items():
        if (off and not play(k, ops, off)) or play(k, ops, ()): wrong.append(k)
    print('not as expected:', wrong or 'none'); sys.exit(1 if wrong else 0)
