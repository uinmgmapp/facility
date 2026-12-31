import './shared/fonts';
import './shared/styles.css';
import './app.css';
import { sb, whoami, errText, type Whoami, can, owners, keptIn } from './shared/supabase';
import { requireSession, ensureMfa, signOut, notice } from './shared/auth';
import { h, mount, toast, fmtDate, fmtDateTime } from './shared/ui';
import { t, lang, type Key } from './shared/i18n';
import { shell, card, field, sheet } from './shared/shell';
import { navGroups } from './shared/nav';
import { tx, type TKey } from './text';
import QRCode from 'qrcode';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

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
type Visitor = { id: string; ref: string; site_id: string; site_code: string; site_name: string; full_name: string; company: string | null; phone: string | null;
  purpose: string | null; host_id: string | null; host_name: string | null; expected_on: string; status: 'expected' | 'in' | 'out' | 'cancelled'; badge_no: string | null;
  id_checked: boolean; checked_in_at: string | null; checked_out_at: string | null; note: string | null; created_by_name: string | null };
type KeyItem = { id: string; code: string; kind: string; label: string; site_id: string | null; site_code: string | null; site_name: string | null; area: string | null;
  status: string; note: string | null; issue_id: string | null; holder_id: string | null; holder_name: string | null; holder_status: string | null; issued_at: string | null; due_back: string | null };
type LeaverKey = { issue_id: string; key_code: string; key_label: string; employee_name: string; left_on: string | null; issued_at: string };
type Checkpoint = { id: string; site_id: string; site_code: string; site_name: string; code: string; name: string; location: string | null; active: boolean };
type Route = { id: string; site_id: string; site_code: string; site_name: string; name: string; checkpoints: string[]; times: string[]; days: number[]; window_min: number; active: boolean };
type Round = { route_id: string; route_name: string; site_id: string; site_code: string; site_name: string; round_at: string; starts: string; ends: string; total: number; scanned: number; state: 'done' | 'missed' | 'now' | 'later' };
type Scan = { id: string; checkpoint_code: string; checkpoint_name: string; site_id: string; employee_name: string; scanned_at: string; device_time: string | null; note: string | null; abnormal: boolean };
type Emp = { id: string; full_name: string };
type StockItem = { id: string; code: string; name: string; name_th: string | null; category: string; variant: string | null; unit: string; min_qty: number;
  can_request: boolean; active: boolean; note: string | null; on_hand: number | null };
type StockLevel = { item_id: string; site_id: string; site_code: string; on_hand: number };
type SRLine = { id: string; item_id: string; code: string; name: string; name_th: string | null; variant: string | null; unit: string; qty: number; issued_qty: number };
type StockReq = { id: string; ref: string; employee_id: string; employee_name: string | null; site_id: string; site_code: string; status: string; note: string | null;
  reason: string | null; created_at: string; handled_by_name: string | null; handled_at: string | null; lines: SRLine[] };
type StockMove = { id: string; item_name: string; variant: string | null; site_id: string; site_code: string; qty: number; kind: string; employee_name: string | null;
  request_ref: string | null; note: string | null; created_by_name: string | null; created_at: string };
type LowItem = { item_id: string; code: string; name: string; variant: string | null; unit: string; min_qty: number; on_hand: number };

const TABS = ['dashboard', 'work', 'sites', 'equipment', 'plans', 'jobs', 'visitors', 'keys', 'patrols', 'stock', 'archive'] as const;
const SIDE: readonly string[] = ['dashboard', 'work'];
type Tab = typeof TABS[number];
const OPEN = ['open', 'in_progress', 'on_hold'];

const root = document.getElementById('app')!;
let me: Whoami;
/** The page in the address: Self/Team in the menu opens the overview, shown as #team (old #dashboard links still work). */
const hashKey = () => { const k = location.hash.slice(1); return k === 'team' ? 'dashboard' : k; };
let tab: Tab = (TABS as readonly string[]).includes(hashKey()) ? hashKey() as Tab : 'dashboard';
let fsites: FSite[] = [], equip: Equip[] = [], plans: Plan[] = [], checklists: Checklist[] = [], jobs: Job[] = [], people: Person[] = [];
let siteOpen: FSite | null = null;
type SiteDet = { id: string; code: string; name: string; name_th: string | null; site_type: string | null; status: string; active: boolean; unit_name: string | null;
  address: string | null; province: string | null; postcode: string | null; country: string | null; lat: number | null; lng: number | null;
  criticality: string | null; manager_id: string | null; manager_name: string | null; description: string | null; ownership: string | null; landlord: string | null;
  lease_end: string | null; floor_area: number | null; floors: string | null; people_count: number | null; hours: string | null; measures: string[];
  last_drill: string | null; last_inspection: string | null; contacts: { name: string; role: string; phone: string }[]; notes: string | null;
  visitors_in: number; keys_out: number; checkpoints: number };
let sdet: SiteDet[] = [];
type Box = { id: string; code: string; title: string; unit_id: string | null; unit_name: string | null; site_id: string | null; site_code: string | null; room: string | null;
  shelf: string | null; contents: string | null; doc_from: string | null; doc_to: string | null; destroy_after: string | null; status: string; note: string | null;
  holder_name: string | null; out_at: string | null; due_back: string | null; destroy_id: string | null; destroy_status: string | null; destroy_requested_by: string | null;
  destroy_requested_by_name: string | null; destroy_reason: string | null; destroy_decided_by_name: string | null; destroyed_on: string | null };
type Loan = { id: string; box_id: string; box_code: string; box_title: string; employee_name: string; out_at: string; returned_at: string | null };
type DestroyRec = { id: string; box_code: string; box_title: string; destroyed_on: string; method: string; witness: string | null; decided_by_name: string | null };
let boxes: Box[] = [], loanHist: Loan[] = [], destroyHist: DestroyRec[] = [], units: { id: string; name: string }[] = [];
let visitors: Visitor[] = [], keys: KeyItem[] = [], leaverKeys: LeaverKey[] = [], cps: Checkpoint[] = [], routes: Route[] = [], rounds: Round[] = [], scans: Scan[] = [], emps: Emp[] = [];
let stockItems: StockItem[] = [], stockLevels: StockLevel[] = [], stockReqs: StockReq[] = [], stockMoves: StockMove[] = [], lowStock: LowItem[] = [];
let vDay = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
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
const goTab = (k: Tab) => { tab = k; siteOpen = null; planOpen = null; history.replaceState(null, '', '#' + k); render(); };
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

let own: Record<string, string> = {};

async function loadAll() {
  own = await owners();
  const since = new Date(Date.now() - 60 * 864e5).toISOString();
  const [s, e, p, c, j, pp, vi, ky, lk, cp, ro, rd, sc, em, si, sl, sr, sm, lo, sd, bx, ln, dh, un, fp, fn] = await Promise.all([
    sb.rpc('fac_sites'),
    sb.from('assets').select('id, code, name, name_th, site_id, site_name, location, make, model, serial_no, criticality, status, asset_type, group_code')
      .eq('group_code', 'GA').neq('status', 'retired').order('code').limit(5000),
    sb.from('pm_plans').select('*').eq('team', 'facility').order('next_due'),
    sb.from('checklists').select('*').eq('team', 'facility').order('name'),
    sb.from('work_orders').select('*').eq('team', 'facility').or(`status.in.(open,in_progress,on_hold,done),updated_at.gte.${since}`).order('created_at', { ascending: false }).limit(1000),
    sb.rpc('fac_people'),
    sb.from('visitors').select('*').or(`expected_on.eq.${vDay},status.in.(expected,in)`).order('expected_on').order('created_at').limit(1000),
    sb.from('keys').select('*').order('code').limit(5000),
    sb.rpc('fac_leaver_keys'),
    sb.from('checkpoints').select('*').order('code'),
    sb.from('patrol_routes').select('*').order('name'),
    sb.rpc('patrol_today'),
    sb.from('patrol_scans').select('id, checkpoint_code, checkpoint_name, site_id, employee_name, scanned_at, device_time, note, abnormal').order('scanned_at', { ascending: false }).limit(50),
    sb.rpc('fac_staff'),
    sb.from('stock_items').select('*').order('category').order('name').order('variant'),
    sb.from('stock_levels').select('item_id, site_id, site_code, on_hand'),
    sb.from('stock_requests').select('*').or(`status.eq.pending,created_at.gte.${since}`).order('created_at', { ascending: false }).limit(500),
    sb.from('stock_moves').select('id, item_name, variant, site_id, site_code, qty, kind, employee_name, request_ref, note, created_by_name, created_at').order('created_at', { ascending: false }).limit(100),
    sb.rpc('stock_low'),
    sb.rpc('fac_site_details'),
    sb.from('archive_boxes').select('*').order('code').limit(5000),
    sb.from('archive_loans').select('id, box_id, box_code, box_title, employee_name, out_at, returned_at').order('out_at', { ascending: false }).limit(300),
    sb.from('archive_destroy').select('id, box_code, box_title, destroyed_on, method, witness, decided_by_name').eq('status', 'done').order('destroyed_on', { ascending: false }).limit(100),
    sb.from('units').select('id, name').order('name'),
    sb.from('floor_plans').select('*').order('level'),
    sb.from('floor_pins').select('*'),
  ]);
  for (const r of [s, e, p, c, j, pp, vi, ky, lk, cp, ro, rd, sc, si, sl, sr, sm, lo, sd, bx, ln, dh, fp, fn]) if (r.error) throw r.error;
  fplans = fp.data as FPlan[]; fpins = (fn.data as FPin[]).map((x) => ({ ...x, x: Number(x.x), y: Number(x.y) }));
  boxes = bx.data as Box[]; loanHist = ln.data as Loan[]; destroyHist = dh.data as DestroyRec[]; units = (un.data ?? []) as { id: string; name: string }[];
  sdet = sd.data as SiteDet[];
  stockItems = si.data as StockItem[]; stockLevels = sl.data as StockLevel[]; stockReqs = sr.data as StockReq[]; stockMoves = sm.data as StockMove[]; lowStock = lo.data as LowItem[];
  visitors = vi.data as Visitor[]; keys = ky.data as KeyItem[]; leaverKeys = lk.data as LeaverKey[]; cps = cp.data as Checkpoint[];
  routes = ro.data as Route[]; rounds = rd.data as Round[]; scans = sc.data as Scan[]; emps = (em.data ?? []) as Emp[];
  fsites = s.data as FSite[]; equip = e.data as Equip[]; plans = p.data as Plan[]; checklists = c.data as Checklist[]; jobs = j.data as Job[]; people = pp.data as Person[];
  if (siteOpen) siteOpen = fsites.find((x) => x.id === siteOpen!.id) ?? null;
  if (planOpen) planOpen = fplans.find((x) => x.id === planOpen!.id) ?? null;
}
async function refresh() { await loadAll(); render(); }

// what the person may do here (Admin > Users Management > Roles & rights)
const may = (r: string) => can(me, 'facility', r);
const newRight = (): string | null => (tab === 'plans' ? 'pm.edit' : tab === 'visitors' ? null : tab === 'keys' ? 'key.edit' : tab === 'patrols' ? 'patrol.edit'
  : tab === 'stock' ? 'stock.items' : tab === 'archive' ? 'archive.edit' : 'work.manage');

function render() {
  const waiting = toCheck().length + stockReqs.filter((r) => r.status === 'pending').length + destroyWaiting().length;
  const view = shell({
    root, active: tab === 'dashboard' ? 'dash' : tab === 'work' ? 'work' : 'facility', brand: tx('title'),
    groups: navGroups(me, '../', { dash: { href: undefined, onclick: () => goTab('dashboard') }, work: { href: undefined, onclick: () => goTab('work'), count: waiting || undefined } }),
    title: planOpen ? `${planOpen.site_code} · ${planOpen.name}` : siteOpen ? `${siteOpen.code} · ${sname(siteOpen)}` : tx(tab), crumb: tx('title'), user: me.employee?.email ?? '', onLang: render, tab,
    acts: [newRight() === null || may(newRight()!) ? h('button', { class: 'btn p', onclick: () => (tab === 'plans' ? editPlan() : tab === 'visitors' ? editVisitor() : tab === 'keys' ? editKey()
      : tab === 'patrols' ? (pTab === 'routes' ? editRoute() : editCheckpoint()) : tab === 'stock' ? editItem() : tab === 'archive' ? editBox() : newJob()) }, '+ ' + (tab === 'plans' ? t('add') : tab === 'visitors' ? tx('newVisitor') : tab === 'keys' ? tx('newKey')
      : tab === 'patrols' ? (pTab === 'routes' ? tx('newRoute') : tx('newCheckpoint')) : tab === 'stock' ? tx('newItem') : tab === 'archive' ? tx('newBox') : t('newJob'))) : null].filter(Boolean) as Node[],
    tabs: TABS.filter((k) => !SIDE.includes(k)).map((k) => ({ key: k, label: tx(k), icon: k === 'archive' ? 'box' : undefined, onclick: () => goTab(k) })),
  });
  mount(view, planOpen ? planView(planOpen) : siteOpen ? siteView(siteOpen) : tab === 'dashboard' ? dashboardView() : tab === 'work' ? workView() : tab === 'sites' ? sitesView()
    : tab === 'equipment' ? equipmentView() : tab === 'plans' ? plansView() : tab === 'visitors' ? visitorsView() : tab === 'keys' ? keysView()
    : tab === 'patrols' ? patrolsView() : tab === 'stock' ? stockView() : tab === 'archive' ? archiveView() : jobsView());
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
      kpi(equip.length, tx('kpiEquip'), '', () => goTab('equipment')),
      kpi(visitors.filter((v) => v.status === 'in').length, tx('kpiVisitors'), '', () => goTab('visitors')),
      kpi(rounds.filter((r) => r.state === 'missed').length, tx('kpiMissed'), rounds.some((r) => r.state === 'missed') ? 'red' : '', () => goTab('patrols')),
      kpi(leaverKeys.length, tx('kpiLeaverKeys'), leaverKeys.length ? 'red' : '', () => goTab('keys')),
      kpi(stockReqs.filter((r) => r.status === 'pending').length, tx('srWaiting'), '', () => goTab('stock')),
      kpi(lowStock.length, tx('lowStock'), lowStock.length ? 'red' : '', () => goTab('stock')),
      kpi(dueToDestroy().length, tx('bDue'), dueToDestroy().length ? 'amb' : '', () => { aTab = 'destroy'; goTab('archive'); }),
      kpi(loansLate().length, tx('boxesLate'), loansLate().length ? 'red' : '', () => { aTab = 'loans'; goTab('archive'); })),
    h('div', { class: 'banner info' }, tx('movedHelp')),
    busy.length ? card(tx('sites'), siteList(busy), { flush: true }) : null,
    over.length ? card(`${tx('overdueJobs')} (${over.length})`, jobList(over), { flush: true }) : null,
  ];
}

// ---------- my work ----------
function workView() {
  const chk = toCheck(), over = jobs.filter(isOver), un = jobs.filter((j) => OPEN.includes(j.status) && !j.assignee_id);
  const missed = rounds.filter((r) => r.state === 'missed');
  const srs = stockReqs.filter((r) => r.status === 'pending');
  const dw = destroyWaiting(), ll = loansLate();
  if (!chk.length && !over.length && !un.length && !missed.length && !leaverKeys.length && !srs.length && !lowStock.length && !dw.length && !ll.length) return h('div', { class: 'empty' }, tx('allClear'));
  return [
    dw.length ? card(`${tx('approveDestroy')} (${dw.length})`, boxList(dw), { flush: true }) : null,
    ll.length ? card(`${tx('boxesLate')} (${ll.length})`, boxList(ll), { flush: true }) : null,
    srs.length ? card(`${tx('srWaiting')} (${srs.length})`, stockRequestList(srs), { flush: true }) : null,
    lowStock.length ? card(`${tx('lowStock')} (${lowStock.length})`, h('ul', { class: 'list' }, lowStock.map((l) => h('li', { class: 'r', onclick: () => goTab('stock') }, h('div', { class: 'grow' }, iname(l)), h('span', { class: 'pill red' }, `${l.on_hand} / ${l.min_qty}`)))), { flush: true }) : null,
    missed.length ? card(`${tx('missedRounds')} (${missed.length})`, roundList(missed), { flush: true }) : null,
    leaverKeys.length ? card(`${tx('leaverKeys')} (${leaverKeys.length})`, leaverKeyList(), { flush: true }) : null,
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

function siteView(s: FSite) {
  const eq = equip.filter((e) => e.site_id === s.id);
  const pl = plans.filter((p) => p.site_id === s.id || (p.asset_id && eq.some((e) => e.id === p.asset_id)));
  const jb = jobs.filter((j) => j.site_id === s.id);
  const open = jb.filter((j) => OPEN.includes(j.status) || j.status === 'done'), closed = jb.filter((j) => !open.includes(j)).slice(0, 15);
  return [
    h('div', { class: 'filters' }, h('button', { class: 'btn', onclick: () => { siteOpen = null; render(); } }, '← ' + tx('back')),
      own.sites === 'facility' && may('site.edit') ? h('button', { class: 'btn', onclick: () => siteCoreForm(s.id) }, lang === 'th' ? 'แก้ไขข้อมูลสถานที่' : 'Edit site') : null,
      h('button', { class: 'btn', onclick: () => newJob({ site_id: s.id }) }, '+ ' + t('newJob')),
      h('button', { class: 'btn', onclick: () => editPlan(undefined, { site_id: s.id }) }, '+ ' + tx('planFor'))),
    h('div', { class: 'kpis' }, kpi(s.equipment, tx('kpiEquip')), kpi(s.open_jobs, tx('kpiOpen')), kpi(s.overdue, tx('kpiOverdue'), s.overdue ? 'red' : ''),
      kpi(s.to_check, tx('kpiCheck'), s.to_check ? 'amb' : ''),
      kpi(sdet.find((x) => x.id === s.id)?.visitors_in ?? 0, tx('kpiVisitors'), '', () => { siteOpen = null; siteFilter = s.id; goTab('visitors'); }),
      kpi(sdet.find((x) => x.id === s.id)?.keys_out ?? 0, tx('keysOut'), '', () => { siteOpen = null; siteFilter = s.id; goTab('keys'); }),
      kpi(sdet.find((x) => x.id === s.id)?.checkpoints ?? 0, tx('checkpoints'), '', () => { siteOpen = null; siteFilter = s.id; goTab('patrols'); })),
    h('div', { class: 'mut sm' }, [s.site_type, `${tx('nextDue')}: ${s.next_due ? d(s.next_due) : '—'}`, `${tx('lastDone')}: ${s.last_done ? d(s.last_done) : tx('never')}`].filter(Boolean).join(' · ')),
    card(`${tx('jobsAt')} (${open.length})`, open.length ? jobList(open) : h('div', { class: 'empty' }, t('nothing')), { flush: true }),
    card(`${tx('equipAt')} (${eq.length})`, eq.length ? equipList(eq) : h('div', { class: 'empty' }, tx('noEquip')), { flush: true }),
    card(`${tx('plansAt')} (${pl.length})`, pl.length ? planTable(pl) : h('div', { class: 'empty' }, t('nothing')), { flush: true }),
    closed.length ? card(tx('recentAt'), jobList(closed), { flush: true }) : null,
    floorPlansCard(s.id),
    ...(sdet.find((x) => x.id === s.id) ? siteProfileCards(sdet.find((x) => x.id === s.id)!) : []),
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
    return h('li', { class: own.assets === 'facility' && may('pm.edit') ? 'r' : '', onclick: (ev: Event) => { if ((ev.target as HTMLElement).closest('button,a')) return; if (own.assets === 'facility' && may('pm.edit')) equipForm(e); } },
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
  // equipment belongs to Assets while it is on; Facility keeps it only while Assets is off
  const mine = own.assets === 'facility' && may('pm.edit');
  return [own.assets === 'assets' ? h('div', { class: 'banner info' }, keptIn('assets', lang)) : null, searchBar(true),
    card(`${tx('equipment')} (${list.length})`, list.length ? equipList(list) : h('div', { class: 'empty' }, tx('noEquip')), {
    flush: true, acts: mine ? [h('button', { class: 'btn sm p', onclick: () => equipForm() }, '+ ' + (lang === 'th' ? 'เพิ่มอุปกรณ์' : 'Add equipment'))]
      : own.assets === 'assets' ? [h('a', { class: 'btn sm', href: '../assets/#register' }, tx('openAssets'))] : [],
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
    try { const r = await rpc<{ jobs_made?: number }>('admin_save_plan', { p: body }); close(); toast(r?.jobs_made ? tx('jobMadeNow') : tx('saved')); await refresh(); } catch { /* shown */ }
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

// ---------- printing (badges and checkpoint QR codes) ----------
function printNodes(nodes: Node[]) {
  const box = h('div', { class: 'printbox' }, nodes);
  document.body.appendChild(box);
  document.body.classList.add('printing');
  window.addEventListener('afterprint', () => { box.remove(); document.body.classList.remove('printing'); }, { once: true });
  window.print();
}
const qrImg = async (text: string, cls: string) => h('img', { class: cls, alt: text, src: await QRCode.toDataURL(text, { margin: 1, width: 280, errorCorrectionLevel: 'M' }) });

// ---------- visitors ----------
const vPill = (v: Visitor) => h('span', { class: `pill ${v.status === 'in' ? 'grn' : v.status === 'expected' ? 'amb' : ''}` },
  tx(({ expected: 'vExpected', in: 'vIn', out: 'vOut', cancelled: 'vCancelled' } as const)[v.status]));
const tm = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '');

function visitorList(list: Visitor[]) {
  return h('ul', { class: 'list' }, list.map((v) => h('li', { class: 'r', onclick: () => showVisitor(v) },
    h('div', { class: 'grow' },
      h('div', null, h('b', null, v.full_name), v.company ? ` · ${v.company}` : '', v.badge_no ? [' ', h('span', { class: 'pill' }, v.badge_no)] : null),
      h('div', { class: 'xs mut' }, [v.ref, v.site_code, v.host_name ? `${tx('host')}: ${v.host_name}` : null, v.purpose,
        v.expected_on !== vDay ? d(v.expected_on) : null, v.checked_in_at ? `${tx('inAt')} ${tm(v.checked_in_at)}` : null,
        v.checked_out_at ? `${tx('outAt')} ${tm(v.checked_out_at)}` : null].filter(Boolean).join(' · '))),
    vPill(v))));
}

function visitorsView() {
  const day = h('input', { type: 'date', value: vDay, onchange: async (e: Event) => { vDay = (e.target as HTMLInputElement).value || vDay; await refresh(); } });
  const ql = q.toLowerCase();
  const m = (v: Visitor) => (!siteFilter || v.site_id === siteFilter) && (!ql || [v.full_name, v.company, v.host_name, v.ref, v.badge_no].some((x) => x && x.toLowerCase().includes(ql)));
  const inside = visitors.filter((v) => v.status === 'in' && m(v));
  const expected = visitors.filter((v) => v.status === 'expected' && v.expected_on <= vDay && m(v));
  const later = visitors.filter((v) => v.status === 'expected' && v.expected_on > vDay && m(v));
  const gone = visitors.filter((v) => (v.status === 'out' || v.status === 'cancelled') && v.expected_on === vDay && m(v));
  const bar = searchBar(true); bar.prepend(day);
  return [bar,
    card(`${tx('vIn')} (${inside.length})`, inside.length ? visitorList(inside) : h('div', { class: 'empty' }, t('nothing')), { flush: true }),
    card(`${tx('vExpected')} (${expected.length})`, expected.length ? visitorList(expected) : h('div', { class: 'empty' }, t('nothing')), { flush: true }),
    later.length ? card(`${tx('vExpected')} · ${t('nextDue')} (${later.length})`, visitorList(later), { flush: true }) : null,
    gone.length ? card(`${tx('vOut')} (${gone.length})`, visitorList(gone), { flush: true }) : null];
}

function editVisitor(v?: Visitor) {
  const f = {
    full_name: h('input', { value: v?.full_name ?? '', required: true }),
    company: h('input', { value: v?.company ?? '' }),
    phone: h('input', { value: v?.phone ?? '', type: 'tel' }),
    purpose: h('input', { value: v?.purpose ?? '' }),
    site_id: h('select', { required: true }, fsites.map((s) => opt(s.id, `${s.code} · ${sname(s)}`, s.id === (v?.site_id ?? siteFilter)))),
    host_id: h('select', null, opt('', t('none'), !v?.host_id), emps.map((e) => opt(e.id, e.full_name, e.id === v?.host_id))),
    expected_on: h('input', { type: 'date', value: v?.expected_on ?? vDay }),
    note: h('input', { value: v?.note ?? '' }),
  };
  const now = h('input', { type: 'checkbox', checked: !v });
  const badge = h('input', { value: '' }), idc = h('input', { type: 'checkbox' });
  const nowBox = h('div', { class: 'fg' }, field(tx('badgeNo'), badge), h('label', { class: 'fl chkline' }, idc, ' ', tx('idChecked')));
  now.addEventListener('change', () => nowBox.classList.toggle('hide', !now.checked));
  const { close } = sheet(v ? `${t('edit')} · ${v.ref}` : tx('newVisitor'), [
    h('div', { class: 'fg' }, field(tx('vName'), f.full_name), field(tx('company'), f.company), field(tx('phone'), f.phone), field(tx('purpose'), f.purpose),
      field(t('site'), f.site_id), field(tx('host'), f.host_id), field(tx('visitDate'), f.expected_on), field(t('note'), f.note)),
    v ? null : h('label', { class: 'chkline' }, now, ' ', tx('walkIn')), v ? null : nowBox,
    h('div', { class: 'mut sm' }, tx('idHelp')),
  ] as Node[], [h('button', { type: 'submit', class: 'btn p' }, t('save'))], async () => {
    const p: Record<string, unknown> = { id: v?.id ?? '' };
    for (const [k, el] of Object.entries(f)) p[k] = el.value.trim();
    if (!v && now.checked) { p.check_in = true; p.badge_no = badge.value.trim(); p.id_checked = idc.checked; }
    try { const r = await rpc<Visitor>('visitor_save', { p }); close(); toast(tx('saved')); await refresh();
      if (!v && now.checked) { const nv = visitors.find((x) => x.id === r.id); if (nv) printBadge(nv); } } catch { /* shown */ }
  });
}

function showVisitor(v: Visitor) {
  const badge = h('input', { value: v.badge_no ?? '' }), idc = h('input', { type: 'checkbox', checked: v.id_checked });
  const { close } = sheet(`${v.ref} · ${v.full_name}`, [
    h('div', { class: 'row' }, vPill(v), v.id_checked ? h('span', { class: 'pill grn' }, tx('idChecked')) : null),
    h('div', { class: 'fg' }, ...[[tx('company'), v.company], [tx('phone'), v.phone], [tx('purpose'), v.purpose], [t('site'), `${v.site_code} · ${v.site_name}`],
      [tx('host'), v.host_name], [tx('visitDate'), d(v.expected_on)], [tx('badgeNo'), v.badge_no], [tx('inAt'), v.checked_in_at ? fmtDateTime(v.checked_in_at, lang) : null],
      [tx('outAt'), v.checked_out_at ? fmtDateTime(v.checked_out_at, lang) : null], [t('note'), v.note]]
      .filter(([, x]) => x).map(([l, x]) => h('div', { class: 'fl' }, h('label', null, l), h('div', null, x as string)))),
    v.status === 'expected' ? [h('div', { class: 'dsec' }, tx('checkIn')), h('div', { class: 'fg' }, field(tx('badgeNo'), badge), h('label', { class: 'fl chkline' }, idc, ' ', tx('idChecked'))),
      h('div', { class: 'mut sm' }, tx('idHelp'))] : null,
  ] as Node[], [
    v.status === 'expected' ? h('button', { type: 'button', class: 'btn d', onclick: async () => { try { await rpc('visitor_cancel', { p_id: v.id }); close(); await refresh(); } catch { /* shown */ } } }, tx('cancelVisit')) : null,
    v.status === 'expected' ? h('button', { type: 'button', class: 'btn', onclick: () => { close(); editVisitor(v); } }, t('edit')) : null,
    v.status === 'in' ? h('button', { type: 'button', class: 'btn', onclick: () => printBadge(v) }, tx('printBadge')) : null,
    v.status === 'expected' ? h('button', { type: 'button', class: 'btn p', onclick: async () => {
      try { await rpc('visitor_check_in', { p_id: v.id, p_badge: badge.value.trim(), p_id_checked: idc.checked }); close(); toast(tx('saved')); await refresh();
        const nv = visitors.find((x) => x.id === v.id); if (nv) printBadge(nv); } catch { /* shown */ } } }, tx('checkIn')) : null,
    v.status === 'in' ? h('button', { type: 'button', class: 'btn p', onclick: async () => { try { await rpc('visitor_check_out', { p_id: v.id }); close(); toast(tx('saved')); await refresh(); } catch { /* shown */ } } }, tx('checkOut')) : null,
  ] as Node[]);
}

async function printBadge(v: Visitor) {
  printNodes([h('div', { class: 'vbadge' },
    h('div', { class: 'vb-top' }, tx('visitorBadge')),
    h('div', { class: 'vb-name' }, v.full_name), v.company ? h('div', { class: 'vb-co' }, v.company) : null,
    h('div', { class: 'vb-row' }, await qrImg(v.ref, 'vb-qr'), h('div', null,
      h('div', null, `${tx('host')}: ${v.host_name ?? '—'}`), h('div', null, `${v.site_code} · ${d(v.expected_on)}`),
      h('div', { class: 'vb-ref' }, v.ref), v.badge_no ? h('div', null, `${tx('badgeNo')}: ${v.badge_no}`) : null)))]);
}

// ---------- keys and cards ----------
const kindKey = (k: string) => (({ card: 'kCard', key: 'kKey', remote: 'kRemote', other: 'kOther' } as Record<string, TKey>)[k] ?? 'kOther');
const keyPill = (k: KeyItem) => h('span', { class: `pill ${k.status === 'available' ? 'grn' : k.status === 'issued' ? (k.holder_status === 'left' ? 'red' : 'blu') : k.status === 'lost' ? 'red' : ''}` },
  tx(({ available: 'kAvailable', issued: 'kIssued', lost: 'kLost', retired: 'kRetired' } as Record<string, TKey>)[k.status] ?? 'kAvailable'));

function leaverKeyList() {
  return h('ul', { class: 'list' }, leaverKeys.map((l) => h('li', null,
    h('div', { class: 'grow' }, h('div', null, h('b', null, l.employee_name), ` · `, h('span', { class: 'ref' }, l.key_code), ` ${l.key_label}`),
      h('div', { class: 'xs mut' }, `${t('leftStatus')} ${d(l.left_on)} · ${tx('since')} ${d(l.issued_at)}`)),
    h('button', { class: 'btn sm', onclick: () => returnKey(l.issue_id, false) }, tx('returnKey')),
    h('button', { class: 'btn sm d', onclick: () => returnKey(l.issue_id, true) }, tx('lostKey')))));
}

async function returnKey(issue: string, lost: boolean) {
  if (!(await mfa())) return;
  try { await rpc('key_return', { p_issue: issue, p_lost: lost, p_note: null }); toast(tx('saved')); await refresh(); } catch { /* shown */ }
}

function keysView() {
  const ql = q.toLowerCase();
  const list = keys.filter((k) => (!siteFilter || k.site_id === siteFilter)
    && (!ql || [k.code, k.label, k.area, k.holder_name].some((x) => x && x.toLowerCase().includes(ql))));
  return [searchBar(true),
    leaverKeys.length ? card(`${tx('leaverKeys')} (${leaverKeys.length})`, leaverKeyList(), { flush: true }) : null,
    card(`${tx('keys')} (${list.length})`, list.length ? h('div', { class: 'tw' }, h('table', { class: 't' },
      h('thead', null, h('tr', null, [tx('keyNo'), tx('keyName'), t('site'), tx('holder'), tx('status'), ''].map((x) => h('th', null, x)))),
      h('tbody', null, list.map((k) => h('tr', null,
        h('td', null, h('span', { class: 'ref' }, k.code), h('div', { class: 'xs mut' }, tx(kindKey(k.kind)))),
        h('td', null, k.label, k.area ? h('div', { class: 'xs mut' }, k.area) : null),
        h('td', { class: 'sm' }, k.site_code ?? ''),
        h('td', { class: 'sm' }, k.holder_name ? [k.holder_name, h('div', { class: 'xs mut' }, `${tx('since')} ${d(k.issued_at)}${k.due_back ? ' · ' + tx('dueBack') + ' ' + d(k.due_back) : ''}`)] : ''),
        h('td', null, keyPill(k)),
        h('td', null, h('div', { class: 'row' },
          k.status === 'available' ? h('button', { class: 'btn sm p', onclick: () => issueKey(k) }, tx('issue')) : null,
          k.status === 'issued' && k.issue_id ? h('button', { class: 'btn sm', onclick: () => returnKey(k.issue_id!, false) }, tx('returnKey')) : null,
          k.status === 'issued' && k.issue_id ? h('button', { class: 'btn sm ghost', onclick: () => returnKey(k.issue_id!, true) }, tx('lostKey')) : null,
          h('button', { class: 'btn sm ghost', onclick: () => editKey(k) }, t('edit'))))))))) : h('div', { class: 'empty' }, t('nothing')), { flush: true })];
}

function editKey(k?: KeyItem) {
  const f = {
    code: h('input', { value: k?.code ?? '', required: true, autocapitalize: 'characters' }),
    label: h('input', { value: k?.label ?? '', required: true }),
    kind: h('select', null, ['card', 'key', 'remote', 'other'].map((x) => opt(x, tx(kindKey(x)), x === (k?.kind ?? 'card')))),
    site_id: h('select', null, siteOpts(k?.site_id ?? siteFilter)),
    area: h('input', { value: k?.area ?? '' }),
    note: h('input', { value: k?.note ?? '' }),
  };
  const retired = h('input', { type: 'checkbox', checked: k?.status === 'retired' });
  const { close } = sheet(k ? `${t('edit')} · ${k.code}` : tx('newKey'), [
    h('div', { class: 'fg' }, field(tx('keyNo'), f.code), field(tx('keyName'), f.label), field(tx('kind'), f.kind), field(t('site'), f.site_id),
      field(tx('area'), f.area), field(t('note'), f.note), k && k.status !== 'issued' ? h('label', { class: 'fl chkline' }, retired, ' ', tx('retire')) : null),
  ] as Node[], [h('button', { type: 'submit', class: 'btn p' }, t('save'))], async () => {
    if (!(await mfa())) return;
    const p: Record<string, unknown> = { id: k?.id ?? '', retired: retired.checked };
    for (const [n, el] of Object.entries(f)) p[n] = el.value.trim();
    try { await rpc('key_save', { p }); close(); toast(tx('saved')); await refresh(); } catch { /* shown */ }
  });
}

function issueKey(k: KeyItem) {
  const who = h('select', { required: true }, opt('', '—', true), emps.map((e) => opt(e.id, e.full_name)));
  const due = h('input', { type: 'date' }), note = h('input');
  const { close } = sheet(`${tx('issue')} · ${k.code} · ${k.label}`, [h('div', { class: 'fg' }, field(tx('giveTo'), who), field(tx('dueBack'), due), field(t('note'), note, { full: true }))],
    [h('button', { type: 'submit', class: 'btn p' }, tx('issue'))], async () => {
      if (!(await mfa())) return;
      try { await rpc('key_issue', { p_key: k.id, p_employee: who.value, p_due: due.value || null, p_note: note.value.trim() || null }); close(); toast(tx('saved')); await refresh(); } catch { /* shown */ }
    });
}

// ---------- patrols ----------
const rPill = (r: Round) => h('span', { class: `pill ${r.state === 'done' ? 'grn' : r.state === 'missed' ? 'red' : r.state === 'now' ? 'amb' : ''}` },
  tx(({ done: 'rDone', missed: 'rMissed', now: 'rNow', later: 'rLater' } as const)[r.state]));
function roundList(list: Round[]) {
  return h('ul', { class: 'list' }, list.map((r) => h('li', null,
    h('div', { class: 'grow' }, h('div', null, h('b', null, r.round_at), ` · ${r.route_name}`), h('div', { class: 'xs mut' }, `${r.site_code} · ${r.scanned}/${r.total} ${tx('checkpoints').toLowerCase()}`)),
    rPill(r))));
}
const DAYS: [number, TKey][] = [[1, 'mon'], [2, 'tue'], [3, 'wed'], [4, 'thu'], [5, 'fri'], [6, 'sat'], [7, 'sun']];

type PTab = 'today' | 'routes' | 'checkpoints' | 'scans';
let pTab: PTab = 'today';
/** Patrols has its own tabs inside the page: today's rounds, routes, checkpoints, recent scans. */
function patrolsView() {
  const site = siteFilter;
  const rd = rounds.filter((r) => !site || r.site_id === site), cp = cps.filter((c) => !site || c.site_id === site), ro = routes.filter((r) => !site || r.site_id === site);
  const sc = scans.filter((s) => !site || s.site_id === site);
  const tabs: [PTab, string, number][] = [['today', tx('today'), rd.length], ['routes', tx('routes'), ro.length], ['checkpoints', tx('checkpoints'), cp.length], ['scans', tx('recentScans'), sc.length]];
  const strip = h('div', { class: 'ptabs' }, tabs.map(([k, l, n]) => h('button', { class: pTab === k ? 'on' : '', onclick: () => { pTab = k; render(); } }, l, h('span', { class: 'n' }, String(n)))));
  const body = pTab === 'today'
    ? card(null, rd.length ? roundList(rd) : h('div', { class: 'empty' }, tx('noRounds')), { flush: true })
    : pTab === 'routes'
    ? card(null, ro.length ? h('ul', { class: 'list' }, ro.map((r) => h('li', { class: 'r', onclick: () => editRoute(r) },
      h('div', { class: 'grow' }, h('div', null, h('b', null, r.name), ` · ${r.site_code}`, r.active ? null : [' ', h('span', { class: 'pill' }, '—')]),
        h('div', { class: 'xs mut' }, [`${r.checkpoints.length} ${tx('checkpoints').toLowerCase()}`, r.times.join(', '),
          DAYS.filter(([n]) => r.days.includes(n)).map(([, k]) => tx(k)).join(' '), `${r.window_min} min`].join(' · ')))))) : h('div', { class: 'empty' }, t('nothing')), {
      flush: true, acts: [h('button', { class: 'btn sm', onclick: () => editRoute() }, '+ ' + tx('newRoute'))] })
    : pTab === 'checkpoints'
    ? [card(null, cp.length ? h('ul', { class: 'list' }, cp.map((c) => h('li', { class: 'r', onclick: () => editCheckpoint(c) },
      h('div', { class: 'grow' }, h('div', null, h('span', { class: 'ref' }, c.code), ' ', c.name, c.active ? null : [' ', h('span', { class: 'pill' }, '—')]),
        h('div', { class: 'xs mut' }, [c.site_code, c.location].filter(Boolean).join(' · ')))))) : h('div', { class: 'empty' }, tx('noCheckpoints')), {
      flush: true, acts: [cp.length ? h('button', { class: 'btn sm', onclick: () => printCheckpoints(cp.filter((c) => c.active)) }, tx('printQr')) : null,
        h('button', { class: 'btn sm', onclick: () => editCheckpoint() }, '+ ' + tx('newCheckpoint'))].filter(Boolean) as Node[] }),
      h('div', { class: 'mut sm' }, tx('scanHelp'))]
    : card(null, sc.length ? h('ul', { class: 'list' }, sc.map((s) => h('li', null,
      h('div', { class: 'grow' }, h('div', null, h('span', { class: 'ref' }, s.checkpoint_code), ` ${s.checkpoint_name}`), h('div', { class: 'xs mut' }, s.employee_name), s.note ? h('div', { class: 'xs' }, s.note) : null),
      s.abnormal ? h('span', { class: 'pill red' }, t('cpAbnormal')) : null,
      h('span', { class: 'xs mut' }, fmtDateTime(s.device_time ?? s.scanned_at, lang))))) : h('div', { class: 'empty' }, t('nothing')), { flush: true });
  return [strip, searchBar(true), body];
}

function editCheckpoint(c?: Checkpoint) {
  const f = { site_id: h('select', { required: true }, fsites.map((s) => opt(s.id, `${s.code} · ${sname(s)}`, s.id === (c?.site_id ?? siteFilter)))),
    name: h('input', { value: c?.name ?? '', required: true }), location: h('input', { value: c?.location ?? '' }), code: h('input', { value: c?.code ?? '', autocapitalize: 'characters' }) };
  const active = h('input', { type: 'checkbox', checked: c ? c.active : true });
  const { close } = sheet(c ? `${t('edit')} · ${c.code}` : tx('newCheckpoint'), [
    h('div', { class: 'fg' }, field(t('site'), f.site_id), field(tx('cpName'), f.name), field(tx('location'), f.location), field(t('code'), f.code, { help: c ? undefined : tx('autoCode') }),
      h('label', { class: 'fl chkline' }, active, ' ', t('active')))] as Node[],
  [c ? h('button', { type: 'button', class: 'btn', onclick: () => printCheckpoints([c]) }, tx('printQr')) : null, h('button', { type: 'submit', class: 'btn p' }, t('save'))] as Node[], async () => {
    if (!(await mfa())) return;
    const p: Record<string, unknown> = { id: c?.id ?? '', active: active.checked };
    for (const [n, el] of Object.entries(f)) p[n] = el.value.trim();
    try { await rpc('checkpoint_save', { p }); close(); toast(tx('saved')); await refresh(); } catch { /* shown */ }
  });
}

function editRoute(r?: Route) {
  const site = h('select', { required: true }, fsites.map((s) => opt(s.id, `${s.code} · ${sname(s)}`, s.id === (r?.site_id ?? siteFilter))));
  const name = h('input', { value: r?.name ?? '', required: true });
  const times = h('input', { value: (r?.times ?? ['08:00', '12:00', '16:00', '20:00']).join(', ') });
  const win = h('input', { type: 'number', min: 10, max: 600, value: r?.window_min ?? 60 });
  const active = h('input', { type: 'checkbox', checked: r ? r.active : true });
  const dayBoxes = DAYS.map(([n, k]) => { const b = h('input', { type: 'checkbox', checked: (r?.days ?? [1, 2, 3, 4, 5, 6, 7]).includes(n) }); return [n, b, k] as const; });
  const cpBox = h('div', { class: 'cpbox' });
  const drawCps = () => cpBox.replaceChildren(...cps.filter((c) => c.site_id === site.value && c.active).map((c) => h('label', { class: 'chkline' },
    h('input', { type: 'checkbox', value: c.id, checked: r?.checkpoints.includes(c.id) ?? true }), ` ${c.code} · ${c.name}`)), );
  site.addEventListener('change', drawCps); drawCps();
  const { close } = sheet(r ? `${t('edit')} · ${r.name}` : tx('newRoute'), [
    h('div', { class: 'fg' }, field(t('site'), site), field(t('name'), name), field(tx('roundTimes'), times, { help: tx('timesHelp') }), field(tx('windowMin'), win)),
    h('div', { class: 'dsec' }, tx('days')), h('div', { class: 'row' }, dayBoxes.map(([, b, k]) => h('label', { class: 'chkline' }, b, ' ', tx(k)))),
    h('div', { class: 'dsec' }, tx('checkpoints')), cpBox,
    h('label', { class: 'chkline' }, active, ' ', t('active')),
  ] as Node[], [h('button', { type: 'submit', class: 'btn p' }, t('save'))], async () => {
    if (!(await mfa())) return;
    const p = { id: r?.id ?? '', site_id: site.value, name: name.value.trim(), times: times.value.split(/[,\s]+/).filter(Boolean),
      window_min: win.value, active: active.checked, days: dayBoxes.filter(([, b]) => b.checked).map(([n]) => n),
      checkpoints: Array.from(cpBox.querySelectorAll<HTMLInputElement>('input:checked')).map((x) => x.value) };
    try { await rpc('route_save', { p }); close(); toast(tx('saved')); await refresh(); } catch { /* shown */ }
  });
}

async function printCheckpoints(list: Checkpoint[]) {
  printNodes(await Promise.all(list.map(async (c) => h('div', { class: 'cpprint' },
    h('div', { class: 'cp-site' }, `${c.site_code} · ${c.site_name}`), await qrImg('CP:' + c.code, 'cp-qr'),
    h('div', { class: 'cp-name' }, c.name), h('div', { class: 'cp-code' }, c.code), c.location ? h('div', { class: 'cp-loc' }, c.location) : null))));
}

// ---------- stock ----------
const CATS: [string, TKey][] = [['uniform', 'cUniform'], ['stationery', 'cStationery'], ['cleaning', 'cCleaning'], ['other', 'kOther']];
const catLabel = (c: string) => tx(CATS.find(([k]) => k === c)?.[1] ?? 'kOther');
const iname = (i: { name: string; name_th?: string | null; variant?: string | null }) => `${lang === 'th' && i.name_th ? i.name_th : i.name}${i.variant ? ' · ' + i.variant : ''}`;
const srPill = (s: string) => h('span', { class: `pill ${s === 'pending' ? 'amb' : s === 'issued' ? 'grn' : s === 'rejected' ? 'red' : ''}` },
  tx(({ pending: 'srPending', issued: 'srIssued', rejected: 'srRejected', cancelled: 'srCancelled' } as Record<string, TKey>)[s] ?? 'srPending'));
const lowSet = () => new Set(lowStock.map((l) => l.item_id));

function stockRequestList(list: StockReq[]) {
  return h('ul', { class: 'list' }, list.map((r) => h('li', { class: 'r', onclick: () => showStockReq(r) },
    h('div', { class: 'grow' }, h('div', null, h('b', null, r.employee_name ?? ''), ` · ${r.lines.map((l) => `${iname(l)} × ${l.qty}`).join(', ')}`),
      h('div', { class: 'xs mut' }, [r.ref, r.site_code, fmtDateTime(r.created_at, lang), r.note].filter(Boolean).join(' · '))),
    srPill(r.status))));
}

function stockView() {
  const ql = q.toLowerCase(), low = lowSet();
  const its = stockItems.filter((i) => (!ql || [i.code, i.name, i.name_th, i.variant].some((x) => x && x.toLowerCase().includes(ql))));
  const lv = (id: string) => stockLevels.filter((l) => l.item_id === id && (!siteFilter || l.site_id === siteFilter));
  const pend = stockReqs.filter((r) => r.status === 'pending' && (!siteFilter || r.site_id === siteFilter));
  const done = stockReqs.filter((r) => r.status !== 'pending' && (!siteFilter || r.site_id === siteFilter)).slice(0, 30);
  return [searchBar(true),
    pend.length ? card(`${tx('srWaiting')} (${pend.length})`, stockRequestList(pend), { flush: true }) : null,
    lowStock.length ? card(`${tx('lowStock')} (${lowStock.length})`, h('ul', { class: 'list' }, lowStock.map((l) => h('li', null,
      h('div', { class: 'grow' }, h('span', { class: 'ref' }, l.code), ' ', iname(l)),
      h('span', { class: 'pill red' }, `${l.on_hand} / ${tx('minQty').toLowerCase()} ${l.min_qty}`)))), { flush: true }) : null,
    card(`${tx('stockItems')} (${its.length})`, its.length ? h('div', { class: 'tw' }, h('table', { class: 't' },
      h('thead', null, h('tr', null, [t('code'), tx('itemName'), tx('category'), tx('onHand'), tx('byStore'), ''].map((x) => h('th', null, x)))),
      h('tbody', null, its.map((i) => { const ls = lv(i.id); const tot = siteFilter ? ls.reduce((a, l) => a + l.on_hand, 0) : (i.on_hand ?? 0);
        return h('tr', null,
          h('td', null, h('span', { class: 'ref' }, i.code), i.active ? null : h('div', { class: 'xs mut' }, tx('inactive'))),
          h('td', null, iname(i), h('div', { class: 'xs mut' }, i.unit)),
          h('td', { class: 'sm' }, catLabel(i.category)),
          h('td', { class: low.has(i.id) ? 'bad' : '' }, h('b', null, String(tot)), i.min_qty ? h('div', { class: 'xs mut' }, `${tx('minQty')} ${i.min_qty}`) : null),
          h('td', { class: 'xs' }, ls.filter((l) => l.on_hand).map((l) => `${l.site_code}: ${l.on_hand}`).join(' · ')),
          h('td', null, h('div', { class: 'row' },
            h('button', { class: 'btn sm p', onclick: () => stockMove(i, 'in') }, tx('receive')),
            h('button', { class: 'btn sm', onclick: () => stockMove(i, 'give') }, tx('handOut')),
            h('button', { class: 'btn sm ghost', onclick: () => stockMove(i, 'count') }, tx('countIt')),
            h('button', { class: 'btn sm ghost', onclick: () => stockMove(i, 'move') }, tx('moveStore')),
            h('button', { class: 'btn sm ghost', onclick: () => editItem(i) }, t('edit')))));
      })))) : h('div', { class: 'empty' }, tx('noItems')), { flush: true }),
    done.length ? card(tx('srRecent'), stockRequestList(done), { flush: true }) : null,
    stockMoves.length ? card(tx('recentMoves'), h('ul', { class: 'list' }, stockMoves.filter((m) => !siteFilter || m.site_id === siteFilter).slice(0, 40).map((m) => h('li', null,
      h('div', { class: 'grow' }, h('div', null, `${iname({ name: m.item_name, variant: m.variant })} `, h('b', { class: m.qty > 0 ? '' : 'mut' }, (m.qty > 0 ? '+' : '') + m.qty)),
        h('div', { class: 'xs mut' }, [tx(({ in: 'mvIn', out: 'mvOut', issue: 'mvIssue', adjust: 'mvAdjust', transfer: 'mvTransfer' } as Record<string, TKey>)[m.kind] ?? 'mvIn'),
          m.site_code, m.employee_name, m.request_ref, m.note, m.created_by_name].filter(Boolean).join(' · '))),
      h('span', { class: 'xs mut' }, fmtDateTime(m.created_at, lang))))), { flush: true }) : null];
}

function editItem(i?: StockItem) {
  const f = {
    code: h('input', { value: i?.code ?? '', required: true, autocapitalize: 'characters' }), name: h('input', { value: i?.name ?? '', required: true }),
    name_th: h('input', { value: i?.name_th ?? '' }), variant: h('input', { value: i?.variant ?? '', placeholder: 'S, M, L, XL' }),
    category: h('select', null, CATS.map(([k, l]) => opt(k, tx(l), k === (i?.category ?? 'stationery')))), unit: h('input', { value: i?.unit ?? 'pcs' }),
    min_qty: h('input', { type: 'number', min: 0, value: i?.min_qty ?? 0 }), note: h('input', { value: i?.note ?? '' }),
  };
  const canReq = h('input', { type: 'checkbox', checked: i ? i.can_request : true }), active = h('input', { type: 'checkbox', checked: i ? i.active : true });
  const { close } = sheet(i ? `${t('edit')} · ${i.code}` : tx('newItem'), [
    h('div', { class: 'fg' }, field(t('code'), f.code), field(tx('itemName'), f.name), field(tx('itemNameTh'), f.name_th), field(tx('variant'), f.variant, { help: tx('variantHelp') }),
      field(tx('category'), f.category), field(tx('unit'), f.unit), field(tx('minQty'), f.min_qty, { help: tx('minHelp') }), field(t('note'), f.note),
      h('label', { class: 'fl chkline' }, canReq, ' ', tx('canRequest')), h('label', { class: 'fl chkline' }, active, ' ', t('active')))] as Node[],
  [h('button', { type: 'submit', class: 'btn p' }, t('save'))], async () => {
    if (!(await mfa())) return;
    const p: Record<string, unknown> = { id: i?.id ?? '', can_request: canReq.checked, active: active.checked };
    for (const [k, el] of Object.entries(f)) p[k] = el.value.trim();
    try { await rpc('stock_item_save', { p }); close(); toast(tx('saved')); await refresh(); } catch { /* shown */ }
  });
}

function stockMove(i: StockItem, kind: 'in' | 'give' | 'count' | 'move') {
  const store = h('select', { required: true }, fsites.map((s) => opt(s.id, `${s.code} · ${sname(s)}`, s.id === siteFilter)));
  const to = h('select', null, fsites.map((s) => opt(s.id, `${s.code} · ${sname(s)}`)));
  const qty = h('input', { type: 'number', min: kind === 'count' ? 0 : 1, required: true }), note = h('input');
  const who = h('select', { required: true }, opt('', '—', true), emps.map((e) => opt(e.id, e.full_name)));
  const have = h('div', { class: 'xs mut' });
  const showHave = () => { const l = stockLevels.find((x) => x.item_id === i.id && x.site_id === store.value); have.textContent = `${tx('onHand')}: ${l?.on_hand ?? 0}`; };
  store.addEventListener('change', showHave); showHave();
  const title = { in: tx('receive'), give: tx('handOut'), count: tx('countIt'), move: tx('moveStore') }[kind];
  const { close } = sheet(`${title} · ${iname(i)}`, [h('div', { class: 'fg' },
    field(kind === 'move' ? tx('fromStore') : tx('store'), store), kind === 'move' ? field(tx('toStore'), to) : null, kind === 'give' ? field(tx('giveTo'), who) : null,
    field(kind === 'count' ? tx('counted') : tx('qty'), qty), field(kind === 'count' ? tx('countWhy') : t('note'), note)), have] as Node[],
  [h('button', { type: 'submit', class: 'btn p' }, title)], async () => {
    if (!(await mfa())) return;
    const n = Number(qty.value);
    try {
      if (kind === 'in') await rpc('stock_receive', { p_item: i.id, p_site: store.value, p_qty: n, p_note: note.value });
      else if (kind === 'count') { const d = await rpc<number>('stock_count', { p_item: i.id, p_site: store.value, p_counted: n, p_note: note.value });
        toast(d ? `${tx('countSaved')} (${d > 0 ? '+' : ''}${d})` : tx('countSame')); }
      else if (kind === 'move') await rpc('stock_transfer', { p_item: i.id, p_from: store.value, p_to: to.value, p_qty: n, p_note: note.value });
      else { const id = crypto.randomUUID();
        await rpc('stock_request', { p: { id, employee_id: who.value, site_id: store.value, note: note.value, lines: [{ item_id: i.id, qty: n }] } });
        await rpc('stock_issue', { p_id: id, p_lines: null, p_note: null }); }
      close(); if (kind !== 'count') toast(tx('saved')); await refresh();
    } catch { /* shown */ }
  });
}

function showStockReq(r: StockReq) {
  const qtys = new Map<string, HTMLInputElement>();
  const pending = r.status === 'pending';
  const lines = h('ul', { class: 'list' }, r.lines.map((l) => {
    const have = stockLevels.find((x) => x.item_id === l.item_id && x.site_id === r.site_id)?.on_hand ?? 0;
    const inp = h('input', { type: 'number', min: 0, max: l.qty, value: Math.min(l.qty, Math.max(0, have)), class: 'qtyin' }) as HTMLInputElement; qtys.set(l.id, inp);
    return h('li', null, h('div', { class: 'grow' }, h('div', null, iname(l), ` × ${l.qty}`),
      h('div', { class: 'xs mut' }, pending ? `${tx('onHand')}: ${have}` : `${tx('srIssued')}: ${l.issued_qty}`)), pending ? inp : null);
  }));
  const note = h('input'), reason = h('input');
  const { close } = sheet(`${r.ref} · ${r.employee_name ?? ''}`, [
    h('div', { class: 'row' }, srPill(r.status), h('span', { class: 'sm mut' }, `${r.site_code} · ${fmtDateTime(r.created_at, lang)}`)),
    r.note ? h('div', { class: 'sm' }, r.note) : null, r.reason ? h('div', { class: 'sm' }, `${tx('reason')}: ${r.reason}`) : null,
    r.handled_by_name ? h('div', { class: 'xs mut' }, `${r.handled_by_name} · ${fmtDateTime(r.handled_at!, lang)}`) : null,
    lines,
    pending ? h('div', { class: 'fg' }, field(t('note'), note), field(tx('reason'), reason, { help: tx('reasonHelp') })) : null,
  ] as Node[], pending ? [
    h('button', { type: 'button', class: 'btn d', onclick: async () => { if (!(await mfa())) return; try { await rpc('stock_reject', { p_id: r.id, p_reason: reason.value }); close(); toast(tx('saved')); await refresh(); } catch { /* shown */ } } }, tx('turnDown')),
    h('button', { type: 'button', class: 'btn p', onclick: async () => { if (!(await mfa())) return;
      try { await rpc('stock_issue', { p_id: r.id, p_lines: [...qtys].map(([id, el]) => ({ id, qty: Number(el.value) })), p_note: note.value }); close(); toast(tx('saved')); await refresh(); } catch { /* shown */ } } }, tx('handOut')),
  ] as Node[] : []);
}

// ---------- sites (like eGRC's Facility Management: overview, list, map, site details) ----------
type STab = 'overview' | 'list' | 'map';
let sTab: STab = 'overview';
let sFilt = { st: 'act', type: '', crit: '' };
const CRITS = ['Critical', 'High', 'Medium', 'Low'];
const OWNERS = ['Owned', 'Leased', 'Co-location', 'Third-party managed', 'Shared / serviced office'];
const MEASURES = ['Access card', 'CCTV', 'Guards', 'Visitor registration', 'Locked server room', 'Fire detection / suppression', 'UPS', 'Generator',
  'Flood protection', 'Environmental monitoring', 'Clean desk'];
const critKey = (c: string | null): TKey => (({ Critical: 'crCritical', High: 'crHigh', Medium: 'crMedium', Low: 'crLow' } as Record<string, TKey>)[c ?? ''] ?? 'notSet');
const critPill = (c: string | null) => h('span', { class: `pill ${c === 'Critical' ? 'red' : c === 'High' ? 'amb' : c === 'Medium' ? 'blu' : c === 'Low' ? 'grn' : ''}` }, tx(critKey(c)));
const ownKey = (o: string): TKey => (({ Owned: 'owOwned', Leased: 'owLeased', 'Co-location': 'owColo', 'Third-party managed': 'owThird', 'Shared / serviced office': 'owShared' } as Record<string, TKey>)[o] ?? 'notSet');
const measKey = (m: string): TKey => (('ms' + MEASURES.indexOf(m)) as TKey);
const hasMap = (s: SiteDet) => s.lat != null && s.lng != null;
const gmaps = (s: SiteDet) => (hasMap(s) ? `https://www.google.com/maps?q=${encodeURIComponent(`${s.lat},${s.lng}`)}` : s.address ? `https://www.google.com/maps/search/${encodeURIComponent(s.address)}` : '');
const daysTo = (iso: string) => Math.round((new Date(iso + 'T00:00:00Z').getTime() - new Date(new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10) + 'T00:00:00Z').getTime()) / 864e5);
const drillDue = (s: SiteDet) => ['Critical', 'High'].includes(s.criticality ?? '') && s.status === 'Active' && (!s.last_drill || daysTo(s.last_drill) < -365);
const equipAt = (id: string) => equip.filter((e) => e.site_id === id).length;
const sdName = (s: SiteDet) => (lang === 'th' && s.name_th ? s.name_th : s.name);
const siteTabs = () => h('div', { class: 'ptabs' }, ([['overview', tx('overview')], ['list', tx('sites')], ['map', tx('map')]] as [STab, string][])
  .map(([k, l]) => h('button', { class: sTab === k ? 'on' : '', onclick: () => { sTab = k; render(); } }, l)));
const openSite = (id: string) => { const f = fsites.find((x) => x.id === id); if (f) { siteOpen = f; render(); } else toast(tx('siteClosed')); };

function sitesView() {
  return [siteTabs(), ...(sTab === 'overview' ? siteOverview() : sTab === 'map' ? [siteMapCard('520px', sdet.filter((s) => s.status !== 'Closed'))] : siteListView())];
}

function siteOverview() {
  const ss = sdet.filter((s) => s.status !== 'Closed');
  const lease = ss.filter((s) => s.lease_end && daysTo(s.lease_end) <= 180);
  const att: [SiteDet, string, string][] = [
    ...ss.filter((s) => !hasMap(s)).map((s) => [s, tx('noMapLoc'), ''] as [SiteDet, string, string]),
    ...lease.map((s) => [s, `${tx('leaseEnds')} ${d(s.lease_end)}`, 'amb'] as [SiteDet, string, string]),
    ...ss.filter(drillDue).map((s) => [s, tx('drillOverdue'), 'red'] as [SiteDet, string, string])];
  return [
    h('div', { class: 'kpis' },
      kpi(ss.filter((s) => s.status === 'Active').length, tx('sitesInUse'), '', () => { sTab = 'list'; render(); }),
      kpi(ss.filter((s) => ['Critical', 'High'].includes(s.criticality ?? '')).length, tx('critHigh')),
      kpi(equip.filter((e) => e.site_id).length, tx('equipLocated')),
      kpi(ss.filter((s) => !hasMap(s)).length, tx('noMapCount')),
      kpi(lease.length, tx('leases180'), lease.length ? 'amb' : ''),
      kpi(ss.filter(drillDue).length, tx('drillsDue'), ss.some(drillDue) ? 'red' : '')),
    siteMapCard('340px', ss),
    card(tx('needsAttention'), att.length ? h('ul', { class: 'list' }, att.map(([s, txt, c]) => h('li', { class: 'r', onclick: () => openSite(s.id) },
      h('div', { class: 'grow' }, h('span', { class: 'ref' }, s.code), ' ', sdName(s)), h('span', { class: `pill ${c}` }, txt)))) : h('div', { class: 'empty' }, tx('nothingAttention')), { flush: true }),
  ];
}

function siteListView() {
  const ql = q.toLowerCase();
  const rows = sdet.filter((s) => (sFilt.st === '' || (sFilt.st === 'act' ? s.status === 'Active' : s.status === 'Closed'))
    && (!sFilt.type || s.site_type === sFilt.type) && (!sFilt.crit || s.criticality === sFilt.crit)
    && (!ql || [s.code, s.name, s.name_th, s.province, s.address].some((v) => v && v.toLowerCase().includes(ql))));
  const types = [...new Set(sdet.map((s) => s.site_type).filter(Boolean))] as string[];
  const bar = searchBar();
  bar.append(
    h('select', { onchange: (e: Event) => { sFilt.type = (e.target as HTMLSelectElement).value; render(); } }, opt('', tx('allTypes'), !sFilt.type), types.map((x) => opt(x, x, x === sFilt.type))),
    h('select', { onchange: (e: Event) => { sFilt.crit = (e.target as HTMLSelectElement).value; render(); } }, opt('', tx('anyCrit'), !sFilt.crit), CRITS.map((x) => opt(x, tx(critKey(x)), x === sFilt.crit))));
  const chips = h('div', { class: 'chips' }, ([['act', tx('stActive')], ['', tx('all')], ['closed', tx('stClosed')]] as [string, string][]).map(([k, l]) =>
    h('button', { class: 'chip' + (sFilt.st === k ? ' on' : ''), onclick: () => { sFilt.st = k; render(); } }, l)));
  return [
    own.sites === 'facility' ? (may('site.edit') ? h('div', { class: 'row' }, h('button', { class: 'btn p', onclick: () => siteCoreForm() }, '+ ' + (lang === 'th' ? 'เพิ่มสถานที่' : 'Add site'))) : null)
      : h('div', { class: 'banner info' }, keptIn(own.sites ?? 'hr', lang)),
    bar, chips,
    card(`${tx('sites')} (${rows.length})`, rows.length ? h('div', { class: 'tw' }, h('table', { class: 't' },
      h('thead', null, h('tr', null, [t('code'), tx('siteName'), tx('siteType'), tx('province'), tx('criticality'), tx('kpiEquip'), tx('map'), tx('status')].map((x) => h('th', null, x)))),
      h('tbody', null, rows.map((s) => { const g = gmaps(s);
        return h('tr', { class: 'r', onclick: () => openSite(s.id) },
          h('td', null, h('span', { class: 'ref' }, s.code)), h('td', null, sdName(s)), h('td', { class: 'sm' }, s.site_type ?? ''), h('td', { class: 'sm' }, s.province ?? ''),
          h('td', null, critPill(s.criticality)), h('td', { class: 'num' }, String(equipAt(s.id))),
          h('td', null, g ? h('a', { href: g, target: '_blank', rel: 'noopener', onclick: (e: Event) => e.stopPropagation() }, 'Google Maps') : ''),
          h('td', null, h('span', { class: `pill ${s.status === 'Active' ? 'grn' : s.status === 'Closed' ? '' : 'amb'}` }, s.status))); })))) : h('div', { class: 'empty' }, t('nothing')), { flush: true }),
  ];
}

/** Interactive map: OpenStreetMap streets, one dot per site coloured by criticality; tap a dot to open the site. */
function siteMapCard(height: string, list: SiteDet[]) {
  const pts = list.filter(hasMap);
  const box = h('div', { class: 'smap' }); box.style.height = height;
  const legend = h('div', { class: 'row xs mut smleg' }, CRITS.map((c) => h('span', null, h('i', { class: `dot c${c}` }), ' ', tx(critKey(c)))), h('span', null, h('i', { class: 'dot cnone' }), ' ', tx('notSet')));
  const el = card(`${tx('map')} (${pts.length}/${list.length})`, [pts.length ? box : h('div', { class: 'empty' }, tx('noCoords')), legend,
    h('div', { class: 'xs mut' }, tx('mapNote'))]);
  if (pts.length) setTimeout(() => {
    const map = L.map(box, { scrollWheelZoom: false });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
      // The page sends no referrer; OpenStreetMap's tile policy needs one, so tiles send our site address only.
      referrerPolicy: 'strict-origin',
    }).addTo(map);
    const col: Record<string, string> = { Critical: '#b3261e', High: '#e0711b', Medium: '#c99a12', Low: '#2c7444' };
    const group = L.featureGroup(pts.map((s) => L.circleMarker([s.lat!, s.lng!], { radius: 8, color: '#fff', weight: 2, fillColor: col[s.criticality ?? ''] ?? '#8b9792', fillOpacity: 0.95 })
      .bindTooltip(`${s.code} · ${sdName(s)}`).on('click', () => openSite(s.id)))).addTo(map);
    map.fitBounds(group.getBounds().pad(0.2), { maxZoom: 14 });
  }, 0);
  return el;
}

function siteProfileCards(s: SiteDet) {
  const row = (l: string, v: Node | string | null | undefined) => (v === null || v === undefined || v === '' ? null : h('div', { class: 'fl' }, h('label', null, l), h('div', null, v)));
  const g = gmaps(s);
  return [
    card(tx('siteDetails'), [
      h('div', { class: 'fg' }, row(tx('criticality'), critPill(s.criticality)), row(tx('siteManager'), s.manager_name), row(tx('respUnit'), s.unit_name),
        row(tx('siteType'), s.site_type), row(tx('status'), s.status), row(tx('ownership'), s.ownership ? tx(ownKey(s.ownership)) : null), row(tx('landlord'), s.landlord),
        row(tx('leaseEnd'), s.lease_end ? d(s.lease_end) : null), row(tx('floorArea'), s.floor_area != null ? `${s.floor_area} m²` : null), row(tx('floorsBld'), s.floors),
        row(tx('peopleOnSite'), s.people_count != null ? String(s.people_count) : null), row(tx('opHours'), s.hours),
        row(tx('lastDrill'), s.last_drill ? d(s.last_drill) : tx('never')), row(tx('lastInspection'), s.last_inspection ? d(s.last_inspection) : tx('never'))),
      s.description ? h('div', { class: 'sm' }, s.description) : null,
    ] as Node[], { acts: [h('button', { class: 'btn sm', onclick: () => editSiteProfile(s) }, tx('editDetails'))] }),
    card(tx('siteLocation'), [
      h('div', { class: 'sm' }, [s.address, s.province, s.postcode, s.country].filter(Boolean).join(', ') || tx('noAddress')),
      h('div', { class: 'sm' }, hasMap(s) ? `${s.lat}, ${s.lng}` : tx('noCoords'), g ? [' · ', h('a', { href: g, target: '_blank', rel: 'noopener' }, tx('openGmaps'))] : null),
      h('div', { class: 'xs mut' }, tx('addressInAdmin'), ' ', h('a', { href: '../admin/#sites' }, tx('openAdminSites'))),
      hasMap(s) ? siteMapCard('240px', [s]) : null] as Node[]),
    card(tx('secMeasures'), s.measures.length ? h('div', { class: 'row' }, s.measures.map((m) => h('span', { class: 'pill grn' }, MEASURES.includes(m) ? tx(measKey(m)) : m))) : h('div', { class: 'empty' }, tx('noneRecorded'))),
    card(tx('emergencyContacts'), s.contacts.length ? h('ul', { class: 'list' }, s.contacts.map((c) => h('li', null, h('div', { class: 'grow' }, h('b', null, c.name), c.role ? ` · ${c.role}` : ''),
      c.phone ? h('a', { href: `tel:${c.phone.replace(/[^\d+]/g, '')}` }, c.phone) : null))) : h('div', { class: 'empty' }, tx('noneRecorded')), { flush: true }),
    s.notes ? card(t('note'), h('div', { class: 'sm' }, s.notes)) : null,
  ];
}

function editSiteProfile(s: SiteDet) {
  const f = {
    criticality: h('select', null, opt('', tx('notSet'), !s.criticality), CRITS.map((c) => opt(c, tx(critKey(c)), c === s.criticality))),
    manager_id: h('select', null, opt('', tx('notSet'), !s.manager_id), emps.map((e) => opt(e.id, e.full_name, e.id === s.manager_id))),
    ownership: h('select', null, opt('', tx('notSet'), !s.ownership), OWNERS.map((o) => opt(o, tx(ownKey(o)), o === s.ownership))),
    landlord: h('input', { value: s.landlord ?? '' }), lease_end: h('input', { type: 'date', value: s.lease_end ?? '' }),
    floor_area: h('input', { type: 'number', min: 0, step: 'any', value: s.floor_area ?? '' }), floors: h('input', { value: s.floors ?? '' }),
    people_count: h('input', { type: 'number', min: 0, value: s.people_count ?? '' }), hours: h('input', { value: s.hours ?? '', placeholder: 'Mon–Fri 08:30–17:30' }),
    last_drill: h('input', { type: 'date', value: s.last_drill ?? '' }), last_inspection: h('input', { type: 'date', value: s.last_inspection ?? '' }),
    description: h('textarea', { rows: 2 }, s.description ?? ''), notes: h('textarea', { rows: 2 }, s.notes ?? ''),
  };
  const ms = MEASURES.map((m) => { const b = h('input', { type: 'checkbox', checked: s.measures.includes(m) || undefined, value: m }) as HTMLInputElement;
    return { m, b, el: h('label', { class: 'chkline' }, b, ' ', tx(measKey(m))) }; });
  const cBox = h('div', { class: 'slines' });
  const addC = (c?: { name: string; role: string; phone: string }) => cBox.appendChild(h('div', { class: 'row crow' },
    h('input', { class: 'grow', placeholder: tx('cName'), value: c?.name ?? '' }), h('input', { class: 'grow', placeholder: tx('cRole'), value: c?.role ?? '' }),
    h('input', { type: 'tel', placeholder: tx('phone'), value: c?.phone ?? '' })));
  (s.contacts.length ? s.contacts : [undefined]).forEach((c) => addC(c));
  const { close } = sheet(`${s.code} · ${sdName(s)}`, [
    h('div', { class: 'fg' }, field(tx('criticality'), f.criticality), field(tx('siteManager'), f.manager_id), field(tx('ownership'), f.ownership), field(tx('landlord'), f.landlord),
      field(tx('leaseEnd'), f.lease_end), field(tx('floorArea'), f.floor_area), field(tx('floorsBld'), f.floors), field(tx('peopleOnSite'), f.people_count),
      field(tx('opHours'), f.hours), field(tx('lastDrill'), f.last_drill), field(tx('lastInspection'), f.last_inspection)),
    field(tx('description'), f.description, { full: true }),
    h('div', { class: 'dsec' }, tx('secMeasures')), h('div', { class: 'measgrid' }, ms.map((x) => x.el)),
    h('div', { class: 'dsec' }, tx('emergencyContacts')), cBox, h('button', { type: 'button', class: 'btn sm', onclick: () => addC() }, '+ ' + tx('addContact')),
    field(t('note'), f.notes, { full: true }),
  ] as Node[], [h('button', { type: 'submit', class: 'btn p' }, t('save'))], async () => {
    if (!(await mfa())) return;
    const p: Record<string, unknown> = { site_id: s.id, measures: ms.filter((x) => x.b.checked).map((x) => x.m),
      contacts: Array.from(cBox.querySelectorAll('.crow')).map((r) => { const i = r.querySelectorAll('input'); return { name: i[0].value, role: i[1].value, phone: i[2].value }; }) };
    for (const [k, el] of Object.entries(f)) p[k] = (el as HTMLInputElement).value.trim();
    try { await rpc('fac_site_save', { p }); close(); toast(tx('saved')); await refresh(); } catch { /* shown */ }
  });
}

// ---------- archive boxes ----------
type ATab = 'boxes' | 'loans' | 'destroy';
let aTab: ATab = 'boxes';
let aStatus = 'active';
const today0 = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
const boxPill = (b: Box) => b.status === 'destroyed' ? h('span', { class: 'pill' }, tx('bDestroyed'))
  : b.destroy_status === 'approved' ? h('span', { class: 'pill red' }, tx('bApproved'))
  : b.destroy_status === 'waiting' ? h('span', { class: 'pill amb' }, tx('bWaiting'))
  : b.status === 'out' ? h('span', { class: `pill ${b.due_back && b.due_back < today0() ? 'red' : 'blu'}` }, tx('bOut'))
  : b.destroy_after && b.destroy_after <= today0() ? h('span', { class: 'pill amb' }, tx('bDue'))
  : h('span', { class: 'pill grn' }, tx('bStored'));
const place = (b: Box) => [b.site_code, b.room, b.shelf].filter(Boolean).join(' · ');
const dueToDestroy = () => boxes.filter((b) => b.status === 'stored' && !b.destroy_id && b.destroy_after && b.destroy_after <= today0());
const destroyWaiting = () => boxes.filter((b) => b.destroy_status === 'waiting' && b.destroy_requested_by !== me.employee?.id);
const loansLate = () => boxes.filter((b) => b.status === 'out' && b.due_back && b.due_back < today0());

function boxList(list: Box[]) {
  return h('ul', { class: 'list' }, list.map((b) => h('li', { class: 'r', onclick: () => showBox(b) },
    h('div', { class: 'grow' }, h('div', null, h('span', { class: 'ref' }, b.code), ' ', h('b', null, b.title)),
      h('div', { class: 'xs mut' }, [place(b), b.unit_name, b.holder_name ? `${tx('holder')}: ${b.holder_name}` : null,
        b.destroy_after ? `${tx('destroyAfter')} ${d(b.destroy_after)}` : null].filter(Boolean).join(' · '))),
    boxPill(b))));
}

function archiveView() {
  const ql = q.toLowerCase();
  const m = (b: Box) => (!siteFilter || b.site_id === siteFilter) && (!ql || [b.code, b.title, b.contents, b.room, b.shelf, b.unit_name, b.holder_name].some((x) => x && x.toLowerCase().includes(ql)));
  const all = boxes.filter(m);
  const tabs: [ATab, string, number][] = [['boxes', tx('boxes'), all.filter((b) => b.status !== 'destroyed').length],
    ['loans', tx('onLoan'), all.filter((b) => b.status === 'out').length],
    ['destroy', tx('destruction'), all.filter((b) => b.destroy_id || (b.status === 'stored' && b.destroy_after && b.destroy_after <= today0())).length]];
  const strip = h('div', { class: 'ptabs' }, tabs.map(([k, l, n]) => h('button', { class: aTab === k ? 'on' : '', onclick: () => { aTab = k; render(); } }, l, h('span', { class: 'n' }, String(n)))));
  let body: Node | Node[];
  if (aTab === 'boxes') {
    const list = all.filter((b) => aStatus === 'all' || (aStatus === 'destroyed' ? b.status === 'destroyed' : b.status !== 'destroyed'));
    const chips = h('div', { class: 'chips' }, ([['active', tx('bKept')], ['all', tx('all')], ['destroyed', tx('bDestroyed')]] as [string, string][]).map(([k, l]) =>
      h('button', { class: 'chip' + (aStatus === k ? ' on' : ''), onclick: () => { aStatus = k; render(); } }, l)));
    body = [chips, card(null, list.length ? boxList(list) : h('div', { class: 'empty' }, tx('noBoxes')), {
      flush: true, acts: list.some((b) => b.status !== 'destroyed') ? [h('button', { class: 'btn sm', onclick: () => printBoxes(list.filter((b) => b.status !== 'destroyed')) }, tx('printStickers'))] : [] })];
  } else if (aTab === 'loans') {
    const out = all.filter((b) => b.status === 'out');
    body = [card(null, out.length ? boxList(out) : h('div', { class: 'empty' }, t('nothing')), { flush: true }),
      loanHist.length ? card(tx('loanHistory'), h('ul', { class: 'list' }, loanHist.slice(0, 40).map((l) => h('li', null,
        h('div', { class: 'grow' }, h('div', null, h('span', { class: 'ref' }, l.box_code), ` ${l.box_title}`),
          h('div', { class: 'xs mut' }, [l.employee_name, `${tx('since')} ${d(l.out_at)}`, l.returned_at ? `${tx('returned')} ${d(l.returned_at)}` : tx('bOut')].filter(Boolean).join(' · ')))))), { flush: true }) : null] as Node[];
  } else {
    const wait = all.filter((b) => b.destroy_status === 'waiting'), appr = all.filter((b) => b.destroy_status === 'approved'), due = all.filter((b) => b.status === 'stored' && !b.destroy_id && b.destroy_after && b.destroy_after <= today0());
    body = [
      card(`${tx('bWaiting')} (${wait.length})`, wait.length ? boxList(wait) : h('div', { class: 'empty' }, t('nothing')), { flush: true }),
      card(`${tx('bApproved')} (${appr.length})`, appr.length ? boxList(appr) : h('div', { class: 'empty' }, t('nothing')), { flush: true }),
      card(`${tx('bDue')} (${due.length})`, due.length ? boxList(due) : h('div', { class: 'empty' }, t('nothing')), { flush: true }),
      destroyHist.length ? card(tx('destroyLog'), h('ul', { class: 'list' }, destroyHist.map((x) => h('li', null,
        h('div', { class: 'grow' }, h('div', null, h('span', { class: 'ref' }, x.box_code), ` ${x.box_title}`),
          h('div', { class: 'xs mut' }, [d(x.destroyed_on), x.method, x.witness ? `${tx('witness')}: ${x.witness}` : null, `${tx('approvedBy')}: ${x.decided_by_name}`].filter(Boolean).join(' · ')))))), { flush: true }) : null,
      h('div', { class: 'mut sm' }, tx('destroyHelp')),
    ] as Node[];
  }
  return [strip, searchBar(true), ...(Array.isArray(body) ? body : [body])];
}

function editBox(b?: Box) {
  const f = {
    title: h('input', { value: b?.title ?? '', required: true }),
    unit_id: h('select', null, opt('', t('none'), !b?.unit_id), units.map((u) => opt(u.id, u.name, u.id === b?.unit_id))),
    site_id: h('select', null, siteOpts(b?.site_id ?? siteFilter)),
    room: h('input', { value: b?.room ?? '' }), shelf: h('input', { value: b?.shelf ?? '' }),
    doc_from: h('input', { type: 'date', value: b?.doc_from ?? '' }), doc_to: h('input', { type: 'date', value: b?.doc_to ?? '' }),
    destroy_after: h('input', { type: 'date', value: b?.destroy_after ?? '' }),
    contents: h('textarea', { rows: 4, placeholder: tx('contentsHint') }, b?.contents ?? ''), note: h('input', { value: b?.note ?? '' }),
  };
  const { close } = sheet(b ? `${t('edit')} · ${b.code}` : tx('newBox'), [
    h('div', { class: 'fg' }, field(tx('boxTitle'), f.title), field(tx('ownerUnit'), f.unit_id), field(t('site'), f.site_id), field(tx('room'), f.room),
      field(tx('shelf'), f.shelf), field(tx('docFrom'), f.doc_from), field(tx('docTo'), f.doc_to), field(tx('destroyAfter'), f.destroy_after, { help: tx('destroyAfterHelp') })),
    field(tx('contents'), f.contents, { full: true }), field(t('note'), f.note, { full: true }),
  ] as Node[], [h('button', { type: 'submit', class: 'btn p' }, t('save'))], async () => {
    if (!(await mfa())) return;
    const p: Record<string, unknown> = { id: b?.id ?? '' };
    for (const [k, el] of Object.entries(f)) p[k] = (el as HTMLInputElement).value.trim();
    try { const r = await rpc<Box>('box_save', { p }); close(); toast(`${tx('saved')} · ${r.code}`); await refresh(); } catch { /* shown */ }
  });
}

function showBox(b: Box) {
  const mine = b.destroy_requested_by === me.employee?.id;
  const rows: [string, string | null | undefined][] = [[tx('ownerUnit'), b.unit_name], [tx('place'), place(b)], [tx('docRange'), [b.doc_from && d(b.doc_from), b.doc_to && d(b.doc_to)].filter(Boolean).join(' – ')],
    [tx('destroyAfter'), b.destroy_after ? d(b.destroy_after) : null], [tx('holder'), b.holder_name ? `${b.holder_name} · ${tx('since')} ${d(b.out_at)}${b.due_back ? ' · ' + tx('dueBack') + ' ' + d(b.due_back) : ''}` : null],
    [tx('destroyReason'), b.destroy_reason ? `${b.destroy_reason} (${b.destroy_requested_by_name})` : null], [tx('approvedBy'), b.destroy_decided_by_name],
    [tx('destroyedOn'), b.destroyed_on ? d(b.destroyed_on) : null], [t('note'), b.note]];
  const hist = loanHist.filter((l) => l.box_id === b.id);
  const { close } = sheet(`${b.code} · ${b.title}`, [
    h('div', { class: 'row' }, boxPill(b)),
    h('div', { class: 'fg' }, rows.filter(([, v]) => v).map(([l, v]) => h('div', { class: 'fl' }, h('label', null, l), h('div', null, v!)))),
    b.contents ? [h('div', { class: 'dsec' }, tx('contents')), h('div', { class: 'sm prewrap' }, b.contents)] : null,
    hist.length ? [h('div', { class: 'dsec' }, tx('loanHistory')), h('ul', { class: 'list' }, hist.map((l) => h('li', null, h('div', { class: 'grow sm' },
      `${l.employee_name} · ${d(l.out_at)} → ${l.returned_at ? d(l.returned_at) : tx('bOut')}`))))] : null,
    b.destroy_status === 'waiting' && mine ? h('div', { class: 'mut sm' }, tx('needOther')) : null,
  ] as Node[], [
    b.status !== 'destroyed' ? h('button', { type: 'button', class: 'btn', onclick: () => printBoxes([b]) }, tx('printSticker')) : null,
    b.status === 'stored' && !b.destroy_id ? h('button', { type: 'button', class: 'btn', onclick: () => { close(); editBox(b); } }, t('edit')) : null,
    b.status === 'stored' && !b.destroy_id ? h('button', { type: 'button', class: 'btn', onclick: () => { close(); lendBox(b); } }, tx('lend')) : null,
    b.status === 'out' ? h('button', { type: 'button', class: 'btn p', onclick: async () => { if (!(await mfa())) return; try { await rpc('box_return', { p_box: b.id, p_note: null }); close(); toast(tx('saved')); await refresh(); } catch { /* shown */ } } }, tx('returnBox')) : null,
    b.status === 'stored' && !b.destroy_id ? h('button', { type: 'button', class: 'btn d', onclick: () => { close(); askDestroy(b); } }, tx('askDestroy')) : null,
    b.destroy_status === 'waiting' && !mine ? h('button', { type: 'button', class: 'btn', onclick: () => { close(); decideDestroy(b, false); } }, tx('turnDown')) : null,
    b.destroy_status === 'waiting' && !mine ? h('button', { type: 'button', class: 'btn p', onclick: () => { close(); decideDestroy(b, true); } }, tx('approve')) : null,
    b.destroy_status === 'approved' ? h('button', { type: 'button', class: 'btn p', onclick: () => { close(); recordDestroyed(b); } }, tx('recordDestroyed')) : null,
  ] as Node[]);
}

function lendBox(b: Box) {
  const who = h('select', { required: true }, opt('', '—', true), emps.map((e) => opt(e.id, e.full_name)));
  const due = h('input', { type: 'date' }), note = h('input');
  const { close } = sheet(`${tx('lend')} · ${b.code}`, [h('div', { class: 'fg' }, field(tx('lendTo'), who), field(tx('dueBack'), due), field(t('note'), note, { full: true }))],
    [h('button', { type: 'submit', class: 'btn p' }, tx('lend'))], async () => {
      if (!(await mfa())) return;
      try { await rpc('box_lend', { p_box: b.id, p_employee: who.value, p_due: due.value || null, p_note: note.value }); close(); toast(tx('saved')); await refresh(); } catch { /* shown */ }
    });
}

function askDestroy(b: Box) {
  const why = h('textarea', { rows: 2, required: true }, b.destroy_after && b.destroy_after <= today0() ? tx('periodOver') : '');
  const { close } = sheet(`${tx('askDestroy')} · ${b.code}`, [h('div', { class: 'mut sm' }, tx('destroyHelp')), field(tx('destroyReason'), why, { full: true })],
    [h('button', { type: 'submit', class: 'btn d' }, tx('askDestroy'))], async () => {
      if (!(await mfa())) return;
      try { await rpc('box_destroy_request', { p_box: b.id, p_reason: why.value }); close(); toast(tx('saved')); await refresh(); } catch { /* shown */ }
    });
}

function decideDestroy(b: Box, ok: boolean) {
  const note = h('textarea', { rows: 2, required: !ok });
  const { close } = sheet(`${ok ? tx('approve') : tx('turnDown')} · ${b.code}`, [
    h('div', { class: 'sm' }, `${b.title} · ${tx('destroyReason')}: ${b.destroy_reason ?? ''} (${b.destroy_requested_by_name ?? ''})`),
    field(ok ? t('note') : tx('reason'), note, { full: true })],
  [h('button', { type: 'submit', class: ok ? 'btn p' : 'btn d' }, ok ? tx('approve') : tx('turnDown'))], async () => {
    if (!(await mfa())) return;
    try { await rpc('box_destroy_decide', { p_id: b.destroy_id, p_approve: ok, p_note: note.value }); close(); toast(tx('saved')); await refresh(); } catch { /* shown */ }
  });
}

function recordDestroyed(b: Box) {
  const method = h('input', { required: true, placeholder: tx('methodHint') }), witness = h('input'), on = h('input', { type: 'date', required: true, value: today0(), max: today0() });
  const { close } = sheet(`${tx('recordDestroyed')} · ${b.code}`, [h('div', { class: 'fg' }, field(tx('method'), method), field(tx('witness'), witness), field(tx('destroyedOn'), on)),
    h('div', { class: 'mut sm' }, tx('egrcNote'))], [h('button', { type: 'submit', class: 'btn p' }, tx('recordDestroyed'))], async () => {
    if (!(await mfa())) return;
    try { await rpc('box_destroyed', { p_id: b.destroy_id, p_method: method.value, p_witness: witness.value, p_on: on.value }); close(); toast(tx('saved')); await refresh(); } catch { /* shown */ }
  });
}

async function printBoxes(list: Box[]) {
  printNodes(await Promise.all(list.map(async (b) => h('div', { class: 'boxprint' },
    h('div', { class: 'bx-top' }, tx('archiveBox')),
    h('div', { class: 'bx-row' }, await qrImg('AB:' + b.code, 'bx-qr'), h('div', null,
      h('div', { class: 'bx-code' }, b.code), h('div', { class: 'bx-title' }, b.title),
      h('div', null, place(b)), b.unit_name ? h('div', null, b.unit_name) : null,
      b.destroy_after ? h('div', null, `${tx('destroyAfter')}: ${d(b.destroy_after)}`) : null))))));
}

// ---------- floor plans ----------
type FPlan = { id: string; site_id: string; site_code: string; name: string; level: number; image_path: string | null; width: number | null; height: number | null; note: string | null; pins: number };
type FPin = { id: string; plan_id: string; kind: 'asset' | 'checkpoint' | 'note'; asset_id: string | null; checkpoint_id: string | null; label: string | null; x: number; y: number;
  asset_code: string | null; asset_name: string | null; asset_status: string | null; checkpoint_code: string | null; checkpoint_name: string | null };
let fplans: FPlan[] = [], fpins: FPin[] = [];
let planOpen: FPlan | null = null;
let pinMode: { kind: 'new' } | { kind: 'move'; pin: FPin } | null = null;
const planImg = new Map<string, string>();

async function planUrl(p: FPlan) {
  if (!p.image_path) return null;
  if (planImg.has(p.image_path)) return planImg.get(p.image_path)!;
  const { data, error } = await sb.storage.from('floor-plans').download(p.image_path);
  if (error || !data) return null;
  const u = URL.createObjectURL(data); planImg.set(p.image_path, u); return u;
}

function floorPlansCard(siteId: string) {
  const list = fplans.filter((p) => p.site_id === siteId).sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
  return card(`${tx('floorPlans')} (${list.length})`, list.length ? h('ul', { class: 'list' }, list.map((p) => h('li', { class: 'r', onclick: () => { planOpen = p; pinMode = null; render(); } },
    h('div', { class: 'grow' }, h('b', null, p.name), h('div', { class: 'xs mut' }, `${tx('level')} ${p.level} · ${p.pins} ${tx('pins')}${p.image_path ? '' : ' · ' + tx('noPicture')}`))))) :
    h('div', { class: 'empty' }, tx('noPlans')), { flush: true, acts: [h('button', { class: 'btn sm', onclick: () => editPlanFloor(undefined, siteId) }, '+ ' + tx('addFloor'))] });
}

/** Shrinks a large picture to at most 4000 px wide and saves it as JPEG, keeping small PNGs as they are. */
async function preparePlanImage(file: File): Promise<{ blob: Blob; ext: string; w: number; h: number }> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 4000 / Math.max(bmp.width, bmp.height));
  if (scale === 1 && file.type === 'image/png' && file.size < 4e6) return { blob: file, ext: 'png', w: bmp.width, h: bmp.height };
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('image'))), 'image/jpeg', 0.85));
  return { blob, ext: 'jpg', w: c.width, h: c.height };
}

function editPlanFloor(p?: FPlan, siteId?: string) {
  const name = h('input', { value: p?.name ?? '', required: true, placeholder: tx('floorHint') });
  const level = h('input', { type: 'number', value: p?.level ?? 0 });
  const note = h('input', { value: p?.note ?? '' });
  const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', required: !p }) as HTMLInputElement;
  const { close } = sheet(p ? `${t('edit')} · ${p.name}` : tx('addFloor'), [
    h('div', { class: 'fg' }, field(tx('floorName'), name), field(tx('level'), level, { help: tx('levelHelp') }), field(tx('planPicture'), file, { help: p ? tx('pictureReplace') : tx('pictureHelp') }),
      field(t('note'), note)),
  ] as Node[], [
    p ? h('button', { type: 'button', class: 'btn d', onclick: async () => {
      if (!confirm(tx('removeFloorAsk'))) return;
      if (!(await mfa())) return;
      try { const path = await rpc<string | null>('plan_delete', { p_id: p.id }); if (path) await sb.storage.from('floor-plans').remove([path]);
        close(); planOpen = null; toast(tx('saved')); await refresh(); } catch { /* shown */ }
    } }, tx('removeFloor')) : null,
    h('button', { type: 'submit', class: 'btn p' }, t('save'))] as Node[], async () => {
    if (!(await mfa())) return;
    const sid = p?.site_id ?? siteId!;
    const body: Record<string, unknown> = { id: p?.id ?? '', site_id: sid, name: name.value.trim(), level: level.value, note: note.value.trim() };
    try {
      const f = file.files?.[0];
      if (f) {
        if (f.size > 25e6) { toast(tx('pictureBig'), 'err'); return; }
        const img = await preparePlanImage(f);
        if (img.blob.size > 10e6) { toast(tx('pictureBig'), 'err'); return; }
        const path = `${sid}/${crypto.randomUUID()}.${img.ext}`;
        const up = await sb.storage.from('floor-plans').upload(path, img.blob, { contentType: img.ext === 'png' ? 'image/png' : 'image/jpeg', upsert: false });
        if (up.error) { toast(errText(up.error), 'err'); return; }
        Object.assign(body, { image_path: path, width: img.w, height: img.h });
        if (p?.image_path) await sb.storage.from('floor-plans').remove([p.image_path]);
      }
      const r = await rpc<FPlan>('plan_save', { p: body }); close(); toast(tx('saved')); await refresh();
      planOpen = fplans.find((x) => x.id === r.id) ?? null; render();
    } catch { /* shown */ }
  });
}

const pinLabel = (x: FPin) => (x.kind === 'asset' ? `${x.asset_code} · ${x.asset_name}` : x.kind === 'checkpoint' ? `${x.checkpoint_code} · ${x.checkpoint_name}` : x.label ?? '');

function planView(p: FPlan) {
  const site = sdet.find((s) => s.id === p.site_id);
  const floors = fplans.filter((x) => x.site_id === p.site_id).sort((a, b) => a.level - b.level);
  const pins = fpins.filter((x) => x.plan_id === p.id);
  const placedA = new Set(fpins.filter((x) => x.asset_id).map((x) => x.asset_id)), placedC = new Set(fpins.filter((x) => x.checkpoint_id).map((x) => x.checkpoint_id));
  const freeEq = equip.filter((e) => e.site_id === p.site_id && !placedA.has(e.id)), freeCp = cps.filter((c) => c.site_id === p.site_id && c.active && !placedC.has(c.id));
  const stage = h('div', { class: 'fstage' + (pinMode ? ' picking' : '') });
  const img = h('img', { class: 'fimg', alt: p.name }) as HTMLImageElement;
  stage.appendChild(img);
  for (const x of pins) {
    const dot = h('button', { class: `fpin k-${x.kind}`, title: pinLabel(x), onclick: (e: Event) => { e.stopPropagation(); showPin(x); } },
      x.kind === 'asset' ? 'E' : x.kind === 'checkpoint' ? 'C' : 'i');
    dot.style.left = `${x.x * 100}%`; dot.style.top = `${x.y * 100}%`;
    stage.appendChild(dot);
  }
  stage.addEventListener('click', (e: MouseEvent) => {
    if (!pinMode) return;
    const r = img.getBoundingClientRect(); const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    if (x < 0 || x > 1 || y < 0 || y > 1) return;
    const mode = pinMode; pinMode = null;
    if (mode.kind === 'move') void savePin({ id: mode.pin.id, plan_id: p.id, kind: mode.pin.kind, x, y });
    else newPin(p, x, y, freeEq, freeCp);
  });
  if (p.image_path) void planUrl(p).then((u) => { if (u) img.src = u; else stage.replaceChildren(h('div', { class: 'empty' }, tx('pictureFail'))); });
  else stage.replaceChildren(h('div', { class: 'empty' }, tx('noPicture')));
  return [
    h('div', { class: 'filters' }, h('button', { class: 'btn', onclick: () => { planOpen = null; pinMode = null; render(); } }, '← ' + (site ? `${site.code} · ${sdName(site)}` : tx('back'))),
      h('select', { onchange: (e: Event) => { planOpen = floors.find((x) => x.id === (e.target as HTMLSelectElement).value) ?? p; pinMode = null; render(); } },
        floors.map((x) => opt(x.id, x.name, x.id === p.id))),
      h('button', { class: 'btn' + (pinMode?.kind === 'new' ? ' p' : ''), disabled: !p.image_path, onclick: () => { pinMode = pinMode ? null : { kind: 'new' }; render(); } }, pinMode?.kind === 'new' ? tx('tapPlan') : '+ ' + tx('addPin')),
      h('button', { class: 'btn ghost', onclick: () => editPlanFloor(p) }, t('edit'))),
    pinMode ? h('div', { class: 'banner info' }, pinMode.kind === 'move' ? `${tx('tapNewPlace')}: ${pinLabel(pinMode.pin)}` : tx('tapToPlace')) : null,
    card(null, stage, { flush: true }),
    h('div', { class: 'row xs mut' }, h('span', null, h('i', { class: 'fpin k-asset sm' }, 'E'), ' ', tx('kpiEquip')), h('span', null, h('i', { class: 'fpin k-checkpoint sm' }, 'C'), ' ', tx('checkpoints')),
      h('span', null, h('i', { class: 'fpin k-note sm' }, 'i'), ' ', tx('notePin'))),
    pins.length ? card(`${tx('pins')} (${pins.length})`, h('ul', { class: 'list' }, pins.map((x) => h('li', { class: 'r', onclick: () => showPin(x) }, h('div', { class: 'grow' }, pinLabel(x)),
      h('span', { class: 'xs mut' }, x.kind === 'asset' ? tx('kpiEquip') : x.kind === 'checkpoint' ? tx('checkpoints') : tx('notePin'))))), { flush: true }) : null,
    freeEq.length || freeCp.length ? h('div', { class: 'mut sm' }, `${tx('notPlaced')}: ${freeEq.length} ${tx('kpiEquip').toLowerCase()}, ${freeCp.length} ${tx('checkpoints').toLowerCase()}`) : null,
  ];
}

async function savePin(body: Record<string, unknown>) {
  if (!(await mfa())) return;
  try { await rpc('pin_save', { p: body }); toast(tx('saved')); await refresh(); } catch { /* shown */ }
}

function newPin(p: FPlan, x: number, y: number, freeEq: Equip[], freeCp: Checkpoint[]) {
  const kind = h('select', null, opt('asset', tx('kpiEquip'), true), opt('checkpoint', tx('checkpoints')), opt('note', tx('notePin'))) as HTMLSelectElement;
  const eqSel = h('select', null, opt('', '—', true), freeEq.map((e) => opt(e.id, `${e.code} · ${e.name}`)), equip.filter((e) => e.site_id === p.site_id && !freeEq.includes(e)).map((e) => opt(e.id, `${e.code} · ${e.name} (${tx('movePin')})`))) as HTMLSelectElement;
  const cpSel = h('select', null, opt('', '—', true), freeCp.map((c) => opt(c.id, `${c.code} · ${c.name}`)), cps.filter((c) => c.site_id === p.site_id && !freeCp.includes(c)).map((c) => opt(c.id, `${c.code} · ${c.name} (${tx('movePin')})`))) as HTMLSelectElement;
  const label = h('input', { placeholder: tx('noteHint') }) as HTMLInputElement;
  const fEq = field(tx('kpiEquip'), eqSel), fCp = field(tx('checkpoints'), cpSel), fLb = field(tx('pinLabel'), label);
  const sync = () => { fEq.classList.toggle('hide', kind.value !== 'asset'); fCp.classList.toggle('hide', kind.value !== 'checkpoint'); fLb.classList.toggle('hide', kind.value !== 'note'); };
  kind.addEventListener('change', sync); sync();
  const { close } = sheet(tx('addPin'), [h('div', { class: 'fg' }, field(tx('kind'), kind), fEq, fCp, fLb)],
    [h('button', { type: 'submit', class: 'btn p' }, t('save'))], async () => {
      close();
      await savePin({ plan_id: p.id, kind: kind.value, asset_id: eqSel.value || null, checkpoint_id: cpSel.value || null, label: label.value, x, y });
    });
}

function showPin(x: FPin) {
  const e = x.asset_id ? equip.find((q) => q.id === x.asset_id) : null;
  const { close } = sheet(pinLabel(x), [
    h('div', { class: 'sm mut' }, x.kind === 'asset' ? tx('kpiEquip') : x.kind === 'checkpoint' ? tx('checkpoints') : tx('notePin')),
    x.kind === 'asset' && x.asset_status ? h('div', { class: 'sm' }, `${tx('status')}: ${x.asset_status}`) : null,
  ] as Node[], [
    e ? h('button', { type: 'button', class: 'btn', onclick: () => { close(); planOpen = null; siteOpen = null; q = e.code; goTab('equipment'); } }, tx('openEquip')) : null,
    h('button', { type: 'button', class: 'btn', onclick: () => { close(); pinMode = { kind: 'move', pin: x }; render(); } }, tx('movePin')),
    h('button', { type: 'button', class: 'btn d', onclick: async () => { if (!(await mfa())) return; try { await rpc('pin_delete', { p_id: x.id }); close(); toast(tx('saved')); await refresh(); } catch { /* shown */ } } }, tx('removePin')),
  ] as Node[]);
}

start().catch((e) => mount(root, h('div', { class: 'auth' }, h('div', { class: 'box' }, errText(e), h('button', { class: 'go', onclick: () => location.reload() }, t('retry'))))));


// ---------- sites and equipment kept here (owner rule, 12-31) ----------
/** Add or change a site's main record while Facility keeps sites (HR, Assets and Admin then show them read-only). */
async function siteCoreForm(id?: string) {
  const th = lang === 'th';
  const cur = id ? ((await sb.from('sites').select('*').eq('id', id).maybeSingle()).data as Record<string, string | number | null> | null) : null;
  const v = (k: string) => (cur?.[k] ?? '') as string;
  const f = {
    code: h('input', { value: v('code'), placeholder: 'SITE-001' }), name: h('input', { required: true, value: v('name') }), name_th: h('input', { value: v('name_th') }),
    site_type: h('input', { value: v('site_type') }), status: h('select', null, ['Active', 'Closed'].map((x) => opt(x, x, (v('status') || 'Active') === x))),
    unit_id: h('select', null, opt('', t('none'), !v('unit_id')), units.map((u) => opt(u.id, u.name, u.id === v('unit_id')))),
    address: h('textarea', { rows: 2 }, v('address')), province: h('input', { value: v('province') }), postcode: h('input', { value: v('postcode') }),
    country: h('input', { value: v('country') || 'Thailand' }), lat: h('input', { type: 'number', step: 'any', value: v('lat') }), lng: h('input', { type: 'number', step: 'any', value: v('lng') }),
    radius_m: h('input', { type: 'number', min: '20', max: '5000', value: v('radius_m') || '150' }),
  };
  const { close } = sheet(id ? `${th ? 'แก้ไข' : 'Edit'} · ${v('code')}` : (th ? 'เพิ่มสถานที่' : 'Add site'), [h('div', { class: 'fg' },
    field(t('code'), f.code), field(tx('status'), f.status), field(tx('siteName'), f.name), field(th ? 'ชื่อ (ไทย)' : 'Name (Thai)', f.name_th),
    field(tx('siteType'), f.site_type), field(th ? 'หน่วยงาน' : 'Department', f.unit_id), field(th ? 'ที่อยู่' : 'Address', f.address, { full: true }),
    field(tx('province'), f.province), field(th ? 'รหัสไปรษณีย์' : 'Postcode', f.postcode), field(th ? 'ประเทศ' : 'Country', f.country),
    field(th ? 'ละติจูด' : 'Latitude', f.lat), field(th ? 'ลองจิจูด' : 'Longitude', f.lng), field(th ? 'รัศมีลงเวลา (เมตร)' : 'Clock-in radius (m)', f.radius_m))],
  [h('button', { type: 'submit', class: 'btn p' }, t('save'))], async () => {
    if (!(await ensureMfa(root, () => render()))) return;
    const p: Record<string, string> = { id: id ?? '' };
    for (const [k, el] of Object.entries(f)) p[k] = el.value.trim();
    try { await rpc('fac_site_core_save', { p }); } catch { return; }
    close(); toast(tx('saved')); await refresh();
  });
}

/** Add or change equipment while Assets is off (group GA). */
function equipForm(e?: Equip) {
  const th = lang === 'th';
  const f = {
    code: h('input', { value: e?.code ?? '', placeholder: th ? 'เว้นว่างเพื่อออกเลขอัตโนมัติ' : 'Leave blank for the next number' }), name: h('input', { required: true, value: e?.name ?? '' }),
    name_th: h('input', { value: e?.name_th ?? '' }), asset_type: h('input', { value: e?.asset_type ?? '' }),
    site_id: h('select', null, opt('', t('none'), !e?.site_id), fsites.map((x) => opt(x.id, `${x.code} · ${sname(x)}`, x.id === e?.site_id))), location: h('input', { value: e?.location ?? '' }),
    make: h('input', { value: e?.make ?? '' }), model: h('input', { value: e?.model ?? '' }), serial_no: h('input', { value: e?.serial_no ?? '' }),
    criticality: h('select', null, ['low', 'medium', 'high', 'critical'].map((x) => opt(x, x, x === (e?.criticality ?? 'medium')))),
    status: h('select', null, [['active', th ? 'ใช้งาน' : 'In use'], ['out_of_service', tx('outOfService')], ['retired', th ? 'ปลดระวาง' : 'Retired']].map(([x, l]) => opt(x, l, x === (e?.status ?? 'active')))),
  };
  const { close } = sheet(e ? `${th ? 'แก้ไข' : 'Edit'} · ${e.code}` : (th ? 'เพิ่มอุปกรณ์' : 'Add equipment'), [h('div', { class: 'fg' },
    field(t('code'), f.code), field(th ? 'ประเภท' : 'Type', f.asset_type), field(t('name'), f.name), field(th ? 'ชื่อ (ไทย)' : 'Name (Thai)', f.name_th),
    field(t('site'), f.site_id), field(th ? 'ตำแหน่ง' : 'Location', f.location), field(th ? 'ยี่ห้อ' : 'Make', f.make), field(th ? 'รุ่น' : 'Model', f.model),
    field(th ? 'หมายเลขซีเรียล' : 'Serial no.', f.serial_no), field(tx('criticality'), f.criticality), field(tx('status'), f.status))],
  [h('button', { type: 'submit', class: 'btn p' }, t('save'))], async () => {
    if (!(await ensureMfa(root, () => render()))) return;
    const p: Record<string, string> = { id: e?.id ?? '' };
    for (const [k, el] of Object.entries(f)) p[k] = el.value.trim();
    try { await rpc('app_equipment_save', { p_app: 'facility', p }); } catch { return; }
    close(); toast(tx('saved')); await refresh();
  });
}
