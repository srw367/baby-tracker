"""decide() of sync-and-server.md 4.1 and the offer rule of 5.3, row by row. No I/O.
A version: rev, id, rec, no (phoneNo), seq, base, was, beat, dropped, name (which phone).
A record: a dict of values plus u (updatedAt); entries and places also have x (deleted).
'p' is the oracle's own bookkeeping (which edits are inside); no rule looks at it."""

def strip(r, *also): return {k: v for k, v in r.items() if k not in ('p', *also)}
def equal(a, b): return strip(a) == strip(b)
def same_values(a, b): return strip(a, 'u', 'x') == strip(b, 'u', 'x')
def dele(r): return r.get('x', 0)

def decide(item, versions, no, list_all=False, rules=(), name=None):
    """-> dict(row, outcome, add, lost). add: None or dict(rec, was, beat, dropped); rec is what is stored.
    list_all: rule 3b as the text has it. rules: which of 'top', 'phone', 'base' and 'beat' (model.py, RULES) are on; the
    text has all four. name: which phone asks; only 'phone' needs it, here and in every version."""
    rec, base, seq = item['rec'], item['base'], item['seq']
    now = versions[-1] if versions else None

    def store(row, beat=None, was=None):
        r = dict(rec)
        if now and dele(now['rec']): r['x'] = 1
        return dict(row=row, outcome='stored', add=dict(rec=r, was=was, beat=beat, dropped=0), lost=None)
    def delete(row, lost):
        return dict(row=row, outcome='merged', add=dict(rec=dict(now['rec'], x=1), was=None, beat=None, dropped=1 if lost else 0), lost=lost)
    def keep(row, lost):
        if dele(rec) and not dele(now['rec']): return delete(row, lost)
        return dict(row=row, outcome='kept', add=None, lost=lost)

    if not versions: return store('1', was=base if item['offer'] else None)
    if equal(rec, now['rec']): return dict(row='2', outcome='same', add=None, lost=None)
    known = any(equal(rec, v['rec']) for v in versions)
    if item['offer']:
        if (now['was'] or now['rev']) < base: return store('3a', was=base, beat=now['rev'] if 'beat' in rules else None)
        if not known and (list_all or any(v['rev'] > base and v['was'] is None and (v['base'] is None or v['base'] < base) for v in versions)):
            return keep('3b', rec)
        return keep('3c', None)
    mine = [v for v in versions if v['no'] == no]
    base_v = next((v for v in versions if v['rev'] == base), None)
    proves_nothing = base is None or ('base' in rules and base_v is None)
    newer = [v for v in versions if proves_nothing or v['rev'] > base]
    if any(v['no'] == no and v['seq'] >= seq for v in newer):
        taken = any(v['seq'] == seq and v['dropped'] == 0 for v in mine) and any(same_values(rec, v['rec']) for v in versions)
        if known or taken: return keep('4', None)
        return keep('4', rec)
    # row 5 (schemaVersion) is not modelled
    if all(v['no'] == no for v in newer): return store('6')
    if 'top' in rules and now['no'] == no and not dele(now['rec']): return store('6')
    if base is None and not mine:
        if dele(rec): return delete('7', None if any(same_values(rec, v['rec']) for v in versions) else rec)
        return keep('7', None if known else rec)
    own_newer = any(v['name'] == name if 'phone' in rules else v['no'] == no for v in newer)
    if not own_newer and base_v and not dele(base_v['rec']) and dele(rec) and same_values(rec, base_v['rec']):
        return delete('8', None)
    if not own_newer and base_v and same_values(rec, base_v['rec']) and dele(rec) == dele(base_v['rec']): return keep('9', None)
    if rec.get('r') and not now['rec'].get('r'): return keep('10', rec)
    return store('11', beat=now['rev'])
