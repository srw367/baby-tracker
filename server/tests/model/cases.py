"""Hand-written histories: the findings of the reviews. Prints the faults and what the parent ends up with."""
from model import World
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
if __name__ == '__main__':
    for k, ops in CASES.items():
        for opt in ((), ('ids', 'keepseen', 'late', 'list')):
            w = World(opt)
            for o in ops: w.do(o)
            bad = w.end(); last = {v['id']: v['rec'] for v in w.V}; e = last.get('e1', {})
            print(f"{k:45} {'cured' if opt else 'text ':5} {bad or 'ok'}  dose={e.get('d')} comment={e.get('c')} running={e.get('r')} deleted={e.get('x')} zone={[p['rows']['s-zone']['d'] for p in w.P]}")
