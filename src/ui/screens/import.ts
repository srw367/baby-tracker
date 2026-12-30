// Import a backup (#/settings/import), design export-import 8.2. Pick, check, summary, optional second confirmation,
// import. Nothing is written until the parent confirms; leaving at any point before "importing" discards the check.
// File text never reaches the page: only app text, numbers, and validated values in <bdi> text nodes (design 8.3).
import { IMPORT_MAX_BYTES } from '../../io/limits';
import { isForeignTestFile } from '../../io/file-names';
import { checkImportText } from '../../io/import-check';
import type { Refusal } from '../../io/envelope';
import type { ImportSummary } from '../../io/merge';
import { createExportPanel } from '../components/export-panel';
import { READ_WAIT_MS, waitToBeRead } from '../components/wait-to-read';
import type { Wait } from '../components/wait-to-read';
import type { Screen, Takeover } from '../context';
import { h } from '../dom';
import { readPickedFile } from '../files';
import { formatDateTime } from '../view/export-vm';
import * as vm from '../view/import-vm';
import { deletedText, loggedTwiceText } from '../view/twice-vm';
import type { ImportState } from '../view/import-vm';

export const importScreen: Screen = (root, ctx) => {
  let state: ImportState = { kind: 'pick' };
  let token = 0; // a newer pick, a Cancel or leaving the screen makes an older answer stale
  let homeZone = 'America/New_York';
  let phone: vm.PhoneContext = { homeZone, phoneZone: homeZone, now: 0, deviceId: '', names: new Map() }; // read before a summary that needs it is shown
  let confirmWait: Wait | undefined; // of the drawn "Delete and import"
  let gone = false;
  let toCheck: string[] = []; // D-12: what the finished import left to check
  let takeover: Takeover | null = null; // home build: "Yes, this backup was made on this phone"

  const input = h('input', { type: 'file', accept: '.json,.txt,application/json,text/plain', 'aria-label': 'Backup file' });
  input.hidden = true;
  const body = h('div', { class: 'import-body' });
  const exportHost = h('div', { class: 'export-host' });
  const panel = createExportPanel(ctx, () => paint());
  exportHost.append(panel.el);

  root.append(
    h('div', { class: 'form-head' }, h('a', { class: 'btn btn-back', href: '#/settings' }, 'Settings'), h('h2', {}, 'Import a backup')),
    input,
    body,
  );

  const button = (label: string, onClick: () => void, primary = false) => {
    const b = h('button', { type: 'button', class: primary ? 'btn btn-primary' : 'btn' }, label);
    b.addEventListener('click', onClick);
    return b;
  };
  const para = (text: string, cls = '') => h('p', cls ? { class: cls } : {}, text);

  const set = (next: ImportState) => {
    if (gone) return;
    state = next;
    paint();
  };
  const toPick = () => {
    token += 1;
    panel.close();
    set({ kind: 'pick' });
  };

  const refused = (refusal: Refusal, failedWrite = false) => set({ kind: 'refused', refusal, failedWrite });

  // Keeps "Nothing was imported" on screen. A failed write counts only once stopped, or the update banner's Reload would
  // do nothing after it (design data-model-and-storage.md 7.4.8).
  const unregister = ctx.forms.register(() => state.kind === 'importing' || (ctx.stopped() && state.kind === 'refused' && state.failedWrite));

  async function choose(file: File) {
    token += 1;
    const mine = token;
    takeover = null;
    // By the name alone, before the file is read (#216).
    if (isForeignTestFile(file.name)) return refused({ reason: 'test-file', problems: [], problemCount: 0 });
    set({ kind: 'checking' });
    const read = await readPickedFile(file, IMPORT_MAX_BYTES);
    if (mine !== token) return;
    if (!read.ok) return refused({ reason: read.reason, problems: [], problemCount: 0 });
    const checked = checkImportText(read.text);
    if (!checked.ok) return refused(checked.refusal);
    const planned = await ctx.backup.planImport(checked.checked);
    if (mine !== token) return;
    if (!planned.ok) return refused(planned.refusal);
    if (ctx.server) {
      try {
        const same = await ctx.server.samePhone(checked.checked.meta.exportedBy);
        if (mine !== token) return;
        if (same) {
          set({ kind: 'checking' });
          body.replaceChildren();
          const yes = await same.ask(body);
          if (mine !== token) return;
          takeover = yes;
          // With nothing to import there is no later step: the answer is taken now.
          if (takeover && planned.plan.summary.nothingToDo) await takeover.now();
        }
      } catch {
        if (mine === token) set({ kind: 'phone-read-failed' });
        return;
      }
    }
    // Read before the summary is drawn, so that no line arrives late and moves a button (#189).
    if (planned.plan.summary.deletedMedicine.length > 0) {
      try {
        const read = await readPhone(planned.plan.summary);
        if (mine !== token) return;
        phone = read;
      } catch {
        if (mine === token) set({ kind: 'phone-read-failed' });
        return;
      }
    }
    set({ kind: 'summary', checked: checked.checked, plan: planned.plan, size: read.size });
  }

  async function readPhone(sum: ImportSummary): Promise<vm.PhoneContext> {
    const [zone, deviceId] = await Promise.all([ctx.settings.getHomeZone(), ctx.settings.getDeviceId()]);
    const names = new Map<string, string>();
    for (const id of new Set(sum.deletedMedicine.slice(0, vm.DELETED_MEDICINE_SHOWN_MAX).map((e) => e.createdBy))) {
      const name = await ctx.settings.getParentName(id);
      if (name !== null) names.set(id, name);
    }
    return { homeZone: zone, phoneZone: ctx.zone(), now: ctx.now(), deviceId: takeover?.id ?? deviceId, names };
  }

  input.addEventListener('change', () => {
    const file = input.files?.[0];
    input.value = ''; // so choosing the same file again fires change again
    if (file) void choose(file);
  });

  async function runImport(s: Extract<ImportState, { kind: 'summary' | 'confirm-delete' }>) {
    token += 1;
    const mine = token;
    const updated = vm.otherUpdates(s.plan);
    set({ kind: 'importing' });
    await ctx.entries.searchDue(); // D-12: said before the write, so that it holds if the app is closed during it
    const res = await ctx.backup.applyImport(s.checked, s.plan, s.size, takeover?.within);
    if (!res.ok) return refused(res.refusal, true); // nothing is drawn once the parent has left (set)
    set({ kind: 'done', summary: res.summary, updated });
    // D-12: the full search runs once the result is on screen, and also when the parent has left: Home needs its numbers.
    // A failed one only loses these lines; Home runs it again.
    const found = await ctx.entries.searchAll().catch(() => []);
    if (gone || mine !== token || found.length === 0) return;
    const twice = found.filter((q) => q.ask === 'twice').length;
    toCheck = [
      ...(twice > 0 ? [`${loggedTwiceText(twice)}. Nothing was removed.`] : []),
      ...(found.length > twice ? [`${deletedText(found.length - twice)}.`] : []),
    ];
    paint();
  }

  function bdi(value: string) {
    return h('bdi', {}, value);
  }

  /** The medicine entries an import deletes, by name (F-21). Names are text nodes in <bdi> (P-09). */
  function deletedMedicine(sum: ImportSummary): HTMLElement[] {
    const lines = vm.deletedMedicineLines(sum, phone);
    if (lines.length === 0) return [];
    const list = h('ul', { class: 'deleted-medicine' });
    for (const l of lines) {
      list.append(h('li', {}, bdi(l.name), ` · ${l.dose} · ${l.when} · `, typeof l.who === 'string' ? l.who : bdi(l.who.user)));
    }
    const more = vm.moreDeletedMedicineText(sum);
    return more === null ? [list] : [list, para(more)];
  }

  function renderRefused(s: Extract<ImportState, { kind: 'refused' }>) {
    const r = s.refusal;
    if (s.failedWrite) {
      body.append(para(vm.TEXT.nothingImported, 'status-title'), para(vm.reasonText(r.reason, r.problems)));
      body.append(button('Check again', toPick, true));
      return;
    }
    body.append(para(vm.TEXT.cantImport, 'status-title'), para(vm.TEXT.nothingChanged), para(vm.reasonText(r.reason, r.problems)));
    if (r.problems.length > 0) {
      const list = h('ul', { class: 'problems' });
      for (const p of r.problems) {
        const parts = vm.problemParts(p);
        const li = h('li', {}, `${parts.table} `, bdi(parts.number));
        if (parts.kind !== null) li.append(' · ', bdi(parts.kind));
        li.append(": can't be read");
        if (parts.field !== null) li.append(' (', bdi(parts.field), ')');
        list.append(li);
      }
      body.append(para(vm.problemsHeading(r.problems.length, r.problemCount)), list);
    }
    body.append(button('Choose another file', toPick, true));
  }

  function renderSummary(s: Extract<ImportState, { kind: 'summary' }>) {
    const sum: ImportSummary = s.plan.summary;
    body.append(para(sum.file.fromThisPhone || takeover ? vm.TEXT.fromThisPhone : vm.TEXT.fromOtherPhone, 'status-title'));
    const when = sum.file.exportedAt === null ? null : formatDateTime(sum.file.exportedAt, homeZone);
    if (when !== null || sum.file.appVersion !== null) {
      const line = h('p', {});
      if (when !== null) line.append(`Exported ${when}`);
      if (sum.file.appVersion !== null) line.append(when !== null ? ' · app ' : 'App ', bdi(sum.file.appVersion));
      body.append(line);
    }

    const table = h('table', { class: 'summary-table' });
    // Whitespace text nodes between the cells keep the row's text readable as "Feeds 2 0 0 0" for screen readers and copy.
    const head = h('tr', {}, h('th', { scope: 'col' }, ''));
    for (const c of ['New', 'Updated', 'Here', 'Kept']) head.append(' ', h('th', { scope: 'col' }, c));
    table.append(h('thead', {}, head));
    const tbody = h('tbody', {});
    for (const row of vm.summaryRows(sum)) {
      const tr = h('tr', {}, h('th', { scope: 'row' }, row.label));
      for (const n of row.cells) tr.append(' ', h('td', {}, String(n)));
      tbody.append(tr);
    }
    table.append(tbody);
    body.append(table);

    if (sum.settingChanges.length > 0) {
      const list = h('ul', { class: 'changes' });
      for (const c of sum.settingChanges) {
        const p = vm.settingChangeParts(c);
        const li = h('li', {}, p.label);
        if (p.value !== null) li.append(bdi(p.value));
        list.append(li);
      }
      body.append(para(vm.TEXT.settingsWillChange), list);
    }
    for (const t of [vm.deletedInFileText(sum), vm.keptLocalText(sum), vm.unreadableInFileText(sum)]) if (t) body.append(para(t));
    if (sum.ambiguousMedicineChoices) body.append(para('Some medicine choices are indistinguishable. Their doses will not prefill.'));

    if (sum.willDelete.total > 0) {
      body.append(
        h('div', { class: 'deletion-block', role: 'alert' }, h('p', {}, vm.deletionWarning(sum)), h('p', {}, vm.deletionBreakdown(sum)), ...deletedMedicine(sum), h('p', {}, vm.TEXT.cantUndo)),
      );
    }

    // While the export panel is open its own Save and Cancel are the only buttons (one Cancel on the screen).
    body.append(exportHost);
    if (panel.busy()) return;
    if (sum.nothingToDo) {
      body.append(para(vm.TEXT.already), button('Done', () => ctx.nav.go({ name: 'settings' }), true));
      return;
    }
    if (vm.offerExportFirst(s.plan)) body.append(button('Export this phone first', () => panel.open('json')));
    const go = () => {
      if (sum.willDelete.total === 0) return void runImport(s);
      set({ ...s, kind: 'confirm-delete' });
      // The list can be long: the last confirmation is read from its question down.
      body.querySelector('.status-title')?.scrollIntoView({ block: 'nearest' });
    };
    body.append(h('div', { class: 'btn-pair' }, button(vm.importLabel(s.plan), go, true), button('Cancel', toPick)));
  }

  function renderConfirm(s: Extract<ImportState, { kind: 'confirm-delete' }>) {
    const sum = s.plan.summary;
    // Irreversible, and it can come up under the finger: no press until it could have been read (ADR 0050).
    const confirm = h('button', { type: 'button', class: 'btn btn-primary btn-wait' }, 'Delete and import');
    confirmWait = waitToBeRead(confirm, READ_WAIT_MS);
    confirm.addEventListener('click', () => void runImport(s));
    body.append(
      para(vm.deletionQuestion(sum), 'status-title'),
      para(vm.deletionBreakdown(sum)),
      ...deletedMedicine(sum),
      para(vm.TEXT.cantUndo),
      h('div', { class: 'btn-pair' }, confirm, button('Back', () => set({ ...s, kind: 'summary' }))),
    );
  }

  function paint() {
    // The export panel element is moved into the summary only; elsewhere it is detached.
    confirmWait?.dispose();
    body.replaceChildren();
    switch (state.kind) {
      case 'pick':
        body.append(para(vm.TEXT.intro), button('Choose file', () => input.click(), true));
        break;
      case 'checking':
        body.append(para(vm.TEXT.checking));
        break;
      case 'importing':
        body.append(para(vm.TEXT.importing));
        break;
      case 'refused':
        renderRefused(state);
        break;
      case 'phone-read-failed':
        body.append(para(vm.TEXT.phoneReadFailed, 'status-title'), button('Check again', toPick, true));
        break;
      case 'summary':
        renderSummary(state);
        break;
      case 'confirm-delete':
        renderConfirm(state);
        break;
      case 'done':
        body.append(para(vm.doneText(state.summary, state.updated), 'status-title'), button('Done', () => ctx.nav.go({ name: 'settings' }), true));
        // Below Done, so that lines that come late move no button.
        if (toCheck.length > 0) {
          const open = h('a', { class: 'btn btn-action btn-link', href: '#/twice' }, 'Events to check');
          body.append(...toCheck.map((t) => para(t)), open);
        }
        break;
    }
  }

  paint();
  void (async () => {
    try {
      homeZone = await ctx.settings.getHomeZone();
    } catch {
      // the default zone is only used to word a date
    }
    root.dispatchEvent(new CustomEvent('bt:screen-ready', { bubbles: true }));
  })();

  return () => {
    gone = true;
    token += 1;
    confirmWait?.dispose();
    panel.destroy();
    unregister();
  };
};
