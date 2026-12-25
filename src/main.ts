import './shared/fonts';
import './shared/styles.css';
import './app.css';
import { sb, whoami, errText, type Whoami } from './shared/supabase';
import { requireSession, ensureMfa, signOut, notice } from './shared/auth';
import { h, mount, toast, fmtDate, fmtDateTime } from './shared/ui';
import { t, lang, type Key } from './shared/i18n';
import { shell, card, field, sheet } from './shared/shell';
import { navGroups } from './shared/nav';
import { tx, type TKey } from './text';

type FSite = { id: string; code: string; name: string; name_th: string | null; site_type: string | null; status: string; equipment: number;
  open_jobs: number; overdue: number; to_check: number; next_due: string | null; last_done: string | null; plans: number };
type Equip = { id: string; code: string; name: string; name_th: string | null; site_id: string | null; site_name: string | null; location: string | null;
  make: string | null; model: string | null; serial_no: string | null; criticality: string; status: string; asset_type: string | null; group_code: string };
type CItem = { key: string; label: string; label_th?: string; kind: 'check' | 'number' | 'text' | 'choice'; required?: boolean; unit?: string; options?: string[] };
type Checklist = { id: string; name: string; name_th: string | null; items: CItem[]; active: boolean };
type Plan = { id: string; code: string; name: string; name_th: string | null; asset_id: string | null; asset_code: string | null; asset_name: string | null;
  site_id: string | null; site_name: string | null; checklist_id: string | null; checklist_name: string | null; every_n: number; every_unit: string;
  next_due: string; lead_days: number; assignee_id: string | null; assignee_name: string | null; priority: string; active: boolean };
type Job = { id: string; ref: string; kind: string; status: string; priority: string; title: string; description: string | null; site_id: string | null;
  site_name: string | null; asset_id: string | null; asset_code: string | null; asset_name: string | null; checklist: CItem[]; due_on: string | null;
  assignee_id: string | null; assignee_name: string | null; created_by_name: string | null; created_at: string; results: Record<string, unknown> | null;
  findings: string | null; completed_at: string | null; completed_by: string | null; verified_at: string | null; verify_note: string | null; updated_at: string };
type Person = { id: string; full_name: string; field_role: string };

const TABS = ['dashboard', 'work', 'sites', 'equipment', 'plans', 'jobs'] as const;
const SIDE: readonly string[] = ['dashboard', 'work'];
type Tab = typeof TABS[number];
const OPEN = ['open', 'in_progress', 'on_hold'];

const root = document.getElementById('app')!;
let me: Whoami;
let tab: Tab = (TABS as readonly string[]).includes(location.hash.slice(1)) ? location.hash.slice(1) as Tab : 'dashboard';
let fsites: FSite[] = [], equip: Equip[] = [], plans: Plan[] = [], checklists: Checklist[] = [], jobs: Job[] = [], people: Person[] = [];
let siteOpen: FSite | null = null;
let q = '', siteFilter = '';

const today = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); // Bangkok day
const d = (iso: string | null) => (iso ? fmtDate(iso.slice(0, 10), lang) : '');
const opt = (v: string, label: string, sel = false) => h('option', { value: v, selected: sel || undefined }, label);
const sname = (s: { name: string; name_th: string | null }) => (lang === 'th' && s.name_th ? s.name_th : s.name);
const isOver = (j: Job) => OPEN.includes(j.status) && !!j.due_on && j.due_on < today();
const everyKey = (u: string) => ({ day: 'unitDay', week: 'unitWeek', month: 'unitMonth', year: 'unitYear' } as Record<string, Key>)[u] ?? 'unitMonth';
const prioKey = (p: string) => ({ low: 'pLow', normal: 'pNormal', high: 'pHigh', urgent: 'pUrgent' } as Record<string, Key>)[p] ?? 'pNormal';
const jobPill = (j: Job) => h('span', { class: `pill ${j.status === 'closed' ? 'grn' : j.status === 'done' ? 'blu' : j.status === 'cancelled' ? '' : isOver(j) ? 'red' : 'amb'}` },
  isOver(j) ? tx('overdue') : t(`wo_${j.status}` as Key));
const goTab = (k: Tab) => { tab = k; siteOpen = null; history.replaceState(null, '', '#' + k); render(); };
const kpi = (v: number, l: string, tone = '', go?: () => void) =>
  h(go ? 'button' : 'div', { class: `kpi ${tone}`, onclick: go }, h('div', { class: 'v' }, v), h('div', { class: 'l' }, l));
const toCheck = () => jobs.filter((j) => j.status === 'done' && j.completed_by !== me.employee?.id);

async function rpc<T = unknown>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await sb.rpc(fn, args);
  if (error) { toast(errText(error), 'err'); throw error; }
  return data as T;
}
async function mfa() { return ensureMfa(root, render); }

async function start() {
  await requireSession(root);
  try { me = await whoami(); } catch (e) { notice(root, tx('title'), errText(e)); return; }
  if (!me.employee) { notice(root, tx('title'), t('notLinked'), h('button', { class: 'go', onclick: signOut }, t('signOut'))); return; }
  if (!(me.access.admin || me.access.facility)) { notice(root, tx('title'), t('notLinked'), h('a', { class: 'go', href: '../' }, '← ' + t('appName'))); return; }
  await loadAll();
  render();
}

async function loadAll() {
  const since = new Date(Date.now() - 60 * 864e5).toISOString();
  const [s, e, p, c, j, pp] = await Promise.all([
    sb.rpc('fac_sites'),
    sb.from('assets').select('id, code, name, name_th, site_id, site_name, location, make, model, serial_no, criticality, status, asset_type, group_code')
      .eq('group_code', 'GA').neq('status', 'retired').order('code').limit(5000),
    sb.from('pm_plans').select('*').order('next_due'),
    sb.from('checklists').select('*').order('name'),
    sb.from('work_orders').select('*').or(`status.in.(open,in_progress,on_hold,done),updated_at.gte.${since}`).order('created_at', { ascending: false }).limit(1000),
    sb.rpc('fac_people'),
  ]);
  for (const r of [s, e, p, c, j, pp]) if (r.error) throw r.error;
  fsites = s.data as FSite[]; equip = e.data as Equip[]; plans = p.data as Plan[]; checklists = c.data as Checklist[]; jobs = j.data as Job[]; people = pp.data as Person[];
  if (siteOpen) siteOpen = fsites.find((x) => x.id === siteOpen!.id) ?? null;
}
async function refresh() { await loadAll(); render(); }

function render() {
  const waiting = toCheck().length;
  const view = shell({
    root, active: tab === 'dashboard' ? 'dash' : tab === 'work' ? 'work' : 'facility', brand: tx('title'),
    groups: navGroups(me, '../', { dash: { href: undefined, onclick: () => goTab('dashboard') }, work: { href: undefined, onclick: () => goTab('work'), count: waiting || undefined } }),
    title: siteOpen ? `${siteOpen.code} · ${sname(siteOpen)}` : tx(tab), crumb: tx('title'), user: me.employee?.email ?? '', onLang: render, tab,
    acts: [h('button', { class: 'btn p', onclick: () => (tab === 'plans' ? editPlan() : newJob()) }, '+ ' + (tab === 'plans' ? t('add') : t('newJob')))],
    tabs: TABS.filter((k) => !SIDE.includes(k)).map((k) => ({ key: k, label: tx(k), onclick: () => goTab(k) })),
  });
  mount(view, siteOpen ? siteView(siteOpen) : tab === 'dashboard' ? dashboardView() : tab === 'work' ? workView() : tab === 'sites' ? sitesView()
    : tab === 'equipment' ? equipmentView() : tab === 'plans' ? plansView() : jobsView());
}

// ---------- dashboard ----------
function dashboardView() {
  const open = jobs.filter((j) => OPEN.includes(j.status)), over = open.filter(isOver);
  const in7 = new Date(Date.now() + 7 * 3600e3 + 7 * 864e5).toISOString().slice(0, 10);
  const due7 = plans.filter((p) => p.active && p.next_due <= in7);
  const busy = fsites.filter((s) => s.overdue || s.to_check || s.open_jobs).sort((a, b) => b.overdue - a.overdue || b.open_jobs - a.open_jobs).slice(0, 8);
  return [
    h('div', { class: 'kpis' },
      kpi(over.length, tx('kpiOverdue'), over.length ? 'red' : '', () => goTab('jobs')),
      kpi(toCheck().length, tx('kpiCheck'), toCheck().length ? 'amb' : '', () => goTab('work')),
      kpi(open.length, tx('kpiOpen'), '', () => goTab('jobs')),
      kpi(due7.length, tx('kpiDue7'), '', () => goTab('plans')),
      kpi(equip.length, tx('kpiEquip'), '', () => goTab('equipment'))),
    h('div', { class: 'banner info' }, tx('movedHelp')),
    busy.length ? card(tx('sites'), siteList(busy), { flush: true }) : null,
    over.length ? card(`${tx('overdueJobs')} (${over.length})`, jobList(over), { flush: true }) : null,
  ];
}

// ---------- my work ----------
function workView() {
  const chk = toCheck(), over = jobs.filter(isOver), un = jobs.filter((j) => OPEN.includes(j.status) && !j.assignee_id);
  if (!chk.length && !over.length && !un.length) return h('div', { class: 'empty' }, tx('allClear'));
  return [
    chk.length ? card(`${tx('toCheck')} (${chk.length})`, jobList(chk), { flush: true }) : null,
    over.length ? card(`${tx('overdueJobs')} (${over.length})`, jobList(over), { flush: true }) : null,
    un.length ? card(`${tx('unassignedJobs')} (${un.length})`, jobList(un), { flush: true }) : null,
  ];
}

// ---------- sites ----------
function siteList(list: FSite[]) {
  return h('ul', { class: 'list' }, list.map((s) => h('li', { class: 'r', onclick: () => { siteOpen = s; window.scrollTo(0, 0); render(); } },
    h('div', { class: 'grow' },
      h('div', null, h('span', { class: 'ref' }, s.code), ' ', sname(s)),
      h('div', { class: 'xs mut' }, [`${s.equipment} ${tx('equipCount')}`, `${s.open_jobs} ${tx('openJobs')}`, `${s.plans} ${tx('plansN')}`,
        `${tx('nextDue')}: ${s.next_due ? d(s.next_due) : '—'}`, `${tx('lastDone')}: ${s.last_done ? d(s.last_done) : tx('never')}`].join(' · '))),
    s.overdue ? h('span', { class: 'pill red' }, `${s.overdue} ${tx('overdue')}`) : s.to_check ? h('span', { class: 'pill blu' }, `${s.to_check} ${t('wo_done')}`) : null)));
}

function sitesView() {
  const ql = q.toLowerCase();
  const list = fsites.filter((s) => !ql || [s.code, s.name, s.name_th, s.site_type].some((v) => v && v.toLowerCase().includes(ql)));
  return [searchBar(), card(`${tx('sites')} (${list.length})`, list.length ? siteList(list) : h('div', { class: 'empty' }, t('nothing')), { flush: true })];
}

function siteView(s: FSite) {
  const eq = equip.filter((e) => e.site_id === s.id);
  const pl = plans.filter((p) => p.site_id === s.id || (p.asset_id && eq.some((e) => e.id === p.asset_id)));
  const jb = jobs.filter((j) => j.site_id === s.id);
  const open = jb.filter((j) => OPEN.includes(j.status) || j.status === 'done'), closed = jb.filter((j) => !open.includes(j)).slice(0, 15);
  return [
    h('div', { class: 'filters' }, h('button', { class: 'btn', onclick: () => { siteOpen = null; render(); } }, '← ' + tx('back')),
      h('button', { class: 'btn', onclick: () => newJob({ site_id: s.id }) }, '+ ' + t('newJob')),
      h('button', { class: 'btn', onclick: () => editPlan(undefined, { site_id: s.id }) }, '+ ' + tx('planFor'))),
    h('div', { class: 'kpis' }, kpi(s.equipment, tx('kpiEquip')), kpi(s.open_jobs, tx('kpiOpen')), kpi(s.overdue, tx('kpiOverdue'), s.overdue ? 'red' : ''),
      kpi(s.to_check, tx('kpiCheck'), s.to_check ? 'amb' : '')),
    h('div', { class: 'mut sm' }, [s.site_type, `${tx('nextDue')}: ${s.next_due ? d(s.next_due) : '—'}`, `${tx('lastDone')}: ${s.last_done ? d(s.last_done) : tx('never')}`].filter(Boolean).join(' · ')),
    card(`${tx('jobsAt')} (${open.length})`, open.length ? jobList(open) : h('div', { class: 'empty' }, t('nothing')), { flush: true }),
    card(`${tx('equipAt')} (${eq.length})`, eq.length ? equipList(eq) : h('div', { class: 'empty' }, tx('noEquip')), { flush: true }),
    card(`${tx('plansAt')} (${pl.length})`, pl.length ? planTable(pl) : h('div', { class: 'empty' }, t('nothing')), { flush: true }),
    closed.length ? card(tx('recentAt'), jobList(closed), { flush: true }) : null,
  ];
}

// ---------- equipment ----------
function searchBar(withSite = false) {
  const search = h('input', { type: 'search', placeholder: tx('search'), value: q });
  search.addEventListener('input', () => { q = search.value; const pos = search.selectionStart; render(); const s2 = document.querySelector<HTMLInputElement>('.filters input[type=search]'); s2?.focus(); s2?.setSelectionRange(pos, pos); });
  const site = withSite ? h('select', { onchange: (e: Event) => { siteFilter = (e.target as HTMLSelectElement).value; render(); } },
    opt('', tx('allSites'), !siteFilter), fsites.map((s) => opt(s.id, `${s.code} · ${sname(s)}`, s.id === siteFilter))) : null;
  return h('div', { class: 'filters' }, search, site);
}

function equipList(list: Equip[]) {
  return h('ul', { class: 'list' }, list.map((e) => {
    const pl = plans.filter((p) => p.asset_id === e.id && p.active);
    const open = jobs.filter((j) => j.asset_id === e.id && OPEN.includes(j.status));
    return h('li', null,
      h('div', { class: 'grow' },
        h('div', null, h('span', { class: 'ref' }, e.code), ' ', sname(e), e.status === 'out_of_service' ? [' ', h('span', { class: 'pill red' }, tx('outOfService'))] : null),
        h('div', { class: 'xs mut' }, [e.asset_type, e.site_name, e.location, [e.make, e.model].filter(Boolean).join(' '),
          pl.length ? `${tx('nextDue')}: ${d(pl.map((p) => p.next_due).sort()[0])}` : null, open.length ? `${open.length} ${tx('openJobs')}` : null].filter(Boolean).join(' · '))),
      h('div', { class: 'row' },
        h('button', { class: 'btn sm', onclick: () => newJob({ asset_id: e.id, site_id: e.site_id ?? '' }) }, t('newJob')),
        pl.length ? null : h('button', { class: 'btn sm ghost', onclick: () => editPlan(undefined, { asset_id: e.id }) }, tx('planFor'))));
  }));
}

function equipmentView() {
  const ql = q.toLowerCase();
  const list = equip.filter((e) => (!siteFilter || e.site_id === siteFilter)
    && (!ql || [e.code, e.name, e.name_th, e.asset_type, e.site_name, e.serial_no, e.model].some((v) => v && v.toLowerCase().includes(ql))));
  return [searchBar(true), card(`${tx('equipment')} (${list.length})`, list.length ? equipList(list) : h('div', { class: 'empty' }, tx('noEquip')), {
    flush: true, acts: [h('a', { class: 'btn sm', href: '../assets/#register' }, tx('openAssets'))],
  })];
}

// ---------- plans and checklists ----------
function planTable(list: Plan[]) {
  return h('div', { class: 'tw' }, h('table', { class: 't' },
    h('thead', null, h('tr', null, [t('code'), t('name'), t('every'), t('nextDue'), t('assignee')].map((x) => h('th', null, x)))),
    h('tbody', null, list.map((p) => h('tr', { class: 'r', onclick: () => editPlan(p) },
      h('td', null, h('span', { class: 'ref' }, p.code)),
      h('td', null, h('div', null, p.name), h('div', { class: 'mut xs' }, [p.asset_code, p.site_name, p.checklist_name].filter(Boolean).join(' · '))),
      h('td', { class: 'sm' }, `${p.every_n} ${t(everyKey(p.every_unit))}`),
      h('td', { class: `mono sm ${p.active && p.next_due < today() ? 'bad' : ''}` }, p.next_due),
      h('td', { class: 'sm' }, p.active ? (p.assignee_name ?? t('unassigned')) : h('span', { class: 'pill' }, '—')))))));
}

function plansView() {
  return [
    card(`${tx('plans')} (${plans.length})`, plans.length ? planTable(plans) : h('div', { class: 'empty' }, t('nothing')), {
      flush: true,
      acts: [h('button', { class: 'btn sm', onclick: async () => { if (!(await mfa())) return; const n = await rpc<number>('admin_run_pm', {}); toast(`${t('pmMade')}: ${n}`); await refresh(); } }, t('runPm'))],
    }),
    card(`${t('checklists')} (${checklists.length})`, checklists.length ? h('ul', { class: 'list' }, checklists.map((c) => h('li', { class: 'r', onclick: () => editChecklist(c) },
      h('div', { class: 'grow' }, h('div', { class: 'b' }, c.name), h('div', { class: 'xs mut' }, `${c.items.length} ${t('items')}`))))) :
      h('div', { class: 'empty' }, t('nothing')), { flush: true, acts: [h('button', { class: 'btn sm', onclick: () => editChecklist() }, '+ ' + t('add'))] }),
  ];
}

const siteOpts = (sel?: string | null) => [opt('', t('none'), !sel), ...fsites.map((s) => opt(s.id, `${s.code} · ${sname(s)}`, s.id === sel))];
const equipOpts = (sel?: string | null) => [opt('', t('none'), !sel), ...equip.map((a) => opt(a.id, `${a.code} · ${sname(a)}${a.site_name ? ' · ' + a.site_name : ''}`, a.id === sel))];
const peopleOpts = (sel?: string | null) => [opt('', t('none'), !sel), ...people.map((p) => opt(p.id, p.full_name, p.id === sel))];

function editPlan(p?: Plan, pre: { site_id?: string; asset_id?: string } = {}) {
  const f = {
    code: h('input', { value: p?.code ?? '', required: true, autocapitalize: 'characters' }),
    name: h('input', { value: p?.name ?? '', required: true }),
    asset_id: h('select', null, equipOpts(p?.asset_id ?? pre.asset_id)),
    site_id: h('select', null, siteOpts(p ? (p.asset_id ? null : p.site_id) : pre.site_id)),
    checklist_id: h('select', null, opt('', t('none'), !p?.checklist_id), checklists.map((c) => opt(c.id, c.name, c.id === p?.checklist_id))),
    every_n: h('input', { type: 'number', min: 1, max: 366, value: p?.every_n ?? 1, required: true }),
    every_unit: h('select', null, ['day', 'week', 'month', 'year'].map((u) => opt(u, t(everyKey(u)), u === (p?.every_unit ?? 'month')))),
    next_due: h('input', { type: 'date', value: p?.next_due ?? today(), required: true }),
    lead_days: h('input', { type: 'number', min: 0, max: 60, value: p?.lead_days ?? 3 }),
    assignee_id: h('select', null, peopleOpts(p?.assignee_id)),
    priority: h('select', null, ['low', 'normal', 'high', 'urgent'].map((x) => opt(x, t(prioKey(x)), x === (p?.priority ?? 'normal')))),
  };
  const active = h('input', { type: 'checkbox', checked: p ? p.active : true });
  const { close } = sheet(p ? `${t('edit')} · ${p.code}` : `${t('add')} · ${tx('plans')}`, [
    h('div', { class: 'fg' }, field(tx('planCode'), f.code), field(tx('planName'), f.name), field(tx('equipment'), f.asset_id), field(t('site'), f.site_id),
      field(t('checklist'), f.checklist_id), field(t('priority'), f.priority), field(t('every'), f.every_n), field(' ', f.every_unit),
      field(t('nextDue'), f.next_due), field(t('leadDays'), f.lead_days), field(t('assignee'), f.assignee_id),
      h('label', { class: 'fl chkline' }, active, ' ', t('active'))),
    people.length ? null : h('div', { class: 'mut sm' }, tx('noPeople')),
    h('div', { class: 'mut sm' }, tx('mfa')),
  ] as Node[], [h('button', { type: 'submit', class: 'btn p' }, t('save'))], async () => {
    if (!(await mfa())) return;
    const body: Record<string, unknown> = { id: p?.id ?? '', active: active.checked };
    for (const [k, el] of Object.entries(f)) body[k] = el.value.trim();
    try { await rpc('admin_save_plan', { p: body }); close(); toast(tx('saved')); await refresh(); } catch { /* shown */ }
  });
}

function editChecklist(c?: Checklist) {
  const name = h('input', { value: c?.name ?? '', required: true });
  const nameTh = h('input', { value: c?.name_th ?? '' });
  const rows = h('div', { class: 'items' });
  const kinds: [CItem['kind'], Key][] = [['check', 'kCheck'], ['number', 'kNumber'], ['text', 'kText'], ['choice', 'kChoice']];
  type RowEls = { label: HTMLInputElement; label_th: HTMLInputElement; kind: HTMLSelectElement; unit: HTMLInputElement; options: HTMLInputElement; required: HTMLInputElement; key?: string };
  const all: RowEls[] = [];
  const addRow = (it?: CItem) => {
    const r: RowEls = {
      label: h('input', { value: it?.label ?? '', placeholder: t('itemLabel'), required: true }),
      label_th: h('input', { value: it?.label_th ?? '', placeholder: t('nameTh') }),
      kind: h('select', null, kinds.map(([k, l]) => opt(k, t(l), k === (it?.kind ?? 'check')))),
      unit: h('input', { value: it?.unit ?? '', placeholder: t('unitOfMeasure') }),
      options: h('input', { value: (it?.options ?? []).join(', '), placeholder: t('options') }),
      required: h('input', { type: 'checkbox', checked: it ? it.required !== false : true }),
      key: it?.key,
    };
    all.push(r);
    const row = h('div', { class: 'itemrow' }, r.label, r.label_th, r.kind, r.unit, r.options, h('label', { class: 'chkline' }, r.required, ' ', t('required')),
      h('button', { type: 'button', class: 'btn sm ghost', onclick: () => { row.remove(); all.splice(all.indexOf(r), 1); } }, '✕'));
    rows.appendChild(row);
  };
  (c?.items ?? []).forEach(addRow);
  if (!c) addRow();
  const { close } = sheet(c ? `${t('edit')} · ${c.name}` : `${t('add')} · ${t('checklists')}`, [
    h('div', { class: 'fg' }, field(t('name'), name), field(t('nameTh'), nameTh)),
    h('div', { class: 'dsec' }, t('items')), rows,
    h('button', { type: 'button', class: 'btn sm', onclick: () => addRow() }, '+ ' + t('addItem')),
  ], [h('button', { type: 'submit', class: 'btn p' }, t('save'))], async () => {
    if (!(await mfa())) return;
    const items: CItem[] = all.map((r, i) => {
      const kind = r.kind.value as CItem['kind'];
      const it: CItem = { key: r.key ?? `i${Date.now().toString(36)}${i}`, label: r.label.value.trim(), kind, required: r.required.checked };
      if (r.label_th.value.trim()) it.label_th = r.label_th.value.trim();
      if (kind === 'number' && r.unit.value.trim()) it.unit = r.unit.value.trim();
      if (kind === 'choice') it.options = r.options.value.split(',').map((x) => x.trim()).filter(Boolean);
      return it;
    });
    try { await rpc('admin_save_checklist', { p: { id: c?.id ?? '', name: name.value.trim(), name_th: nameTh.value.trim(), items, active: true } }); close(); toast(tx('saved')); await refresh(); } catch { /* shown */ }
  });
}

// ---------- jobs ----------
function jobList(list: Job[]) {
  return h('ul', { class: 'list' }, list.map((j) => h('li', { class: 'r', onclick: () => showJob(j) },
    h('div', { class: 'grow' },
      h('div', null, h('span', { class: 'ref' }, j.ref), ' ', j.title),
      h('div', { class: 'xs mut' }, [t(`kind_${j.kind}` as Key), j.asset_code, j.site_name, j.assignee_name ?? t('unassigned'),
        j.due_on ? `${t('dueOn')} ${d(j.due_on)}` : null].filter(Boolean).join(' · '))),
    jobPill(j))));
}

function jobsView() {
  const ql = q.toLowerCase();
  const match = (j: Job) => (!siteFilter || j.site_id === siteFilter) && (!ql || [j.ref, j.title, j.asset_code, j.asset_name, j.site_name, j.assignee_name].some((v) => v && v.toLowerCase().includes(ql)));
  const open = jobs.filter((j) => (OPEN.includes(j.status) || j.status === 'done') && match(j));
  const closed = jobs.filter((j) => !OPEN.includes(j.status) && j.status !== 'done' && match(j));
  return [searchBar(true),
    card(`${t('allOpen')} (${open.length})`, open.length ? jobList(open) : h('div', { class: 'empty' }, t('nothing')), { flush: true }),
    card(`${t('recentClosed')} (${closed.length})`, closed.length ? jobList(closed) : h('div', { class: 'empty' }, t('nothing')), { flush: true })];
}

function answer(it: CItem, v: unknown) {
  if (v === undefined || v === null || v === '') return h('span', { class: 'mut' }, tx('notDone'));
  if (it.kind === 'check') return v === true ? h('span', { class: 'pill grn' }, t('ok')) : h('span', { class: 'pill red' }, t('notOk'));
  return h('span', null, `${String(v)}${it.unit ? ' ' + it.unit : ''}`);
}

function showJob(j: Job) {
  const photos = h('div', { class: 'photos' });
  (async () => {
    const { data } = await sb.from('photos').select('path').eq('entity', 'work_order').eq('entity_id', j.id);
    for (const p of (data ?? []) as { path: string }[]) {
      const { data: blob } = await sb.storage.from('field-photos').download(p.path);
      if (blob) photos.append(h('img', { src: URL.createObjectURL(blob), alt: '' }));
    }
  })();
  const assignee = h('select', null, peopleOpts(j.assignee_id));
  const note = h('textarea', { rows: 2 });
  const canCheck = j.status === 'done' && j.completed_by !== me.employee?.id;
  const items = Array.isArray(j.checklist) ? j.checklist : [];
  const { close } = sheet(`${j.ref} · ${j.title}`, [
    h('div', { class: 'row' }, jobPill(j), h('span', { class: 'pill' }, t(`kind_${j.kind}` as Key)), h('span', { class: 'pill' }, t(prioKey(j.priority)))),
    h('div', { class: 'fg' },
      ...[[tx('equipment'), j.asset_code ? `${j.asset_code} · ${j.asset_name ?? ''}` : null], [t('site'), j.site_name], [t('dueOn'), d(j.due_on)],
        [t('assignee'), j.assignee_name ?? t('unassigned')], [tx('created'), `${j.created_by_name ?? ''} · ${fmtDateTime(j.created_at, lang)}`],
        [tx('doneBy'), j.completed_at ? fmtDateTime(j.completed_at, lang) : null], [tx('checkedBy'), j.verified_at ? fmtDateTime(j.verified_at, lang) : null]]
        .filter(([, v]) => v).map(([l, v]) => h('div', { class: 'fl' }, h('label', null, l), h('div', null, v as string))),
      j.description ? h('div', { class: 'fl full' }, h('label', null, t('details')), h('div', null, j.description)) : null,
      j.verify_note ? h('div', { class: 'fl full' }, h('label', null, t('note')), h('div', null, j.verify_note)) : null),
    items.length ? [h('div', { class: 'dsec' }, tx('results')), h('ul', { class: 'list' }, items.map((it) => h('li', null,
      h('div', { class: 'grow' }, lang === 'th' && it.label_th ? it.label_th : it.label), answer(it, j.results?.[it.key]))))] : null,
    j.findings ? [h('div', { class: 'dsec' }, t('findings')), h('div', null, j.findings)] : null,
    photos,
    OPEN.includes(j.status) ? [h('div', { class: 'dsec' }, tx('assignTo')), h('div', { class: 'row' }, assignee,
      h('button', { type: 'button', class: 'btn sm', onclick: async () => {
        if (!(await mfa())) return;
        try { await rpc('fac_assign_work', { p_id: j.id, p_employee: assignee.value || null }); close(); toast(tx('saved')); await refresh(); } catch { /* shown */ }
      } }, t('assign')))] : null,
    canCheck ? [h('div', { class: 'mut sm' }, tx('mfa')), field(tx('verifyNote'), note, { full: true })] : null,
  ] as Node[], [
    OPEN.includes(j.status) ? h('button', { type: 'button', class: 'btn d', onclick: async () => {
      const why = prompt(t('cancelWhy')); if (!why) return;
      if (!(await mfa())) return;
      try { await rpc('admin_cancel_work', { p_id: j.id, p_reason: why }); close(); toast(tx('saved')); await refresh(); } catch { /* shown */ }
    } }, t('cancelJob')) : null,
    canCheck ? h('button', { type: 'button', class: 'btn', onclick: async () => {
      if (!note.value.trim()) { toast(tx('verifyNote'), 'err'); note.focus(); return; }
      if (!(await mfa())) return;
      try { await rpc('fac_verify_work', { p_id: j.id, p_ok: false, p_note: note.value.trim() }); close(); toast(tx('sentBack')); await refresh(); } catch { /* shown */ }
    } }, tx('verifyBack')) : null,
    canCheck ? h('button', { type: 'button', class: 'btn p', onclick: async () => {
      if (!(await mfa())) return;
      try { await rpc('fac_verify_work', { p_id: j.id, p_ok: true, p_note: note.value.trim() || null }); close(); toast(tx('verified')); await refresh(); } catch { /* shown */ }
    } }, tx('verifyOk')) : null,
  ] as Node[]);
}

function newJob(pre: { site_id?: string; asset_id?: string } = {}) {
  const f = {
    title: h('input', { required: true, minlength: 3 }),
    kind: h('select', null, ['inspection', 'corrective', 'pm'].map((k) => opt(k, t(`kind_${k}` as Key), k === (pre.asset_id ? 'corrective' : 'inspection')))),
    asset_id: h('select', null, equipOpts(pre.asset_id)),
    site_id: h('select', null, siteOpts(pre.site_id)),
    checklist_id: h('select', null, opt('', t('none'), true), checklists.map((c) => opt(c.id, c.name, false))),
    due_on: h('input', { type: 'date' }),
    assignee_id: h('select', null, peopleOpts()),
    priority: h('select', null, ['low', 'normal', 'high', 'urgent'].map((x) => opt(x, t(prioKey(x)), x === 'normal'))),
    description: h('textarea', { rows: 3 }),
  };
  f.asset_id.addEventListener('change', () => { const a = equip.find((x) => x.id === f.asset_id.value); if (a?.site_id) f.site_id.value = a.site_id; });
  const { close } = sheet(t('newJob'), [h('div', { class: 'fg' },
    field(t('title'), f.title, { full: true }), field(t('kind'), f.kind), field(t('priority'), f.priority), field(tx('equipment'), f.asset_id), field(t('site'), f.site_id),
    field(t('checklist'), f.checklist_id), field(t('dueOn'), f.due_on), field(t('assignee'), f.assignee_id), field(t('details'), f.description, { full: true })),
    people.length ? null : h('div', { class: 'mut sm' }, tx('noPeople'))] as Node[],
  [h('button', { type: 'submit', class: 'btn p' }, t('save'))], async () => {
    if (!(await mfa())) return;
    const p: Record<string, string> = {};
    for (const [k, el] of Object.entries(f)) p[k] = el.value.trim();
    try { await rpc('admin_new_work', { p }); close(); toast(tx('saved')); await refresh(); } catch { /* shown */ }
  });
}

start().catch((e) => mount(root, h('div', { class: 'auth' }, h('div', { class: 'box' }, errText(e), h('button', { class: 'go', onclick: () => location.reload() }, t('retry'))))));
