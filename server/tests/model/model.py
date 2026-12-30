"""Random histories of two phones and one server against the end conditions of section 13. See README.md."""
import random, sys, copy, collections, time
from decide import decide, equal, dele, same_values
BATCH = 3; PAGE = 3
AHEAD = 100_000     # how far the server's clock runs ahead while 'skew' is on
APART = 1 << 40     # rule 'apart': joining another server takes this off every rev, so that it is below all that a server gives out
LOCAL = ('q', 'dirty', 'rev', 'dflt', 'imp')    # what a row has and a record doesn't
RULES = {
    'ids': 'request ids instead of requestNo', 'keepseen': 'connecting again keeps since and seen',
    'late': 'a result for a changed row sets rev only if the row is unsent and rev rises', 'list': 'offer rule 3b lists every copy the server never had',
    'newest': 'new-number counts only as the answer to the newest request', 'top': 'row 6 also when the newest version is this number\'s own and live',
    'phone': 'rows 8 and 9 look for versions of this phone, not only of this number', 'base': 'a base the server does not have proves nothing',
    'beat': 'an offer that replaces a version lists it', 'apart': 'joining another server moves the phone\'s revs to numbers that no server gives out',
    'oneid': 'a restore gives a new server id unless the backup has the id of the file it replaces'}
default = lambda r: r['rev'] is None and r['q'] == 1 and r.get('dflt')
table = lambda i: 'e' if i[0] == 'e' else 's'

class World:
    def __init__(s, opt=(), tabs=False):
        s.opt = set(opt); s.tabs = tabs; s.t = 100; s.tok = 0; s.nid = 0; s.uid = 0
        s.V = []; s.ctr = 0; s.nums = {}; s.snap = None; s.prev = None; s.up = []; s.down = []
        s.sid = 0; s.skew = 0; s.ahead = False; s.others = 0; s.frac = 0
        s.edits = {}; s.gone = set(); s.told = set(); s.bad = set(); s.dmg = set(); s.rows = collections.Counter()
        s.real = set()                          # phones with a real reason for a new number: restored, connected again, server replaced
        s.P = [s.phone(0), s.phone(1)]; s.files = [None, None]; s.psnap = [None, None]
    def id(s): s.uid += 1; return s.uid
    def now(s): s.t += 1; return s.t
    def token(s, i, isdel=False): s.tok += 1; s.edits[s.tok] = (i, isdel); return frozenset([s.tok])
    def dels(s, p): return frozenset(t for t in p if s.edits[t][1])
    def phone(s, name):
        z = dict(d=0, u=0, p=frozenset(), q=1, dirty=1, rev=None, dflt=1)
        return dict(name=name, rows={'s-zone': z}, conn=False, stop=False, sid=None, no=None, req=0, ids=[], since=0, seen=0, offer=None, out={}, slot=None)
    # ---------------------------------------------------------------- the parent
    def pick(s, p, n, live=True):
        l = sorted(i for i, r in s.P[p]['rows'].items() if table(i) == 'e' and not r.get('bad') and not (live and r['x']))
        return l[n % len(l)] if l else None
    def write(s, p, i, isdel=False, slot=True, **ch):
        ph = s.P[p]; old = ph['rows'][i]; new = dict(old, **ch)
        new.update(u=s.now(), p=old['p'] | s.token(i, isdel), q=old['q'] + 1, dirty=1); ph['rows'][i] = new
        ph['slot'] = (i, new['q'], old, isdel) if slot else None
    def do(s, op):
        k, a = op[0], op[1:]; p = a[0] if a and k not in ('srv', 'rep') else 0; ph = s.P[p]
        if k == 'new':
            s.nid += 1; i = 'e%d' % s.nid
            ph['rows'][i] = dict(d=0, c=0, r=a[1], x=0, u=s.now(), p=s.token(i), q=1, dirty=1, rev=None); ph['slot'] = (i, 1, None, False)
        elif k in ('dose', 'com', 'stop', 'del', 'one'):
            i = s.pick(p, a[1])
            if not i: return
            r = ph['rows'][i]
            if k == 'dose' and r['d'] != a[2]: s.write(p, i, d=a[2])
            if k == 'com' and r['c'] != a[2]: s.write(p, i, c=a[2])
            if k == 'stop' and r['r']: s.write(p, i, r=0)
            if k == 'del': s.write(p, i, True, x=1)
            if k == 'one':                      # Keep only one: the deletion and its pair: record in one transaction
                s.write(p, i, True, slot=False, x=1); j = 'pair:' + i
                ph['rows'].setdefault(j, dict(d=1, u=s.now(), p=s.token(j), q=1, dirty=1, rev=None))
        elif k == 'zone':
            if not ph['rows']['s-zone'].get('bad'): s.write(p, 's-zone', slot=False, d=a[1])
        elif k == 'undo':                       # Undo of a delete is a new entry, so it is not modelled
            sl, ph['slot'] = ph['slot'], None
            if sl and not sl[3]:
                r = ph['rows'].get(sl[0])
                if r and not r.get('bad') and r['q'] == sl[1]:
                    if sl[2] is None: s.write(p, sl[0], True, slot=False, x=1)
                    else: s.write(p, sl[0], slot=False, **{f: sl[2][f] for f in ('d', 'c', 'r')})
        elif k == 'conn': s.connect(p)
        elif k == 'req': s.request(p, a[1] if s.tabs else 0)
        elif k == 'off':                        # n tries that never reach the server
            for _ in range(a[1]):
                ph['out'] = {}
                if s.request(p, 0): s.up.pop()
            ph['out'] = {}
        elif k == 'srv' and s.up: s.serve(s.up.pop(a[0] % len(s.up)))
        elif k == 'rep' and s.down:
            r = s.down.pop(a[0] % len(s.down))
            if not a[1]: s.apply(r)
        elif k == 'tmo': ph['out'] = {}
        elif k == 'sync': s.quiet(p)
        elif k == 'skew': s.skew = AHEAD * a[0]; s.ahead = s.ahead or a[0] == 1
        elif k == 'snap': s.prev = s.snap; s.snap = copy.deepcopy((s.V, s.nums, s.sid, s.frac))
        elif k == 'srest': s.restore(s.snap, True)
        elif k == 'sback': s.restore(s.prev, True)      # the copy before the last one
        elif k == 'newid': s.restore(s.snap, False)     # the old file can't be read
        elif k == 'other': s.other(p, a[1])
        elif k == 'psnap': s.psnap[p] = copy.deepcopy(ph)
        elif k == 'prest' and s.psnap[p]: s.P[p] = copy.deepcopy(s.psnap[p]); s.P[p].update(out={}, slot=None); s.real.add(p); s.prune()
        elif k == 'wipe': s.P[p] = s.phone(p); s.psnap[p] = None; s.prune()
        elif k == 'file': s.files[p] = {i: dict(r) for i, r in ph['rows'].items() if not r.get('bad')}
        elif k == 'imp': s.imp(p, a[1])
        elif k == 'dmg':
            i = s.pick(p, a[1], False)
            if i: s.dmg.add(i); r = ph['rows'][i]; ph['rows'][i] = dict(r, bad=1, d=-1, p=s.dels(r['p']) if r['x'] else frozenset()); s.prune()
    def top(s): return max([v['rev'] for v in s.V] or [s.frac])
    def restore(s, snap, readable):
        if not snap or snap[3] != s.frac: return        # none, or of another server
        same = readable and (snap[2] == s.sid or 'oneid' not in s.opt)
        s.V, s.nums, sid, _ = copy.deepcopy(snap); s.sid = sid if same else s.id()
        # With the same id the text keeps the larger counter. While clocks are right the model is harder and forgets it.
        if not (same and s.ahead): s.ctr = s.top()
        s.replaced()
    def replaced(s): s.up = []; s.down = []; s.real = {0, 1}; s.prune()     # 503 meanwhile: what is on the way gets no answer
    def other(s, p, low):
        """An unrelated server now answers: a third phone imported p's backup there and edited every live entry once.
        low: its revs are below all of this phone's. The fraction keeps the revs of two servers apart, as milliseconds do."""
        rows = s.files[p] or {i: dict(r) for i, r in s.P[p]['rows'].items() if not r.get('bad')}
        s.others += 1; s.frac = s.others / 1024; s.sid = s.id(); s.nums = {}; s.V = []; no = s.id()
        rev = s.frac if low else s.now() + s.frac
        for i, r in sorted(rows.items()):
            if default(r): continue
            rec = {f: v for f, v in r.items() if f not in LOCAL}
            rev += 1; s.V.append(dict(rev=rev, id=i, rec=rec, no=no, seq=1, base=None, was=None, beat=None, dropped=0, name=2))
            if table(i) == 'e' and not dele(rec):
                rec = dict(rec, c=rec['c'] + 5, u=s.now(), p=rec['p'] | s.token(i))
                rev += 1; s.V.append(dict(rev=rev, id=i, rec=rec, no=no, seq=2, base=rev - 1, was=None, beat=None, dropped=0, name=2))
        s.ctr = rev; s.replaced()
    def prune(s):                               # edits that exist nowhere any more: excused
        alive = set()
        for ph in s.P:
            for r in ph['rows'].values(): alive |= r['p']
        for v in s.V: alive |= v['rec']['p']
        s.gone |= set(s.edits) - alive
    def imp(s, p, f):                           # 5.2 and export-import 6
        ph = s.P[p]; src = s.files[f] or {}; here = lambda i: ph['rows'].get(i) or {}
        # The app refuses the whole file if it would delete an entry whose timer runs here (merge.ts, check 2).
        if any(b.get('x') and here(i).get('r') and not here(i)['x'] and not here(i).get('bad') for i, b in src.items()): return
        ph['slot'] = None
        for i, b in src.items():
            r = ph['rows'].get(i); val = {k: v for k, v in b.items() if k not in LOCAL}
            if b.get('dflt') and b['q'] == 1: continue
            if r is None: ph['rows'][i] = dict(val, q=1, dirty=1, rev=None, imp=1)
            elif r.get('bad'):
                if r['rev'] is not None: s.full(ph); continue
                n = dict(val, q=r['q'] + 1, dirty=1, rev=None, imp=1)
                if dele(r): n['x'] = 1; n['p'] = n['p'] | r['p']
                ph['rows'][i] = n
            elif default(r): ph['rows'][i] = dict(val, q=2, dirty=1, rev=None, imp=1)
            elif 'x' in r and not r['x'] and b['x']:
                ph['rows'][i] = dict(r, x=1, p=r['p'] | s.dels(b['p']), u=s.now(), q=r['q'] + 1, dirty=1)
    def full(s, ph): ph['since'] = 0; ph['offer'] = ''
    # ---------------------------------------------------------------- the phone's side of sync
    def connect(s, p):
        ph = s.P[p]; again = ph['conn']; joins = again and ph['sid'] != s.sid
        if again: s.real.add(p)
        s.up = [m for m in s.up if m['p'] != p]         # they carry the old token: 401
        ph.update(conn=True, stop=False, sid=s.sid, no=s.id(), req=0, ids=[], out={})
        if joins:                               # another server id: 5.3, last paragraph
            s.full(ph); ph['seen'] = 0
            for r in ph['rows'].values():
                if 'apart' in s.opt and r['rev'] is not None and r['rev'] > 0: r['rev'] -= APART
        elif again and 'keepseen' not in s.opt: ph['since'] = ph['seen'] = 0
    def unsent(s, ph): return [i for i in sorted(ph['rows'], key=lambda i: (table(i) == 'e', i)) if ph['rows'][i]['dirty'] and not ph['rows'][i].get('bad') and not default(ph['rows'][i])]
    def request(s, p, tab):
        ph = s.P[p]
        if not ph['conn'] or ph['stop'] or tab in ph['out']: return False
        un = s.unsent(ph); take = []; mark = None; push = []
        for i in un:
            grp = [i] + ([i[5:]] if i.startswith('pair:') and i[5:] in un else [])
            if len(take) < BATCH: take += [g for g in grp if g not in take]
        if not un and ph['offer'] is not None:
            clean = [i for i in sorted(ph['rows']) if i > ph['offer'] and not ph['rows'][i]['dirty'] and not ph['rows'][i].get('bad')][:BATCH]
            if clean: take = clean; mark = clean[-1]
            else: ph['offer'] = None
        for i in take:                          # by and imp are for the check in ghost(); no rule reads them
            r = ph['rows'][i]; base = r['rev']
            if mark is not None and base < 0: base += APART     # in an offer the old rev only says which copy is older
            push.append(dict(id=i, base=base, seq=r['q'], offer=mark is not None, by=p, imp=r.get('imp', 0), rec={k: v for k, v in r.items() if k not in LOCAL}))
        ph['req'] += 1; n = s.id(); ph['out'][tab] = n; ph['ids'] = ph['ids'] + [n]
        s.up.append(dict(n=n, p=p, tab=tab, sid=ph['sid'], no=ph['no'], req=ph['req'], ids=list(ph['ids']), since=ph['since'], seen=ph['seen'], pull=ph['offer'] is None, push=push, mark=mark))
        return True
    def apply(s, R):
        m = R['m']; ph = s.P[m['p']]
        if ph['no'] != m['no'] or ph['out'].get(m['tab']) != m['n']: return
        del ph['out'][m['tab']]
        if R['code'] == 'other-server': ph['stop'] = True; return
        if R['code'] == 'new-number':
            if 'newest' in s.opt and m['n'] != ph['ids'][-1]: return    # a later request overtook it: 3.3
            ph.update(no=s.id(), req=0, ids=[]); return
        if 'ids' in s.opt: ph['ids'] = [x for x in ph['ids'] if x >= m['n']]
        if R['code'] == 'lost-changes': s.full(ph); ph['seen'] = 0; return
        for b in R['beaten']: s.told |= b['p']
        rows = ph['rows']
        for it, o, rev, rec, seq, lost in R['results']:
            r = rows.get(it['id'])
            if r is None: continue
            same = r['q'] == it['seq']
            if o in ('stored', 'same'):
                if same or 'late' not in s.opt or (r['dirty'] and (r['rev'] or 0) < rev): r['rev'] = rev
                if same:
                    r['dirty'] = 0
                    if not equal(rec, it['rec']): rows[it['id']] = dict(rec, q=r['q'] + 1, dirty=0, rev=rev)
            elif same:
                rows[it['id']] = dict(rec, q=r['q'] + 1, dirty=0, rev=rev)
                if lost: s.told |= lost['p']
            r = rows[it['id']]
            if r['q'] < seq or (r['q'] == seq and not same): r['q'] = seq + 1
        if m['pull']:
            for i, rev, rec in R['records']:
                r = rows.get(i)
                if r is None: rows[i] = dict(rec, q=1, dirty=0, rev=rev)
                elif r.get('bad'):
                    n = dict(rec, q=r['q'] + 1, dirty=0, rev=rev)
                    if dele(r) and not dele(rec): n.update(x=1, dirty=1, p=rec['p'] | r['p'])
                    rows[i] = n
                elif default(r): rows[i] = dict(rec, q=2, dirty=0, rev=rev)
                elif r['dirty'] or (r['rev'] or 0) >= rev: pass
                elif equal(rec, {k: v for k, v in r.items() if k not in LOCAL}): r['rev'] = rev; r['p'] = r['p'] | rec['p']
                else: rows[i] = dict(rec, q=r['q'] + 1, dirty=0, rev=rev)
            if ph['since'] == m['since']: ph['since'] = R['since']
        ph['seen'] = max([ph['seen']] + [x[2] for x in R['results']] + [x[1] for x in R['records']])
        if m['mark'] and ph['offer'] is not None and m['mark'] > ph['offer']: ph['offer'] = m['mark']
        ph['totals'] = R['totals']; return True
    # ---------------------------------------------------------------- the server
    def serve(s, m):
        no = m['no']; code = None
        if m['sid'] != s.sid: s.down.append(dict(m=m, code='other-server')); return
        if 'ids' in s.opt:                      # the last accepted request id must be one this phone remembers
            if no in s.nums and s.nums[no] not in m['ids']: code = 'new-number'
            else: s.nums[no] = m['n']
        elif m['req'] <= s.nums.get(no, 0): s.nums[no] = 1 << 53; code = 'new-number'
        else: s.nums[no] = m['req']
        if not code and m['seen'] and not any(v['rev'] == m['seen'] for v in s.V): s.ctr = max(s.ctr, m['seen']); code = 'lost-changes'
        if code: s.down.append(dict(m=m, code=code)); return
        res = []
        for it in m['push']:
            vs = [v for v in s.V if v['id'] == it['id']]; d = decide(it, vs, no, 'list' in s.opt, s.opt, m['p']); s.rows[d['row']] += 1; a = d['add']
            s.ghost(it, vs, d)
            if a:
                s.ctr = max(s.ctr + 1, s.now() + s.skew + s.frac); vs.append(dict(rev=s.ctr, id=it['id'], no=no, seq=it['seq'], base=it['base'], name=m['p'], **a)); s.V.append(vs[-1])
            v = vs[-1]; res.append((it, d['outcome'], v['rev'], dict(v['rec']), max([w['seq'] for w in vs if w['no'] == no] or [0]), d['lost']))
        last = {v['id']: v for v in s.V}
        for i, v in last.items():
            if i.startswith('pair:') and i[5:] not in s.dmg and not (i[5:] in last and dele(last[i[5:]]['rec'])): s.bad.add('5-pair-alone')
        by = {v['rev']: v for v in s.V}
        beaten = [by[v['beat']]['rec'] for v in s.V if v['rev'] > m['since'] and v['beat'] and v['name'] == m['p']]
        new = sorted((v for v in last.values() if v['rev'] > m['since']), key=lambda v: v['rev'])[:PAGE] if m['pull'] else []
        s.down.append(dict(m=m, code=None, results=res, beaten=beaten, records=[(v['id'], v['rev'], dict(v['rec'])) for v in new],
            since=new[-1]['rev'] if new else m['since'], totals=(len(last), sum(v['rev'] for v in last.values()))))
    def ghost(s, it, vs, d):                    # oracle only: which edits does the stored version contain, which changed nothing
        p = it['rec']['p']; now = vs[-1]['rec'] if vs else None; a = d['add']
        # Made on top of this phone's own newest version, and not taken. Fine if both say the same to a parent. Listed is good
        # enough after a real new number, and where the entry is deleted: then the deletion was taken and only its values weren't.
        if vs and d['outcome'] == 'kept' and not it['offer'] and not it['imp'] and vs[-1]['name'] == it['by'] and now['p'] < p:
            nothing = same_values(it['rec'], now) and dele(it['rec']) == dele(now)
            if not nothing and (d['lost'] is None or not (it['by'] in s.real or dele(now))): s.bad.add('6-own-older')
        if d['outcome'] == 'stored' and now and dele(now): a['rec']['p'] = p | s.dels(now['p'])
        if d['outcome'] == 'merged': a['rec']['p'] = now['p'] | s.dels(p)
        for v in vs:
            if equal(v['rec'], it['rec']): v['rec']['p'] = v['rec']['p'] | p
        if d['row'] in ('7', '8', '9') and d['lost'] is None and any(same_values(v['rec'], it['rec']) for v in vs): s.told |= p - s.dels(p)
    # ---------------------------------------------------------------- the quiet end
    def quiet(s, p):
        ph = s.P[p]
        if not ph['conn'] or ph['stop']: return
        for _ in range(80):
            ph = s.P[p]; ph['out'] = {}; s.request(p, 0); s.serve(s.up.pop()); ok = s.apply(s.down.pop())
            if ph['stop']: return
            if ok and ph['offer'] is None and not s.unsent(ph) and (not s.V or ph['since'] >= s.top()): return
        s.bad.add('0-never-quiet')
    def end(s):
        for p in (0, 1):
            if not s.P[p]['conn'] or s.P[p]['stop'] or s.P[p]['sid'] != s.sid: s.connect(p)
            s.P[p]['out'] = {}
        while s.up: s.serve(s.up.pop(0))
        for turn in range(3):
            for p in (0, 1): s.quiet(p)
            if turn: continue
            for ph in s.P:                      # 3.4
                mine = [r for r in ph['rows'].values() if not default(r)]
                if (len(mine), sum(r['rev'] or 0 for r in mine)) != ph['totals'] or any(r.get('bad') and r['rev'] for r in mine): s.full(ph)
        last = {v['id']: v['rec'] for v in s.V}; stored = set()
        for v in s.V: stored |= v['rec']['p']
        for ph in s.P:
            for i in set(ph['rows']) | set(last):
                r = ph['rows'].get(i)
                if r and (default(r) or r.get('bad')) and i not in last: continue
                if not r or i not in last or r.get('bad') or not equal({k: v for k, v in r.items() if k not in LOCAL}, last[i]): s.bad.add('1-differ')
        for t, (i, d) in s.edits.items():
            if t in s.gone: continue
            if d:
                if i in last and not dele(last[i]): s.bad.add('3-came-back')
            elif i not in last or (t not in stored and t not in s.told and table(i) == 'e'): s.bad.add('2-edit-gone')
            elif t not in last[i]['p'] and t not in s.told and table(i) == 'e': s.bad.add('4-silent')
        return sorted(s.bad)

FEATURES = dict(S=['snap', 'srest'], P=['psnap', 'prest'], I=['file', 'imp', 'wipe'], D=['dmg'], O=['off'], C=['conn'], Z=['zone', 'one'],
                K=['skew'], N=['snap', 'newid', 'conn'], U=['other', 'conn'], B=['snap', 'sback'])
KINDS = ['new', 'dose', 'dose', 'com', 'stop', 'del', 'undo', 'req', 'req', 'srv', 'srv', 'rep', 'rep', 'rep', 'tmo', 'sync', 'sync']
def step(R, kinds):
    k = R.choice(kinds); p = R.randint(0, 1)
    return ((k, p, R.randint(0, 2), R.randint(0, 3)) if k in ('dose', 'com') else (k, p, R.randint(0, 2)) if k in ('stop', 'del', 'one', 'dmg')
        else (k, p, R.randint(0, 1)) if k in ('new', 'req', 'imp', 'other') else (k, p, R.randint(1, 3)) if k in ('off', 'zone')
        else (k, R.choice([0, 0, 1, 2])) if k == 'srv' else (k, R.choice([0, 0, 1]), R.random() < .35) if k == 'rep' else (k, p))
def history(R, feat):
    pre = R.random() < .3; ops = [] if pre else [('conn', 0), ('conn', 1)]
    kinds = KINDS + (['conn'] if pre else [])
    for f in feat: kinds += FEATURES[f]
    ops.append(('new', 0, R.randint(0, 1)))
    for _ in range(R.randint(5, 24)): ops.append(step(R, kinds))
    return ops
def scripted(R, feat, tabs):
    """A chain of steps that chance alone almost never puts in this order, with random steps in between."""
    p = R.randint(0, 1); q = 1 - p; S = lambda x: ('sync', x)
    edit = lambda x: R.choice([('dose', x, 0, R.randint(1, 3)), ('com', x, 0, R.randint(1, 3)), ('com', x, 0, R.randint(1, 3)), ('stop', x, 0)])
    lost = [('req', p, 0), ('srv', -1), ('rep', -1, True), ('tmo', p)]
    chains = [[edit(q), S(q), edit(p), *lost, ('undo', p)] + ([('conn', p)] if 'C' in feat and R.random() < .7 else [])]
    if tabs: chains += 2 * [[edit(p), ('req', p, 0), ('req', p, 1), R.choice([('undo', p), edit(p)]), ('srv', 1), ('rep', 0, True), ('srv', 0), ('rep', 0, False)]]
    if 'S' in feat: chains.append([('snap', p), edit(p), S(p), ('srest', p), edit(q), S(q), ('srest', p)])
    if 'N' in feat:
        on, off = ([('skew', 1)], [('skew', 0)]) if 'K' in feat else ([], [])
        chains.append([('snap', p), *on, edit(p), S(p), S(q), *off, edit(p), ('newid', p), ('conn', p), S(p), ('conn', q), S(q)])
        chains.append([*on, edit(p), S(p), S(q), ('snap', p), *off, edit(p), S(p), ('newid', p), ('conn', q), edit(q), S(q), edit(p)])
        if 'S' in feat: chains.append([('snap', p), *on, edit(p), R.choice([edit(q), ('del', q, 0)]), S(p), S(q), *off, ('newid', p), ('srest', p)])
    if 'S' in feat and 'B' in feat: chains.append([('snap', p), edit(p), S(p), ('snap', p), ('sback', p), edit(q), S(q), edit(q), ('srest', p)])
    if 'U' in feat: chains.append([edit(p), S(p), ('other', p, R.randint(0, 1)), edit(R.randint(0, 1)), ('conn', p), S(p)])
    kinds = list(KINDS)
    for f in feat: kinds += FEATURES[f]
    ops = [('conn', 0), ('conn', 1), ('new', 0, R.randint(0, 1))] + ([S(0), S(1)] if R.random() < .7 else [])
    for op in R.choice(chains):
        while R.random() < .15: ops.append(step(R, kinds))
        ops.append(op)
    return ops
def run(ops, opt=(), tabs=False, rows=None):
    w = World(opt, tabs)
    for o in ops: w.do(o)
    bad = w.end()
    if rows is not None: rows.update(w.rows)
    return bad
def shrink(ops, opt, tabs, fault):
    i = 0
    while i < len(ops):
        t = ops[:i] + ops[i + 1:]
        if fault in run(t, opt, tabs): ops = t; i = 0
        else: i += 1
    return ops
def search(opt, feat, tabs=False, seconds=20, seed=1, show=2):
    R = random.Random(seed); n = 0; count = collections.Counter(); ex = collections.defaultdict(list); rows = collections.Counter(); t = time.time()
    while time.time() - t < seconds:
        ops = scripted(R, feat, tabs) if n % 2 else history(R, feat); n += 1
        for f in run(ops, opt, tabs, rows):
            count[f] += 1
            if len(ex[f]) < 8: ex[f].append(ops)
    print(f'without={sorted(set(RULES) - set(opt)) or "-"} features={feat or "-"} tabs={tabs} histories={n} faults={dict(count)}')
    print('   rows used:', dict(sorted(rows.items())))
    for f, l in ex.items():
        for o in sorted({tuple(shrink(o, opt, tabs, f)) for o in l}, key=len)[:show]: print('  ', f, *o)
    sys.stdout.flush(); return count
SETS = [('', False), ('', True), ('S', False), ('P', False), ('PO', False), ('ID', False), ('C', True), ('SPIDZ', False), ('SPIDOZ', False),
        ('SPIDOCZ', False), ('SPIDOCZ', True), ('SB', False), ('KNS', False), ('U', False), ('KNSUB', True), ('SPIDOCKNUB', True)]
if __name__ == '__main__':
    args = sys.argv[1:]; seconds = int(args.pop(0)) if args and args[0].isdigit() else 20
    if args and (args[0] != 'without' or not args[1:] or set(args[1:]) - set(RULES)):
        sys.exit('python model.py [seconds] [without RULE ...]\n' + '\n'.join(f'  {name:9}{text}' for name, text in RULES.items()))
    on = [name for name in RULES if name not in args[1:]]
    found = sum((search(on, feat, tabs, seconds) for feat, tabs in SETS), collections.Counter())
    print('all sets:', dict(found) or 'no fault'); sys.exit(1 if found else 0)
