/* =====================================================================
   V2 (calm professional only). Everything below replaces or extends v1:
   - the page never reloads: the sidebar, top bar, main area and overlay
     layer are separate regions, and each is patched only when its HTML
     changed, keeping focus, caret and scroll;
   - records, updates and workflow explainers open in right side sheets
     with tabs; create/edit flows stay as centred dialogs; Ctrl K opens a
     command palette; ? lists the keyboard shortcuts;
   - dialogs and sheets trap focus, close on Esc and return focus to the
     button that opened them; a live region reads every confirmation;
   - one primary action per area, destructive actions in red, demo-only
     steps dashed and labelled;
   - Settings, Billing and Workflows have tabs; the client page has an
     at-a-glance rail; the portal home leads with one task.
   ===================================================================== */
document.documentElement.lang = 'en';
S.dir = 'pro'; S.seen = 0; S.recTab = 'details'; S.updTab = 'all'; S.wfTab = 'how';
const V2 = { trigger: null, layerOpen: false };

/* ---------- region patching ---------- */
function keyOf(el) {
  if (!el || el === document.body || !el.getAttribute) return null;
  if (el.id) return '#' + CSS.escape(el.id);
  const parts = ['data-act', 'data-go', 'data-ch', 'data-f', 'data-arg', 'data-file', 'data-view', 'name', 'value'].filter(a => el.hasAttribute(a)).map(a => `[${a}="${CSS.escape(el.getAttribute(a))}"]`);
  return parts.length ? el.tagName.toLowerCase() + parts.join('') : null;
}
function focusables(root) {
  return [...root.querySelectorAll('button:not([disabled]), a[href], input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')].filter(e => e.getClientRects().length);
}
function patch(el, html) {
  if (!el || el._h === html) return false;
  const ae = document.activeElement; const inside = !!ae && el.contains(ae) && ae !== el;
  const k = inside ? keyOf(ae) : null; const fi = inside ? focusables(el).indexOf(ae) : -1;
  const sel = inside && typeof ae.selectionStart === 'number' ? [ae.selectionStart, ae.selectionEnd] : null;
  const sc = [...el.querySelectorAll('.kanban, .tw, .body')].map(x => [x.scrollLeft, x.scrollTop]);
  el.innerHTML = html; el._h = html;
  el.querySelectorAll('tr.click').forEach(tr => { tr.tabIndex = 0; });
  const ns = [...el.querySelectorAll('.kanban, .tw, .body')];
  if (ns.length === sc.length) ns.forEach((x, i) => { x.scrollLeft = sc[i][0]; x.scrollTop = sc[i][1]; });
  if (inside) {
    let n = null; try { n = k ? el.querySelector(k) : null; } catch (x) { n = null; }
    if (!n && fi >= 0) { const f = focusables(el); n = f[Math.min(fi, f.length - 1)]; }
    if (n) { n.focus({ preventScroll: true }); if (sel && n.setSelectionRange) try { n.setSelectionRange(sel[0], sel[1]); } catch (x) { /* not a text field */ } }
  }
  return true;
}
const shellHtml = () => `<button class="skip" data-act="skip">Skip to content</button><div class="pro"><aside class="side" id="side" aria-label="Main"></aside><div><header class="top" id="top"></header><main class="content" id="main" tabindex="-1"></main></div></div><div id="layer"></div><div id="live" class="sr" role="status" aria-live="polite"></div>`;
render = function () {
  const app = $('#app'); const r = route(); const [name, ...args] = r.split('-');
  const scr = (S.view === 'client' ? (name === 'portal' ? R.portal : null) : (name !== 'portal' ? R[name] : null)) || (S.view === 'firm' ? R.today : R.portal);
  app.className = 'd-pro';
  if (!$('#main')) app.innerHTML = shellHtml();
  $('.pro').classList.toggle('drawer', !!S.drawer);
  const main = scr(...args);
  patch($('#side'), sideHtml(r)); patch($('#top'), topHtml()); patch($('#main'), main);
  const lay = layerHtml(); const was = V2.layerOpen; patch($('#layer'), lay); V2.layerOpen = !!lay;
  showCurrentTabs();
  focusFlow();
  if (lay && !was) { const L = $('#layer'); if (!L.contains(document.activeElement)) { const a = L.querySelector('[data-autofocus]') || focusables(L)[0]; if (a) a.focus({ preventScroll: true }); } }
  if (!lay && was) returnFocus();
  renderToast();
};
/* A tab strip that scrolls sideways (phones) keeps its current tab in view after every redraw. */
function showCurrentTabs() {
  document.querySelectorAll('.tabs').forEach(t => {
    if (t.scrollWidth <= t.clientWidth) return;
    const c = t.querySelector('[aria-current="page"], [aria-current="true"], [aria-selected="true"]'); if (!c) return;
    const tr = t.getBoundingClientRect(); const cr = c.getBoundingClientRect();
    if (cr.left < tr.left || cr.right > tr.right) t.scrollLeft += cr.left - tr.left - (tr.width - cr.width) / 2;
  });
}
function returnFocus() {
  let n = null; try { n = V2.trigger ? document.querySelector('#side ' + V2.trigger + ', #top ' + V2.trigger + ', #main ' + V2.trigger) : null; } catch (x) { n = null; }
  if (n) n.focus({ preventScroll: true }); else { const h = $('#main h1'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } }
}
const _renderToast = renderToast;
renderToast = function () { _renderToast(); const t = $('#toast'); if (t) t.removeAttribute('role'); const l = $('#live'); if (l && S.toast && l.textContent !== S.toast) l.textContent = S.toast; };

/* ---------- sidebar and top bar ---------- */
const BADGE = { triage: 'unassigned', pipelines: 'open jobs', onboarding: 'open enquiries', documents: 'to sort', proposals: 'not signed yet', billing: 'overdue', 'portal-home': 'to do', 'portal-messages': 'unread' };
function sideHtml(r) {
  const nav = navItems().map(([g, items]) => `<nav class="ng" aria-label="${esc(g)}"><span aria-hidden="true">${g}</span>${items.map(i => `<button data-go="${i[0]}" aria-current="${isCur(i[0], r) ? 'page' : 'false'}"${i[2] ? ` title="${i[2]} ${BADGE[i[0]] || ''}"` : ''}><span>${i[1]}</span>${i[2] ? `<span class="c${i[0] === 'billing' ? ' warn' : ''}">${i[2]}<span class="sr"> ${BADGE[i[0]] || ''}</span></span>` : ''}</button>`).join('')}</nav>`).join('');
  const cover = S.view === 'firm' && away('iv') ? `<nav class="ng" aria-label="Covering"><span aria-hidden="true">Covering</span><button data-act="coverList"><span>Иво's clients until 10 Dec</span><span class="c">4<span class="sr"> client groups</span></span></button></nav>` : '';
  return `<div class="brand"><i aria-hidden="true">П</i><div><b>Кантора „Пример“</b><small>${S.view === 'firm' ? Object.keys(MEM).length + ' people · ' + Object.keys(G).length + ' client groups' : 'Your accountants'}</small></div></div>${nav}${cover}
    <div class="demo"><span>Demo · view as</span><div class="seg" role="group" aria-label="View as"><button data-view="firm" aria-pressed="${S.view === 'firm'}">Firm</button><button data-view="client" aria-pressed="${S.view === 'client' && S.pp !== 'ind'}" title="Мария Стоянова, who owns a group of companies">Client</button><button data-go="${S.ind.acct ? 'portal-me-home' : 'portal-me'}" aria-pressed="${S.view === 'client' && S.pp === 'ind'}" title="A private person who signs up for a personal tax return">Individual</button></div>${S.view === 'firm' ? '<button class="btn sm ghost" data-act="keys">Keyboard shortcuts <kbd>?</kbd></button>' : ''}</div>`;
}
function topHtml() {
  const unread = Math.max(0, S.feed.length - (S.seen || 0));
  return `<button class="btn menu-btn" data-act="drawer" aria-expanded="${!!S.drawer}" aria-controls="side">Menu</button>${S.view === 'firm' ? '<button class="search-btn" data-act="focusSearch" aria-haspopup="dialog"><span>Search or jump to…</span><span class="kbd">Ctrl K</span></button>' : ''}<span class="grow"></span><button class="btn" data-act="bell" aria-haspopup="dialog">Updates${unread ? ` <span class="chip info">${unread}<span class="sr"> new</span></span>` : ''}</button><span class="small muted who">${who()}</span>`;
}

/* ---------- buttons: one primary per area, red for destructive, dashed for demo-only ---------- */
const DANGER = /^(Remove|Revoke|Deactivate|Cancel|Mark lost|Mark missed|Withdraw|Delete|Issue a credit note|Client declined|Write off|Reject|Disconnect)/;
actBtn = function (t, r, label, target, flow, pri) {
  const sim = /^Simulate: /.test(label); const shown = sim ? label.charAt(10).toUpperCase() + label.slice(11) : label;
  const cls = 'btn sm' + (sim ? ' sim' : DANGER.test(label) ? ' danger' : pri ? ' pri' : '');
  const tt = sim ? ' title="Demo only: in the product the client or the system does this"' : '';
  if (typeof flow === 'function') return `<button class="${cls}"${tt} data-go="${flow(r)}">${esc(shown)}</button>`;
  if (flow) return `<button class="${cls}"${tt} data-act="flow" data-arg="${flow}|${t}|${r.id}">${esc(shown)}</button>`;
  if (target === '') return `<button class="${cls}"${tt} data-act="advLog" data-arg="${t}|${r.id}|${esc(label)}">${esc(shown)}</button>`;
  return `<button class="${cls}"${tt} data-act="adv" data-arg="${t}|${r.id}|${target}">${esc(shown)}</button>`;
};
/* In lists (max given) every button is secondary; the record sheet carries the primary next step. */
acts = function (t, r, max) {
  if (t === 'job' && ownReview(r)) return `<span class="small muted">Waiting for ${MEM[actual(r.rev)].s} to review</span>`;
  const s = stInfo(t, r.st); const nx = nextOf(t, r.st); const out = [];
  if (s[3] && nx) out.push(actBtn(t, r, simLabel(t, nx, s[3]), nx, s[5], !max));
  ((LIFE[t].alt || {})[r.st] || []).forEach(a => out.push(actBtn(t, r, a[0], a[1], a[2], false)));
  return (max ? out.slice(0, max) : out).join('');
};
const DESTRUCTIVE_FLOWS = ['remove', 'writeoff', 'personRm', 'offmember'];
const _flowView = flowView;
flowView = function () { const h = _flowView(); return DESTRUCTIVE_FLOWS.includes(S.flow.id) ? h.replace(/<button class="btn pri" data-act="fNext">(?!Next<)/, '<button class="btn danger" data-act="fNext">') : h; };
triSeg = function (lst) {
  const boxes = RX.mbox.filter(m => m.st === 'live' && (m.kind === 'shared' || m.owner === ME)).map(m => m.t);
  const b = (k, label) => `<button data-act="triF" data-arg="${k}" aria-pressed="${(S.triF || 'all') === k}">${label}</button>`;
  const un = lst.filter(t => !t.who).length;
  return `<div class="seg" role="group" aria-label="Show">${b('all', 'All (' + lst.length + ')')}${boxes.map(x => b(x, x.split('@')[0] + '@ (' + lst.filter(t => t.addr === x).length + ')')).join('')}${b('mine', 'Mine')}</div>${un ? chip(un + ' unassigned', 'warn') : ''}`;
};

/* ---------- the overlay layer ---------- */
function layerHtml() {
  if (S.flow) return flowView();
  if (S.rec) return recSheet();
  const p = S.pop || '';
  if (p === 'bell') return updatesSheet();
  if (p === 'cmd') return cmdView();
  if (p === 'keys') return keysView();
  if (p.startsWith('wf:')) return wfSheet(p.slice(3));
  return '';
}
function tabsHtml(act, items, cur) {
  return `<div class="tabs" role="tablist">${items.map(i => `<button role="tab" aria-selected="${i[0] === cur}" tabindex="${i[0] === cur ? 0 : -1}" data-act="${act}" data-arg="${i[0]}">${i[1]}${i[2] != null && i[2] !== '' ? `<span class="n">${i[2]}</span>` : ''}</button>`).join('')}</div>`;
}
function pageTabs(base, items, cur) {
  return `<nav class="tabs" aria-label="Sections">${items.map(i => `<button data-go="${base}-${i[0]}" aria-current="${i[0] === cur ? 'page' : 'false'}">${i[1]}${i[2] != null ? `<span class="n">${i[2]}</span>` : ''}</button>`).join('')}</nav>`;
}
function sheet(o) {
  return `<div class="sheet-wrap"><aside class="sheet${o.wide ? ' wide' : ''}" role="dialog" aria-modal="true" aria-labelledby="sheet-title"><header><div class="row between"><span class="small muted">${o.kicker || ''}</span><button class="btn sm ghost" data-act="closeLayer" aria-label="Close panel">Close</button></div><h2 class="h2" id="sheet-title" tabindex="-1" data-autofocus>${o.title}</h2>${o.extra || ''}${o.tabs || ''}</header><div class="body"${o.tabs ? ' role="tabpanel" aria-labelledby="sheet-title"' : ''}>${o.body}</div>${o.footer ? `<footer>${o.footer}</footer>` : ''}</aside></div>`;
}
function recSheet() {
  const t = S.rec.t; const r = rec(t, S.rec.id); if (!r) { S.rec = null; return ''; }
  const rows = RF[t] ? RF[t](r) : []; const D = EDIT[t]; const lk = D && D.lock ? D.lock(r) : '';
  const canEdit = D && !lk && (D.f || (D.flow && D.flow(r)));
  const del = DEL[t] && (!DEL[t].ok || DEL[t].ok(r)) ? `<button class="btn sm danger" data-act="flow" data-arg="remove|${t}|${r.id}">${esc(DEL[t].l)}</button>` : '';
  const cm = r.cm || []; const hs = r.h || []; const tab = S.recTab || 'details';
  let body;
  if (tab === 'comments') body = `<div class="stack" style="gap:8px">${cm.map(c => `<div class="msg note" style="align-self:flex-start;max-width:100%">${esc(c[2])}<div class="meta">${MEM[c[0]].s} · ${c[1]}</div></div>`).join('') || '<p class="muted" style="margin:0">No comments yet.</p>'}<label class="field"><span>Comment, seen by the firm only. @Даниела notifies her.</span><textarea class="in" id="recComment" rows="3"></textarea></label><div><button class="btn" data-act="recComment">Add comment</button></div></div>`;
  else if (tab === 'history') body = `<div class="hist">${hs.map(x => `<div><b>${x[0]}</b><span>${esc(x[1])}</span></div>`).join('') || '<div class="muted">Nothing yet.</div>'}</div>`;
  else if (tab === 'how') body = `<p style="margin:0;line-height:1.55">${esc(WFDOC[t] || '')}</p>${wfHow(t, r.st)}<div><button class="btn sm" data-act="wf" data-arg="${t}">All about this workflow</button></div>`;
  else body = `<dl class="kv small">${rows.map(x => `<dt>${x[0]}</dt><dd>${x[1]}</dd>`).join('')}</dl>${lk ? `<div class="notice small" style="display:block">${esc(lk)}</div>` : ''}${RB[t] ? RB[t](r) : ''}`;
  return sheet({ kicker: esc(LIFE[t].n), title: esc(recTitle(t, r)), extra: `<div class="row">${t === 'inv' ? invChip(r) : stChip(t, r)}</div>${lifeBar(t, r)}`,
    tabs: tabsHtml('recTab', [['details', 'Details'], ['comments', 'Comments', cm.length || ''], ['history', 'History', hs.length], ['how', 'How it works']], tab), body,
    footer: `${acts(t, r) || '<span class="small muted">No next step.</span>'}<span class="grow"></span>${canEdit ? `<button class="btn sm" data-act="edit" data-arg="${t}|${r.id}">Edit</button>` : ''}${del}` });
}
function updatesSheet() {
  const tab = S.updTab || 'all'; const fresh = S.feed.length - (S.seenWas || 0);
  const kinds = { all: () => true, team: x => /mention|review|covers|away|written|changed|deleted|disconnect/i.test(x.t), clients: x => /portal|uploaded|viewed|sign|paid|booking|asked|client/i.test(x.t) };
  const rows = S.feed.map((x, i) => [x, i]).filter(([x]) => kinds[tab](x));
  return sheet({ kicker: S.view === 'firm' ? 'Firm activity' : 'Your account', title: 'Updates',
    tabs: tabsHtml('updTab', [['all', 'All', S.feed.length], ['team', 'Team', S.feed.filter(kinds.team).length], ['clients', 'Clients', S.feed.filter(kinds.clients).length]], tab),
    body: `<div class="list">${rows.map(([x, i]) => `<div class="row" style="flex-wrap:nowrap;align-items:flex-start">${i < fresh ? '<span class="newdot"></span><span class="sr">New: </span>' : '<span style="width:7px;flex:none"></span>'}<span style="min-width:0">${esc(x.t)}<br><span class="small muted">${esc(x.at)}</span></span></div>`).join('') || '<div class="empty">Nothing here.</div>'}</div>`,
    footer: S.view === 'firm' ? '<button class="btn sm ghost" data-go="firm-notifications">Notification settings</button>' : '' });
}
function cmdItems() {
  const q = fold(S.cmdq || '');
  const cg = (route().match(/^client-(g\d+)/) || [])[1]; const here = cg && G[cg] && G[cg].st !== 'former' ? cg : '';
  const cmds = [['New task', 'flow', 'task'], ['New client (enquiry)', 'flow', 'enq'], ['New meeting', 'flow', 'meet'], [here ? 'Request documents · ' + G[here].n : 'Request documents (choose the client)', 'flow', 'request|' + here], ['Upload documents', 'flow', 'upload'], ['Log time', 'flow', 'logtime'], ['Run December invoices', 'flow', 'billrun'], ['New proposal', 'go', 'proposal-new'], ['Keyboard shortcuts', 'act', 'keys']].map(c => ({ g: 'Commands', t: c[0], s: '', k: c[1], a: c[2] }));
  const pages = firmNav().flatMap(g => g[1]).map(i => ({ g: 'Go to', t: i[1], s: '', k: 'go', a: i[0] }));
  const recs = searchIndex().map(h => ({ g: 'Records', t: h[0], s: h[1], k: 'go', a: h[2] }));
  return (q ? [...cmds, ...pages, ...recs].filter(x => fold(x.t + x.s).includes(q)) : [...cmds, ...pages]).slice(0, 14);
}
function cmdResults() {
  const items = cmdItems(); const sel = Math.min(S.cmdi || 0, items.length - 1); let g = '';
  return items.map((x, i) => {
    const head = x.g !== g ? `<div class="grp" role="presentation">${(g = x.g)}</div>` : '';
    const attr = x.k === 'go' ? `data-go="${x.a}"` : x.k === 'flow' ? `data-act="flow" data-arg="${x.a}"` : `data-act="${x.a}"`;
    return `${head}<button role="option" id="cmd-${i}" tabindex="-1" aria-selected="${i === sel}" ${attr}><span><b>${esc(x.t)}</b>${x.s ? `<br><span class="small muted">${esc(x.s)}</span>` : ''}</span><span class="small muted">${x.k === 'go' ? 'Open' : 'Run'}</span></button>`;
  }).join('') || '<div class="empty">Nothing found. Try a client, an EIK or a job.</div>';
}
function cmdView() {
  return `<div class="modal"><div class="dlg cmd" role="dialog" aria-modal="true" aria-label="Search and jump"><header><input class="in" id="cmdq" type="text" role="combobox" aria-expanded="true" aria-controls="cmdres" aria-autocomplete="list" aria-activedescendant="cmd-${S.cmdi || 0}" placeholder="Search clients, EIK, jobs, e-mails or a command" value="${esc(S.cmdq || '')}" autocomplete="off" data-autofocus></header><div class="body cmdres" id="cmdres" role="listbox" aria-label="Results">${cmdResults()}</div><footer><span><kbd>↑</kbd> <kbd>↓</kbd> move</span><span><kbd>Enter</kbd> open</span><span><kbd>Esc</kbd> close</span></footer></div></div>`;
}
function keysView() {
  const K = [['Ctrl K', 'Search or jump to anything'], ['?', 'This list'], ['N', 'New task'], ['C', 'New client'], ['G then T', 'Today'], ['G then I', 'Triage'], ['G then P', 'Pipelines'], ['G then C', 'Clients'], ['G then D', 'Documents'], ['G then B', 'Billing'], ['G then W', 'Workflows'], ['G then S', 'Settings'], ['Enter', 'Open the focused row'], ['← →', 'Move between tabs in a panel'], ['Esc', 'Close the panel or dialog']];
  return `<div class="modal"><div class="dlg" role="dialog" aria-modal="true" aria-labelledby="keys-h"><header><div class="row between"><h2 class="h2" id="keys-h" tabindex="-1" data-autofocus>Keyboard shortcuts</h2><button class="btn sm ghost" data-act="closeLayer">Close</button></div></header><div class="body"><div class="keys">${K.map(k => `<span>${k[0].split(' then ').map(x => `<kbd>${x}</kbd>`).join(' then ')}</span><span>${k[1]}</span>`).join('')}</div><p class="small muted" style="margin:0">Letter shortcuts work when you are not typing in a field.</p></div></div></div>`;
}

/* ---------- workflows: what each one does and how they connect ---------- */
const WFDOC = {
  enq: 'A prospect moves from the first enquiry to an active client. The proposal cannot go out until the AML checks are done; a high-risk client also needs partner approval.',
  task: 'Internal to-dos with an owner, a due date, an optional checklist and a client. They come from Today, a client page, Triage or a template.',
  job: 'Recurring work (VAT, payroll, monthly close) is created from each engagement on the 1st. The preparer does it, a different reviewer approves it, the client approves it if asked, and it is filed with КЕП and an NRA number. Filing sends the receipt and adds the fee to the next invoice.',
  deadline: 'Dates the firm must not miss. Filing deadlines show in red on the calendar and in Today, with reminders before.',
  meet: 'Meetings with clients or inside the firm. Clients accept invites or book free slots in the portal; notes are written after.',
  req: 'A checklist of documents asked from the client. Every upload ticks an item; reminders go out until it is complete, and a complete request starts the job.',
  file: 'Every file belongs to one company, one year and one type, and moves Received → Checked → Booked. A missing file can be requested in one click.',
  up: 'Uploads from the portal, e-mail or the office are scanned. Recognised files are sorted automatically; the rest wait in To sort.',
  mail: 'E-mails sent from Danak keep their status (sent, opened, replied) in the client file.',
  tri: 'Every e-mail to a connected inbox lands in Triage and leaves it with an owner, a client, a task, a reply or the archive.',
  nra: 'Letters from the NRA. The reply is drafted, approved by a partner who did not write it, and filed with КЕП.',
  poa: 'Powers of attorney for NRA and NSSI. The client signs, the firm registers it, and the client lead gets a task 21 days before it expires.',
  kep: 'Each person’s qualified e-signature. Expiry raises an alert 21 days before; an expired КЕП cannot be used to file.',
  contact: 'People at the client who can use the portal, with what they can see.',
  prop: 'Services and fees from the catalogue, signed online by the client. Signing creates the engagements, the recurring jobs and the billing.',
  inv: 'Invoices come from the engagements in a monthly run, plus unbilled extra work. Issued invoices never change; a credit note replaces them.',
  tpl: 'Reusable task lists, request lists, messages and intake forms. New templates are drafts until published.',
  rep: 'Exports and monthly reports, prepared in the background.',
  mbox: 'Shared and personal inboxes connected to Triage, with a test e-mail to confirm.',
  invite: 'Colleagues are invited with a role; two-step sign-in is required before the first sign-in.',
  abs: 'A planned absence names who covers. While it runs, work and e-mails route to the cover and clients see a notice.',
  grp: 'The client group: prospect, active, leaving with a handover, then former (read-only).',
  ent: 'Companies and people inside a client group, each with its own services and documents.',
  member: 'People in the firm. Deactivating someone hands their clients and open work to a colleague.',
  svc: 'The service catalogue with prices. A price change creates a task to notify the clients who use it.',
  rule: 'Automations: when something happens, the system does the next step and writes it to the record’s history.',
  appr: 'The reviewer asks the client to approve a return before filing. Approval moves the job to Ready to file; a question goes back to Messages.',
  time: 'Weekly timesheets. Hours count against job budgets; extra billable hours land in Billing; a partner approves the week.',
};
const AUTOREL = { a1: ['req', 'job'], a2: ['req', 'job', 'mail'], a3: ['job'], a4: ['job', 'inv'], a5: ['prop', 'job', 'grp'], a6: ['poa', 'kep', 'task'], a7: ['tri'] };
const MAP = [
  ['Win a client', ['enq', 'meet', 'prop']],
  ['Set them up', ['grp', 'ent', 'contact', 'poa']],
  ['Monthly work', ['job', 'req', 'up', 'file', 'appr']],
  ['Inbox and follow-up', ['tri', 'mail', 'task', 'nra', 'deadline']],
  ['Money', ['inv', 'time', 'svc']],
  ['Run the firm', ['abs', 'member', 'invite', 'kep', 'mbox', 'tpl', 'rep', 'rule']],
];
const HANDOFFS = [
  ['enq', 'AML checks are done', ['prop'], 'A draft proposal opens with the services they asked for', null],
  ['prop', 'The client signs', ['grp', 'job', 'inv'], 'Engagements, recurring jobs and the billing schedule are created', 'a5'],
  ['grp', 'Set-up is finished', ['contact', 'poa', 'mail'], 'Portal invites, powers of attorney to sign and a welcome e-mail', null],
  ['job', 'A recurring job is created on the 1st', ['req'], 'The monthly documents request goes to the client', null],
  ['req', 'Every requested document has arrived', ['job'], 'The job moves Waiting on client → In progress; the preparer is notified', 'a1'],
  ['req', 'A job waits on the client for 3 days', ['mail'], 'The client is reminded by e-mail and Viber, then every 3 days', 'a2'],
  ['up', 'An upload is recognised', ['file'], 'The scanner files it to the company, year and type; the rest wait in To sort', null],
  ['job', 'The preparer sends it for review', ['job'], 'A different person reviews; they approve or send it back with comments', null],
  ['job', 'The reviewer asks the client', ['appr'], 'The client approves in the portal; approval moves the job to Ready to file', null],
  ['job', 'It is filed with КЕП', ['mail'], 'The NRA receipt goes to the client in the portal', 'a3'],
  ['job', 'It is filed', ['inv'], 'The fee is added to next month’s invoice and the job moves to Invoiced', 'a4'],
  ['time', 'Extra billable hours are logged', ['inv'], 'They land in Billing → Unbilled work, to bill now or in the next run', null],
  ['tri', 'An e-mail is handled', ['task', 'mail', 'nra', 'up'], 'It becomes a task, a reply, an NRA letter or saved attachments', null],
  ['tri', 'An e-mail has no owner for 4 working hours', ['task'], 'The partner is notified', 'a7'],
  ['poa', 'A power of attorney or КЕП expires within 21 days', ['task'], 'A task for the client lead', 'a6'],
  ['abs', 'An absence starts', ['job', 'tri'], 'Work and e-mails route to the cover; clients see a notice and an auto-reply', null],
  ['grp', 'A client is offboarded', ['task', 'poa', 'contact'], 'Handover tasks; closing revokes powers of attorney and portal access', null],
  ['svc', 'A price changes', ['task'], 'A task to send the 30-day notice to the clients on it', null],
];
const DECISIONS = [
  ['Kept from v1', 'Calm professional is the only design', 'Staff live in it all day: dense lists, one blue accent, a grouped sidebar. The portal, office classic and bold directions are dropped.', 'today'],
  ['Kept from v1', 'The firm owns client groups; a group holds people and companies', 'One conversation, one portal and one invoice per family or owner, with services per company.', 'clients'],
  ['Kept from v1', 'Every record has a status, a next step and a history', 'Nothing changes silently; anyone can see who moved what and when.', 'workflows-lifecycles'],
  ['Kept from v1', 'Four eyes on every filing', 'The reviewer is never the preparer, and the preparer is fixed once a job is in review. Only a sole member approves their own work, and the history says so.', 'pipelines'],
  ['Kept from v1', 'Client approval before filing, asked by the reviewer', 'The client sees what is filed in their name; their approval moves the job to Ready to file.', 'portal-home'],
  ['Kept from v1', 'Filing needs an NRA number and a valid КЕП', 'An expired КЕП is refused; the receipt goes to the client.', 'pipelines'],
  ['Kept from v1', 'Some records are locked on purpose', 'Issued invoices (credit note instead), signed proposals, booked files, filed jobs, sent e-mails, submitted timesheets and former clients. The panel says why.', 'billing'],
  ['Kept from v1', 'Absence always names a cover', 'Work, e-mails and client notices follow the cover automatically.', 'firm-team'],
  ['Kept from v1', 'Every triage e-mail leaves with an owner, a client or the archive', 'Shared inboxes do not become nobody’s job.', 'triage'],
  ['Kept from v1', 'AML (ЗМИП) before the proposal; partner approval for high risk', 'Legal duty; intervals are placeholders marked [verify].', 'onboarding'],
  ['Kept from v1', 'Viber and SMS carry no amounts or names (A-AF-3)', 'Only a short prompt and a link; the details stay behind sign-in.', 'firm-notifications'],
  ['Kept from v1', 'Card details are never typed into Danak', 'The payment provider’s page takes them.', 'portal-home'],
  ['New in v2', 'Primary button contrast fixed', 'A `#app button` rule outranked `.btn.pri`, leaving 2.3–2.8:1 text. The rule now has zero specificity; primary text is about 6:1 in both themes (WCAG 1.4.3).', 'today'],
  ['New in v2', 'The page never reloads', 'Sidebar, top bar, main area and overlays are separate regions patched only when they change. Focus, caret and scroll stay where they were.', 'pipelines'],
  ['New in v2', 'Focus is managed', 'Dialogs and sheets trap Tab, close on Esc and return focus to the button that opened them. A skip link, a live region for confirmations, and Enter opens focused rows (WCAG 2.4.3, 4.1.3).', 'today'],
  ['New in v2', 'Records open in a side sheet with tabs', 'Details, Comments, History and How it works, while the list stays visible behind.', 'clients'],
  ['New in v2', 'One primary action per area', 'Rows use secondary buttons; the sheet footer carries the primary next step. The portal home leads with one “Do this first”.', 'portal-home'],
  ['New in v2', 'Destructive actions are red and confirmed', 'Remove access, Revoke, Withdraw, Write off and Delete are never primary; Write off now asks for a reason.', 'billing-extra'],
  ['New in v2', 'Demo-only steps look different', 'Client and system steps are dashed buttons labelled Demo, never primary.', 'client-g1'],
  ['New in v2', 'Real heading outline and page language', 'Page h1, panel h2, lang="en" (WCAG 1.3.1, 3.1.1).', 'today'],
  ['New in v2', 'Search became a command palette', 'Ctrl K searches records and runs commands; it is hidden in the client portal, and the shortcut hint is hidden on phones.', 'today'],
  ['New in v2', 'Client page has an at-a-glance rail', 'Lead, AML, risk, fee, money owed, next work and quick actions stay beside every tab; on narrow screens the summary moves above the tabs. The header keeps three buttons.', 'client-g1'],
  ['New in v2', 'Settings and Billing are split into tabs', 'Each tab has its own address, so it can be linked and bookmarked.', 'firm-general'],
  ['New in v2', 'Badges say what they count', 'Triage counts unassigned e-mails, and the Triage filter shows the same number.', 'triage'],
  ['New in v2', 'Updates moved to a side sheet', 'With Team and Clients tabs and an unread count.', 'today'],
  ['New in v2', 'A former client is read-only everywhere', 'Records still open, but every action, field and quick action is off until they are taken back as a client.', 'clients'],
  ['New in v2', 'Filed work is never reopened', 'A filed or invoiced job stays locked, as in the service; a correction job changes what was filed.', 'pipelines'],
  ['New in v2', 'Comfortable touch targets', 'On phones and touch screens buttons are at least 36px tall and link rows 27px; a scrolled tab strip keeps the current tab in view and fades at the edge.', 'firm-portal'],
  ['New in v2', 'Demo controls moved to the sidebar footer', 'The top strip and the design switcher are gone.', 'today'],
];
function wfName(t) { return LIFE[t] ? LIFE[t].n : t; }
function wfBtn(t) { return `<button class="lnk" data-act="wf" data-arg="${t}"><b>${esc(wfName(t))}</b></button>`; }
function wfHow(t, cur) {
  const L = LIFE[t]; const alt = L.alt || {};
  const rows = L.s.map((s, i) => `<tr class="${s[0] === cur ? 'here' : ''}"><td>${i + 1}</td><td>${chip(s[1], s[2])}${s[0] === cur ? ' <b class="small">now</b>' : ''}</td><td class="small">${ACTOR[s[6] || 'staff']}</td><td class="small">${s[3] ? esc(s[3]) : '<span class="muted">End</span>'}</td></tr>`).join('');
  const moves = Object.keys(alt).filter(k => alt[k].length).map(k => `<div><b>${esc(stInfo(t, k)[1])}:</b> ${alt[k].map(a => esc(a[0])).join(' · ')}</div>`).join('');
  return `<div class="tw"><table class="tbl steps-t"><thead><tr><th>#</th><th>Status</th><th>Reached</th><th>Next step</th></tr></thead><tbody>${rows}</tbody></table></div>${L.side ? `<div class="row small"><span class="muted">Can also be:</span>${L.side.map(s => chip(s[1], s[2])).join('')}</div>` : ''}${moves ? `<div class="stack small" style="gap:4px"><span class="muted">Other moves</span>${moves}</div>` : ''}`;
}
function wfLinks(t) {
  const hs = HANDOFFS.filter(h => h[0] === t || h[2].includes(t)); const rules = AUTO.filter(a => (AUTOREL[a.id] || []).includes(t));
  return `<div class="tw"><table class="tbl"><thead><tr><th>From</th><th>When</th><th>To</th><th>What happens</th></tr></thead><tbody>${hs.map(h => `<tr><td class="nw">${wfBtn(h[0])}</td><td class="small">${esc(h[1])}</td><td>${h[2].map(wfBtn).join('<br>')}</td><td class="small">${esc(h[3])}${h[4] ? ' ' + chip('rule', 'info') : ''}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">Stands alone.</td></tr>'}</tbody></table></div>
    ${rules.length ? `<div class="stack" style="gap:8px"><h3 class="h2">Automations</h3>${rules.map(a => `<label class="row between check" style="flex-wrap:nowrap"><span><b>When</b> ${esc(a.when.toLowerCase())}<br><span class="small muted">→ ${esc(a.then)}</span></span><input type="checkbox" class="toggle" data-ch="auto" data-arg="${a.id}" ${a.on ? 'checked' : ''}></label>`).join('')}</div>` : ''}`;
}
function wfRecords(t) {
  if (t === 'tri') return `<div class="tw"><table class="tbl"><tbody>${T.map(x => `<tr><td><b>${esc(x.subj)}</b><span class="sec">${esc(x.from)} · ${x.at}</span></td><td>${x.done ? chip('Done', 'ok') : x.who ? chip('Assigned', 'info') : chip('Unassigned', 'warn')}</td></tr>`).join('')}</tbody></table></div><div><button class="btn sm" data-go="triage">Open Triage</button></div>`;
  const all = list(t);
  return `<div class="tw"><table class="tbl"><tbody>${all.slice(0, 15).map(r => recRow(t, r, '')).join('') || '<tr><td class="empty">No records yet.</td></tr>'}</tbody></table></div>${all.length > 15 ? `<p class="small muted" style="margin:0">and ${all.length - 15} more</p>` : ''}`;
}
function wfStart(t, pri) {
  const L = LIFE[t]; const c = 'btn sm' + (pri ? ' pri' : '');
  return L.go ? `<button class="${c}" data-go="${L.go}">${esc(L.btn)}</button>` : L.flow ? `<button class="${c}" data-act="flow" data-arg="${L.flow}${L.arg ? '|' + L.arg : ''}">${esc(L.btn)}</button>` : '';
}
function wfSheet(t) {
  const L = LIFE[t]; if (!L) { S.pop = null; return ''; } const tab = S.wfTab || 'how';
  const body = tab === 'links' ? wfLinks(t) : tab === 'records' ? wfRecords(t)
    : `<p style="margin:0;line-height:1.55">${esc(WFDOC[t] || '')}</p><p class="small muted" style="margin:0">Starts from: ${esc(L.where || '')}</p>${wfHow(t, null)}`;
  const links = HANDOFFS.filter(h => h[0] === t || h[2].includes(t)).length;
  return sheet({ kicker: 'Workflow', title: esc(L.n), wide: true, tabs: tabsHtml('wfTab', [['how', 'How it works'], ['links', 'Connections', links], ['records', 'Records', t === 'tri' ? T.length : list(t).length]], tab), body,
    footer: `${wfStart(t, true)}<span class="grow"></span><button class="btn sm ghost" data-go="workflows-map">Workflow map</button>` });
}

/* ---------- actions ---------- */
Object.assign(ACT, {
  skip: () => { const h = $('#main h1'); if (h) { h.tabIndex = -1; h.focus(); } else $('#main').focus(); return 'keep'; },
  closeLayer: () => { S.rec = null; S.pop = null; },
  recTab: a => { S.recTab = a; }, updTab: a => { S.updTab = a; }, wfTab: a => { S.wfTab = a; },
  wf: a => { S.pop = 'wf:' + a; S.wfTab = 'how'; S.rec = null; S.flow = null; },
  keys: () => { S.pop = 'keys'; S.rec = null; },
  focusSearch: () => { if (S.view !== 'firm') return 'keep'; if (!V2.layerOpen) V2.trigger = keyOf(document.activeElement) || V2.trigger; S.pop = 'cmd'; S.cmdq = ''; S.cmdi = 0; S.flow = null; S.rec = null; render(); return 'keep'; },
  bell: () => { if (S.pop === 'bell') { S.pop = null; return; } S.seenWas = S.seen || 0; S.seen = S.feed.length; S.pop = 'bell'; S.updTab = 'all'; S.rec = null; },
  writeOff: a => { openFlow('writeoff', a); },
});
const _actRec = ACT.rec;
ACT.rec = a => { if (!S.rec || S.rec.t + '|' + S.rec.id !== a) S.recTab = 'details'; _actRec(a); };
const _actInvF = ACT.invF;
ACT.invF = a => { _actInvF(a); if (route() !== 'billing-invoices' && route() !== 'billing') location.hash = 'billing-invoices'; };
FLOW.writeoff = {
  t: a => 'Write off · ' + ((EXTRA.find(x => x.id === a) || {}).t || ''), fin: 'Write off',
  init: () => ({ why: '' }),
  steps: [{ t: 'Confirm', f: [{ t: 'info', l: () => { const x = EXTRA.find(e => e.id === S.flow.arg); return x ? esc(G[x.g].n + ': ' + x.t + ' (' + eur(x.amt) + ') leaves unbilled work and is never invoiced. The hours stay in the timesheets.') : ''; } }, { k: 'why', l: 'Reason (kept with the write-off in Updates)', t: 'area', rows: 2, req: 1 }] }],
  done: (v, a) => { const k = EXTRA.findIndex(x => x.id === a); if (k < 0) return ''; const x = EXTRA.splice(k, 1)[0]; return 'Written off: ' + x.t + ' (' + eur(x.amt) + ') · ' + G[x.g].n + '. Reason: ' + v.why.trim(); },
};

/* ---------- screens with tabs, rails and one clear first task ---------- */
R.client = (g, tab, ent) => {
  g = G[g] ? g : 'g1'; tab = CT[tab] ? tab : 'overview'; S.ent = ent && E[ent] ? ent : 'all';
  const gr = fill(G[g], g); const ents = S.ent === 'all' ? gr.ents : [S.ent]; const ro = gr.st === 'former';
  const ownMain = tab === 'messages' || tab === 'compliance';
  const tabs = [['overview', 'Overview'], ['work', 'Work', J.filter(j => open(j) && gr.ents.includes(j.e)).length], ['documents', 'Documents'], ['messages', 'Messages'], ['compliance', 'Compliance'], ['billing', 'Engagement and billing']];
  const head = `<div class="head"><div><p class="sub small" style="margin:0"><a href="#clients" class="muted">Clients</a> ›</p><h1 class="h1">${dotG(g)} ${esc(gr.n)}</h1><p class="sub">${gr.ents.length} ${gr.ents.length === 1 ? 'entity' : 'entities'} · <button class="lnk" data-act="rec" data-arg="grp|${g}" title="Status and history">${stChip('grp', gr)}</button></p></div><div class="row"><button class="btn" data-act="edit" data-arg="grp|${g}" ${gr.st === 'former' ? 'disabled' : ''}>Edit</button><button class="btn" data-go="client-${g}-messages">${ro ? 'Messages' : 'Message'}</button><button class="btn${ownMain || ro ? '' : ' pri'}" data-act="flow" data-arg="request|${g}" ${ro ? 'disabled' : ''}>Request documents</button></div></div>`;
  const note = gr.st === 'leaving' ? `<div class="notice warn"><b>Leaving after ${dd(gr.leave ? gr.leave.last : TODAY)}.</b><span>Handover tasks are under Work. Finish the handover when every step is done.</span><button class="btn sm" data-act="flow" data-arg="handover|grp|${g}">Finish the handover</button></div>` : ro ? `<div class="notice"><b>Former client.</b><span>The file is read-only; the AML file is kept for 5 years [verify]. To work on it again, take them back as a client.</span><button class="btn sm" data-act="rec" data-arg="grp|${g}">Status and history</button></div>` : '';
  const entSw = `<div class="row"><span class="small muted">Show</span><div class="seg" role="group" aria-label="Company">${[['all', 'Everything'], ...gr.ents.map(e => [e, E[e].n.replace(/ (ЕООД|ООД|ЕАД|ЕТ)$/, '')])].map(x => `<button data-go="client-${g}-${tab}${x[0] === 'all' ? '' : '-' + x[0]}" aria-pressed="${S.ent === x[0]}">${esc(x[1])}</button>`).join('')}</div></div>`;
  const tb = `<nav class="tabs" aria-label="Client sections">${tabs.map(t => `<button data-go="client-${g}-${t[0]}${S.ent !== 'all' ? '-' + S.ent : ''}" aria-current="${t[0] === tab ? 'page' : 'false'}">${t[1]}${t[2] ? `<span class="n">${t[2]}</span>` : ''}</button>`).join('')}</nav>`;
  return head + `<div class="withrail"><div class="stack">${note}${gr.ents.length > 1 ? entSw : ''}${tb}${ro ? readOnly(CT[tab](g, ents)) : CT[tab](g, ents)}</div><aside class="rail" aria-label="${esc(gr.n)} at a glance">${railHtml(g)}</aside></div>`;
};
/* A former client's file: records still open, every action and field is off. */
const READ_ONLY_OK = /data-act="(?:rec|docOpen|chatCh)"/;
function readOnly(html) {
  return html.replace(/<(button|input|select|textarea)\b([^>]*)>/g, (m, tag, attrs) => (/\bdisabled\b/.test(attrs) || (tag === 'button' && (READ_ONLY_OK.test(attrs) || !/data-act=/.test(attrs))) ? m : `<${tag} disabled${attrs}>`));
}
function railHtml(g) {
  const gr = G[g]; const ow = J.filter(j => open(j) && E[j.e].g === g).sort((a, b) => a.due.localeCompare(b.due));
  const unpaid = I.filter(i => i.g === g && ['sent', 'overdue', 'partial'].includes(i.st)); const owed = unpaid.reduce((a, i) => a + i.amt - (i.paid || 0), 0);
  const qa = [['mail|' + g, 'Write an e-mail'], ['meet|' + g, 'Book a meeting'], ['task|' + g, 'Add a task'], ['upload|' + g, 'Upload documents'], ['logtime', 'Log time'], ['oneoff|g|' + g, 'One-off invoice'], ['contact|' + g, 'Add a person']];
  return `<section class="panel stack" style="gap:10px" aria-labelledby="rail-a"><h2 class="h2" id="rail-a">At a glance</h2><dl class="glance small">${[['Lead', whoTxt(gr.lead)], ['Backup', MEM[gr.backup].s], ['AML', amlChip(g)], ['Risk', gr.risk ? chip(gr.risk, gr.risk === 'high' ? 'bad' : gr.risk === 'medium' ? 'warn' : 'ok') : '—'], ['Fee', `<span class="num">${eur(grpFee(g))} / month</span>`], ['To pay', `<span class="num">${owed ? eur(owed) + (unpaid.some(i => i.st === 'overdue') ? ' ' + chip('overdue', 'bad') : '') : '—'}</span>`], ['Since', gr.since]].map(x => `<div><dt>${x[0]}</dt><dd>${x[1]}</dd></div>`).join('')}</dl></section>
    <section class="panel stack" style="gap:8px" aria-labelledby="rail-n"><h2 class="h2" id="rail-n">Next up</h2>${ow.slice(0, 4).map(j => `<div class="row between" style="flex-wrap:nowrap"><button class="lnk small" style="min-width:0" data-act="rec" data-arg="job|${j.id}">${SVC_FILING[j.s]} · ${esc(E[j.e].n)}</button><span class="small muted nw">${dd(j.due)}</span></div>`).join('') || '<span class="small muted">No open work.</span>'}</section>
    <section class="panel" aria-labelledby="rail-q"><h2 class="h2" id="rail-q" style="margin-bottom:6px">Quick actions</h2>${gr.st === 'former' ? '<p class="small muted" style="margin:0">None: a former client is read-only.</p>' : `<div class="qa">${qa.map(x => `<button class="btn sm" data-act="flow" data-arg="${x[0]}">${x[1]}</button>`).join('')}</div>`}</section>`;
}
R.billing = tab => {
  tab = ['invoices', 'extra', 'rules'].includes(tab) ? tab : 'invoices';
  const f = S.invF || 'all';
  const amt = st => I.filter(i => (st === 'open' ? ['sent', 'partial'].includes(i.st) : i.st === st)).reduce((a, i) => a + i.amt - (i.paid || 0) * (st === 'paid' ? 0 : 1), 0);
  const rows = I.filter(i => f === 'all' || i.st === f || (f === 'open' && ['sent', 'partial'].includes(i.st)));
  const stat = (k, label) => `<button data-act="invF" data-arg="${k}" aria-pressed="${tab === 'invoices' && f === k}"><b class="num">${eur(amt(k))}</b><span>${label}</span></button>`;
  let body;
  if (tab === 'extra') body = `<div class="panel flush"><div class="ph"><h2 class="h2">Unbilled extra work</h2><button class="btn sm" data-act="flow" data-arg="extra">Add</button></div><div class="tw"><table class="tbl"><tbody>${EXTRA.map(x => `<tr><td><b>${esc(G[x.g].n)}</b><span class="sec">${esc(x.t)}${x.hrs ? ' · ' + x.hrs + ' h' : ''}</span></td><td class="r num">${eur(x.amt)}</td><td class="r"><div class="acts"><button class="btn sm" data-act="flow" data-arg="oneoff|x|${x.id}">Bill now</button><button class="btn sm" data-act="flow" data-arg="extra|${x.id}">Edit</button><button class="btn sm danger" data-act="writeOff" data-arg="${x.id}">Write off</button></div></td></tr>`).join('') || '<tr><td class="empty">Nothing unbilled.</td></tr>'}</tbody></table></div></div><p class="small muted">Extra work is added to the next invoice run unless it is billed now or written off.</p>`;
  else if (tab === 'rules') body = `<div class="panel stack"><h2 class="h2">Payment rules</h2>${PRULES.map((p, k) => `<label class="row between check" style="flex-wrap:nowrap"><span>${p[0]}</span><input type="checkbox" class="toggle" data-ch="prule" data-arg="${k}" ${p[1] ? 'checked' : ''}></label>`).join('')}</div>`;
  else body = `<div class="panel flush"><div class="ph"><h2 class="h2">${f === 'all' ? 'All invoices' : f === 'open' ? 'Sent, not yet due' : esc(stInfo('inv', f)[1])}</h2>${f !== 'all' ? '<button class="btn sm ghost" data-act="invF" data-arg="all">Show all</button>' : ''}</div><div class="tw"><table class="tbl"><thead><tr><th>Invoice</th><th>Client</th><th>Period</th><th class="r">Amount</th><th>Status</th><th><span class="sr">Actions</span></th></tr></thead><tbody>${rows.map(i => `<tr><td><button class="lnk mono" data-act="rec" data-arg="inv|${i.id}">${i.no}</button></td><td class="nw">${dotG(i.g)} ${esc(G[i.g].n)}</td><td class="nw">${esc(i.per)}</td><td class="r num">${eur(i.amt)}</td><td>${invChip(i)}</td><td class="r"><div class="acts">${acts('inv', i, 2)}</div></td></tr>`).join('') || '<tr><td colspan="6" class="empty">No invoices here.</td></tr>'}</tbody></table></div></div>`;
  return `<div class="head"><div><h1 class="h1">Billing</h1><p class="sub">Invoices come from the engagements in a monthly run. Clients pay by card or bank transfer in the portal; payments that arrive elsewhere are recorded here.</p></div><div class="row"><button class="btn" data-act="flow" data-arg="oneoff">One-off invoice</button><button class="btn pri" data-act="flow" data-arg="billrun">Run December invoices</button></div></div>
    <div class="stat">${stat('draft', I.filter(i => i.st === 'draft').length + ' draft(s)')}${stat('open', 'sent, not yet due')}${stat('overdue', 'overdue')}${stat('paid', 'paid')}</div>
    ${pageTabs('billing', [['invoices', 'Invoices', I.length], ['extra', 'Unbilled work', EXTRA.length], ['rules', 'Payment rules']], tab)}${body}`;
};
R.firm = tab => {
  const TB = [['general', 'Firm and profile'], ['team', 'Team and cover'], ['time', 'Timesheets'], ['inboxes', 'E-mail inboxes'], ['notifications', 'Notifications'], ['automations', 'Automations'], ['portal', 'Portal and security']];
  tab = TB.some(x => x[0] === tab) ? tab : 'general';
  const F = S.firm; const M = S.me; let body = '';
  if (tab === 'general') body = `<div class="cols"><div class="panel stack"><div class="row between"><h2 class="h2">Firm details</h2><button class="btn sm" data-act="flow" data-arg="firm">Edit</button></div><dl class="kv small"><dt>Name</dt><dd>${esc(F.n)}</dd><dt>EIK · VAT</dt><dd class="mono">${esc(F.eik)} · ${esc(F.vat || '—')}</dd><dt>Address</dt><dd>${esc(F.addr)}</dd><dt>Bank account</dt><dd class="mono">${esc(F.iban || '—')}</dd><dt>Invoices</dt><dd>${esc(F.series)}… · ${F.terms} days · VAT ${F.rate}%</dd><dt>Hours</dt><dd>${esc(F.hours)}</dd></dl></div>
    <div class="panel stack"><div class="row between"><h2 class="h2">My profile</h2><button class="btn sm" data-act="flow" data-arg="me">Edit</button></div><dl class="kv small"><dt>Name</dt><dd>${esc(M.n)}</dd><dt>Phone</dt><dd>${esc(M.phone)}</dd><dt>Language</dt><dd>${esc(M.lang)}</dd><dt>Signature</dt><dd style="white-space:pre-line">${esc(M.sig)}</dd></dl></div></div>`;
  if (tab === 'team') {
    const team = Object.keys(MEM).map(m => { const x = fill(MEM[m], m); const off = x.st === 'off'; const ab = RX.abs.find(a => a.who === m && a.st !== 'ended');
      return `<tr><td class="nw">${ava(m)} <button class="lnk" data-act="rec" data-arg="member|${m}"><b>${esc(x.n)}</b></button>${off ? ' ' + chip('Deactivated') : ''}</td><td><select class="in" style="width:auto" data-ch="role" data-arg="${m}" aria-label="Role of ${esc(x.n)}" ${off ? 'disabled' : ''}>${['Partner', 'Accountant', 'Assistant', 'Reception', 'Read-only'].map(r => `<option ${x.role === r ? 'selected' : ''}>${r}</option>`).join('')}</select></td><td class="num">${x.cap} h</td><td>${off ? '—' : ab ? `<div class="acts" style="justify-content:flex-start">${stChip('abs', ab)}<button class="lnk small" data-act="rec" data-arg="abs|${ab.id}">${dd(ab.from)} – ${dd(ab.to)}</button></div>` : `<button class="btn sm" data-act="flow" data-arg="absence|${m}">Plan absence</button>`}</td><td>${ab ? MEM[ab.cover].s : '—'}</td><td class="num">${Object.keys(G).filter(g => G[g].lead === m).length}</td></tr>`; }).join('');
    const invites = RX.invite.length ? `<div class="tw"><table class="tbl"><tbody>${RX.invite.map(r => recRow('invite', r, esc(r.email) + ' · ' + r.role)).join('')}</tbody></table></div>` : '';
    const past = RX.abs.filter(a => a.st === 'ended');
    body = `<div class="panel flush"><div class="ph"><h2 class="h2">Team and cover</h2><button class="btn sm" data-act="flow" data-arg="invite">Invite a colleague</button></div><div class="tw"><table class="tbl"><thead><tr><th>Person</th><th>Role</th><th>Hours</th><th>Away</th><th>Covered by</th><th>Clients led</th></tr></thead><tbody>${team}</tbody></table></div>${invites}${past.length ? `<div class="tw"><table class="tbl"><tbody>${past.map(a => recRow('abs', a, 'Covered by ' + MEM[a.cover].s)).join('')}</tbody></table></div>` : ''}</div>`;
  }
  if (tab === 'time') body = `<div class="panel flush"><div class="ph"><h2 class="h2">Timesheets</h2><span class="small muted">Submitted weeks wait for a partner</span></div><div class="tw"><table class="tbl"><tbody>${RX.time.map(r => recRow('time', r, hrsOf(r).toFixed(1) + ' h', 2)).join('')}</tbody></table></div></div>`;
  if (tab === 'inboxes') body = `<div class="panel flush"><div class="ph"><h2 class="h2">E-mail inboxes</h2><button class="btn sm" data-act="flow" data-arg="mbox">Connect a mailbox</button></div><div class="tw"><table class="tbl"><tbody>${RX.mbox.map(r => recRow('mbox', r, (r.kind === 'personal' ? 'Personal' : 'Shared') + ' · ' + esc(r.method) + ' · owner ' + (MEM[r.owner] ? MEM[r.owner].s : '—'))).join('')}</tbody></table></div></div>`;
  if (tab === 'notifications') body = notifGrid();
  if (tab === 'automations') body = `<div class="panel"><div class="ph"><h2 class="h2">Automations</h2><div class="row"><button class="btn sm ghost" data-go="workflows-automations">How they connect</button><button class="btn sm" data-act="flow" data-arg="rule">New rule</button></div></div><div class="list">${AUTO.map(a => `<div class="row between" style="flex-wrap:nowrap"><button class="lnk" data-act="rec" data-arg="rule|${a.id}"><b>When</b> ${esc(a.when.toLowerCase())}<br><span class="small muted">→ ${esc(a.then)}</span></button><input type="checkbox" class="toggle" aria-label="Rule on or off: ${esc(a.when)}" data-ch="auto" data-arg="${a.id}" ${a.on ? 'checked' : ''}></div>`).join('')}</div></div>`;
  if (tab === 'portal') body = `<div class="cols"><div class="panel stack"><div class="row between"><h2 class="h2">Portal and branding</h2><button class="btn sm" data-act="flow" data-arg="brand">Edit</button></div><dl class="kv"><dt>Address</dt><dd class="mono">${esc(S.brand.slug)}</dd><dt>Sender</dt><dd class="mono">${esc(S.brand.sender)}</dd><dt>Accent</dt><dd>${esc(S.brand.color)}</dd><dt>Welcome</dt><dd>${esc(S.brand.welcome)}</dd><dt>Booking link</dt><dd>${S.bookOn === false ? 'Off' : 'On'}</dd></dl></div>
    <div class="panel stack"><h2 class="h2">Security</h2><label class="row between check"><span>Two-step sign-in for every member</span><input type="checkbox" class="toggle" checked disabled></label><label class="row between check"><span>Log who opened which client</span><input type="checkbox" class="toggle" checked disabled></label><div><button class="btn" data-act="flow" data-arg="access">Open the access log</button></div></div></div>`;
  const sub = RX.time.filter(r => r.st === 'submitted').length;
  return `<div class="head"><div><h1 class="h1">Settings</h1><p class="sub">The firm, your profile, the team and cover, timesheets, inboxes, notifications, automations and the client portal.</p></div></div>${pageTabs('firm', TB.map(x => [x[0], x[1], x[0] === 'time' && sub ? sub : null]), tab)}${body}`;
};
R.workflows = tab => {
  const TB = [['map', 'Map'], ['journeys', 'Daily journeys'], ['lifecycles', 'Lifecycles', WF_ORDER.length], ['automations', 'Automations', AUTO.length], ['buttons', 'Every button'], ['decisions', 'Design decisions', DECISIONS.length]];
  tab = TB.some(x => x[0] === tab) ? tab : 'map';
  let body = '';
  if (tab === 'map') body = `<p class="muted" style="margin:0">From the first enquiry to the paid invoice. Open any workflow to see its statuses, who moves each step, what it hands to the next workflow and its live records.</p>
    <div class="map">${MAP.map(([lane, ts]) => `<section class="lane" aria-label="${esc(lane)}"><h3>${esc(lane)}</h3>${ts.map(t => `<button class="node" data-act="wf" data-arg="${t}"><span><b>${esc(wfName(t))}</b><small>${LIFE[t].s.length} statuses</small></span><span class="chip">${t === 'tri' ? T.filter(x => !x.done).length : list(t).length}</span></button>`).join('')}</section>`).join('')}</div>
    <div class="panel flush"><div class="ph"><h2 class="h2">How the workflows hand off to each other</h2><span class="small muted">${HANDOFFS.filter(h => h[4]).length} of them run as automations</span></div><div class="tw"><table class="tbl"><thead><tr><th>From</th><th>When</th><th>To</th><th>What happens</th><th>By</th></tr></thead><tbody>${HANDOFFS.map(h => { const a = h[4] && AUTO.find(x => x.id === h[4]); return `<tr><td class="nw">${wfBtn(h[0])}</td><td class="small">${esc(h[1])}</td><td>${h[2].map(wfBtn).join('<br>')}</td><td class="small">${esc(h[3])}</td><td>${a ? chip(a.on ? 'Rule, on' : 'Rule, off', a.on ? 'ok' : '') : chip('Staff or client')}</td></tr>`; }).join('')}</tbody></table></div></div>`;
  if (tab === 'journeys') body = `<div class="cols">${JOURNEYS.map(j => `<section class="panel stack" style="gap:8px"><div><h2 class="h2">${j[0]}</h2><p class="small muted" style="margin:2px 0 0">${esc(j[1])}</p></div><ol style="margin:0;padding-left:20px;display:flex;flex-direction:column;gap:6px">${j[2].map(s => `<li><button class="lnk" data-go="${s[2]}"><b>${esc(s[0])}</b></button><br><span class="small muted">${esc(s[1])}</span></li>`).join('')}</ol></section>`).join('')}</div>`;
  if (tab === 'lifecycles') body = `<p class="muted" style="margin:0">Every record has a status. Client and system steps are buttons marked Demo in this demo.</p><div class="lcgrid">${WF_ORDER.map(t => { const L = LIFE[t]; const n = t === 'tri' ? T.length : list(t).length; return `<section class="panel stack" style="gap:8px"><div class="row between"><h2 class="h2">${esc(L.n)}</h2><span class="small muted">${n} record${n === 1 ? '' : 's'}</span></div><div class="chain">${L.s.map(s => chip(s[1], s[2])).join('<span class="arr" aria-hidden="true">→</span>')}</div><p class="small muted" style="margin:0">${esc(WFDOC[t] || '')}</p><div class="row"><button class="btn sm" data-act="wf" data-arg="${t}">How it works</button>${wfStart(t)}</div></section>`; }).join('')}</div>`;
  if (tab === 'automations') body = `<div class="panel flush"><div class="ph"><h2 class="h2">Automations</h2><button class="btn sm" data-act="flow" data-arg="rule">New rule</button></div><div class="tw"><table class="tbl"><thead><tr><th>When</th><th>Then</th><th>Connects</th><th>On</th></tr></thead><tbody>${AUTO.map(a => `<tr><td><button class="lnk" data-act="rec" data-arg="rule|${a.id}">${esc(a.when)}</button></td><td class="small">${esc(a.then)}</td><td>${(AUTOREL[a.id] || []).map(wfBtn).join(' → ') || '—'}</td><td><input type="checkbox" class="toggle" aria-label="On: ${esc(a.when)}" data-ch="auto" data-arg="${a.id}" ${a.on ? 'checked' : ''}></td></tr>`).join('')}</tbody></table></div></div><p class="small muted">Each run is written to the history of the record it changed. Turning a rule off leaves that step to staff.</p>`;
  if (tab === 'buttons') body = `<div class="panel flush"><div class="ph"><h2 class="h2">Every button</h2><span class="small muted">What each button in the workspace starts</span></div><div class="tw"><table class="tbl"><thead><tr><th>Where</th><th>Buttons</th><th>What happens</th></tr></thead><tbody>${BTNMAP.map(b => `<tr><td class="nw"><b>${esc(b[0])}</b></td><td>${esc(b[1])}</td><td class="small">${esc(b[2])}</td></tr>`).join('')}</tbody></table></div></div>`;
  if (tab === 'decisions') body = ['Kept from v1', 'New in v2'].map(grp => `<div class="panel flush"><div class="ph"><h2 class="h2">${grp}</h2><span class="small muted">${DECISIONS.filter(d => d[0] === grp).length}</span></div><div class="tw"><table class="tbl"><thead><tr><th>#</th><th>Decision</th><th>Why</th><th><span class="sr">See it</span></th></tr></thead><tbody>${DECISIONS.filter(d => d[0] === grp).map((d, i) => `<tr><td class="muted num">${grp === 'New in v2' ? 'V' : 'D'}${i + 1}</td><td><b>${esc(d[1])}</b></td><td class="small">${esc(d[2])}</td><td class="r"><button class="btn sm" data-go="${d[3]}">See it</button></td></tr>`).join('')}</tbody></table></div></div>`).join('');
  return `<div class="head"><div><h1 class="h1">Workflows</h1><p class="sub">How the firm runs: the map, who does what each day, every lifecycle with its statuses, the automations that connect them, and the decisions behind this design.</p></div></div>${pageTabs('workflows', TB, tab)}${body}`;
};
const todoRank = t => {
  const to = t[2];
  if (/^portal-pay/.test(to)) { const i = I.find(x => 'portal-pay-' + x.no.replace('-', '') === to); return i && i.st === 'overdue' ? 0 : i && days(i.due) <= 7 ? 2 : 6; }
  if (/approve/.test(to)) return 1; if (/cPoa/.test(to)) return 3; if (/upload|req/.test(to)) return 4; if (/sign/.test(to)) return 5; if (/cAccept/.test(to)) return 7; return 8;
};
PR.home = () => {
  const todo = portalTodos().slice().sort((a, b) => todoRank(a) - todoRank(b)); const first = todo[0]; const rest = todo.slice(1);
  const sm = h => h.replace('class="btn"', 'class="btn sm"');
  return `<div class="head"><div><h1 class="h1">Hello, Мария</h1><p class="sub">${esc(S.brand.welcome)} ${away('iv') ? 'Иво is away until 10 December; Даниела is looking after you.' : 'Иво looks after your companies.'}</p></div><div class="row"><button class="btn" data-act="flow" data-arg="cbook">Book a meeting</button><button class="btn" data-act="flow" data-arg="cchange">Tell us about a change</button><button class="btn" data-act="flow" data-arg="cupload">Send documents</button></div></div>
    ${first ? `<section class="panel first" aria-labelledby="first-h"><span class="small muted">Do this first</span><h2 class="h2" id="first-h">${esc(first[0])}</h2><span class="muted">${esc(first[1])}</span><div class="row">${pBtn(first[2], first[3], true)}${first[4] ? pBtn(first[4], first[5]) : ''}</div></section>` : '<div class="panel">All done. Nothing needs you right now.</div>'}
    ${rest.length ? `<section class="panel flush" aria-labelledby="rest-h"><div class="ph"><h2 class="h2" id="rest-h">Also waiting for you</h2><span class="small muted">${rest.length}</span></div><div class="tw"><table class="tbl"><tbody>${rest.map(t => `<tr><td><b>${esc(t[0])}</b><span class="sec">${esc(t[1])}</span></td><td class="r"><div class="acts">${sm(pBtn(t[2], t[3]))}${t[4] ? sm(pBtn(t[4], t[5])) : ''}</div></td></tr>`).join('')}</tbody></table></div></section>` : ''}
    <div class="cols"><div class="panel"><div class="ph"><h2 class="h2">Latest from the firm</h2><button class="btn sm ghost" data-go="portal-messages">Open chat</button></div>${(() => { const m = MSG.filter(x => x.f !== 'c' && x.f !== 'note' && x.f !== 'sys').slice(-1)[0]; return m ? `<div class="msg me" style="max-width:100%">${esc(m.t)}<div class="meta">${MEM[m.f].s} · ${m.at}</div></div>` : '<div class="muted">No messages yet.</div>'; })()}</div>
    <div class="panel"><div class="ph"><h2 class="h2">What we file for you this month</h2></div><div class="list">${J.filter(j => G[PG].ents.includes(j.e) && days(j.due) < 40).map(j => `<div class="row between"><span>${SVC_FILING[j.s]} · ${esc(E[j.e].n)}</span>${chip(j.st === 'waiting' ? 'Needs your documents' : ['filed', 'invoiced'].includes(j.st) ? 'Filed' : j.st === 'review' && RX.appr.some(a => a.job === j.id && a.st === 'sent') ? 'Needs your approval' : 'We are on it', j.st === 'waiting' ? 'warn' : ['filed', 'invoiced'].includes(j.st) ? 'ok' : 'info')}</div>`).join('')}</div></div></div>`;
};

/* ---------- events added in v2 ---------- */
document.addEventListener('click', e => {
  const L = $('#layer'); const t = e.target;
  if (t.classList && t.classList.contains('sheet-wrap')) { S.rec = null; S.pop = null; render(); e.stopPropagation(); return; }
  if (t.classList && t.classList.contains('modal') && !S.flow) { S.pop = null; render(); e.stopPropagation(); return; }
  if (S.drawer && !t.closest('.side, .menu-btn')) { S.drawer = false; render(); }
  const b = t.closest('button, a, [data-act], [data-go]');
  if (b && L && !L.contains(b)) V2.trigger = keyOf(b);
}, true);
document.addEventListener('input', e => {
  if (e.target.id !== 'cmdq') return;
  S.cmdq = e.target.value; S.cmdi = 0; $('#cmdres').innerHTML = cmdResults(); e.target.setAttribute('aria-activedescendant', 'cmd-0');
});
let gKey = 0;
document.addEventListener('keydown', e => {
  const L = $('#layer'); const box = L && L.querySelector('[role="dialog"]'); const tgt = e.target;
  if (e.key === 'Tab' && box) {
    const f = focusables(box); if (!f.length) return; const first = f[0]; const last = f[f.length - 1];
    if (!box.contains(document.activeElement)) { e.preventDefault(); first.focus(); } else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    return;
  }
  if (tgt.id === 'cmdq') {
    const n = Math.max(1, cmdItems().length);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); S.cmdi = ((S.cmdi || 0) + (e.key === 'ArrowDown' ? 1 : -1) + n) % n; $('#cmdres').innerHTML = cmdResults(); tgt.setAttribute('aria-activedescendant', 'cmd-' + S.cmdi); const s = $('#cmdres [aria-selected="true"]'); if (s) s.scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'Enter') { e.preventDefault(); const s = $('#cmdres [aria-selected="true"]'); if (s) s.click(); }
    return;
  }
  if (tgt.getAttribute && tgt.getAttribute('role') === 'tab' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
    const tabs = [...tgt.parentElement.querySelectorAll('[role="tab"]')]; const n = tabs[(tabs.indexOf(tgt) + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
    e.preventDefault(); const sel = `[role="tab"][data-act="${n.dataset.act}"][data-arg="${n.dataset.arg}"]`; n.click(); const m = document.querySelector(sel); if (m) m.focus();
    return;
  }
  if ((e.key === 'Enter' || e.key === ' ') && tgt.matches && tgt.matches('tr.click')) { e.preventDefault(); tgt.click(); return; }
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(tgt.tagName) || tgt.isContentEditable;
  if (typing || e.ctrlKey || e.metaKey || e.altKey || box || S.view !== 'firm') return;
  const k = e.key.toLowerCase();
  if (e.key === '?') { V2.trigger = keyOf(document.activeElement); S.pop = 'keys'; render(); return; }
  if (gKey && Date.now() - gKey < 1200) { gKey = 0; const to = { t: 'today', i: 'triage', p: 'pipelines', c: 'clients', d: 'documents', b: 'billing', w: 'workflows', s: 'firm', o: 'onboarding', r: 'reports', k: 'calendar' }[k]; if (to) { e.preventDefault(); location.hash = to; } return; }
  if (k === 'g') { gKey = Date.now(); return; }
  if (k === 'n' || k === 'c') { e.preventDefault(); V2.trigger = keyOf(document.activeElement); openFlow(k === 'n' ? 'task' : 'enq', ''); render(); }
});
