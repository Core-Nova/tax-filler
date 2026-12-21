/* =====================================================================
   V2 · the individual client (a private person).
   She signs up alone on the firm's public page, answers a questionnaire
   that builds her document list, sends documents, signs the fee and a
   power of attorney, approves her annual return and pays. Every step
   writes to the records the firm screens read, so both views agree.
   Routes: portal-me-<page>. State: S.ind. Steps the firm or the calendar
   would take are dashed "Demo" buttons (ACT.iFirm).
   ===================================================================== */
const IPW_MIN = 10; /* the app's own rule for passwords */
const IND_NAME = 'Елена Маринова';
const NEV = [
  ['sec', 'Sign-in and security', 'New sign-ins and password changes. Always by e-mail.'],
  ['msg', 'Message from your accountant', 'A reply or a question in Messages.'],
  ['doc', 'A document is needed', 'Your list, a file we could not read, a document that is now available.'],
  ['rem', 'Reminders', 'When something has waited for you for 3 days.'],
  ['sign', 'Something to sign', 'The fee agreement and the power of attorney.'],
  ['ret', 'Your return', 'Ready to approve, filed, tax to pay or a refund.'],
  ['inv', 'Invoices and payments', 'A new invoice and the receipt after you pay.'],
];
const NCH = ['In app', 'E-mail', 'Push', 'Viber', 'SMS'];
const NSHORT = { msg: 'you have a new message in your portal', doc: 'we need a document from you', rem: 'something is waiting for you in your portal', sign: 'there is something for you to sign', ret: 'there is news about your tax return', inv: 'you have a new invoice or receipt' };
S.pp = 'co';
S.ind = {
  acct: false, step: 'public', g: '', e: '', err: null, sec: 1, qSent: false, qEdit: false, qAt: '', docs: {}, other: 0, jan: false, rej: false, reminded: false,
  nraPaid: false, quiet: true, ntf: [], sign: { name: '', agree: false }, su: { name: IND_NAME, mail: 'elena@example.com', pw: 'correct horse battery', terms: false, news: false },
  q: { name: IND_NAME, egn: '•••••• 4321', addr: 'София, ж.к. Примерен, бл. 1', phone: '+359 88 000 0000', res: 'yes', inc: ['emp', 'rent', 'div'], empN: '1', rentTo: 'person', rentCo: 'no', divFrom: ['abroad'], gap: 'no', rel: ['kids', 'don'], kidsN: '1', kidsOther: 'no', donTo: 'Фондация „Пример“', iban: '', idPhoto: false, pep: '', true: false },
  ns: Object.fromEntries(NEV.map(([k]) => [k, { 'In app': true, 'E-mail': true, Push: ['msg', 'doc', 'sign', 'ret'].includes(k), Viber: ['rem', 'ret'].includes(k), SMS: false }])),
};
Object.assign(BADGE, { 'portal-me-home': 'to do', 'portal-me-docs': 'to send', 'portal-me-notifications': 'unread' });

/* ---------- her records, as the firm holds them ---------- */
const iG = () => G[S.ind.g];
const iEnq = () => RX.enq.find(x => x.g === S.ind.g);
const iReq = () => RX.req.find(r => r.g === S.ind.g && r.ind);
const iProp = () => P.find(p => p.g === S.ind.g && ['sent', 'viewed', 'signed'].includes(p.st));
const iPoaRec = () => POA.find(p => p.e === S.ind.e && p.auth === 'NRA' && p.st !== 'revoked');
const iJob = () => J.find(j => j.e === S.ind.e && j.s === 'pit');
const iAppr = () => { const j = iJob(); return j ? RX.appr.find(a => a.job === j.id) : null; };
const iInv = () => I.find(i => i.g === S.ind.g);
const iLead = () => MEM[actual(iG() ? iG().lead : 'dn')].s;
const iFirst = () => S.ind.q.name.trim().split(' ')[0] || 'there';
const iDay = () => (S.ind.jan ? '2027-01-18' : TODAY);
const iNow = () => (S.ind.jan ? '18 Jan ' : '3 Dec ') + clock().slice(-5);
const iSigned = () => { const p = iProp(); const a = iPoaRec(); return !!p && p.st === 'signed' && !!a && ['signed', 'active'].includes(a.st); };
const iFiled = () => { const j = iJob(); return !!j && ['filed', 'invoiced'].includes(j.st); };
function say(t) { S.toast = t; renderToast(); clearTimeout(toast.h); toast.h = setTimeout(() => { S.toast = null; renderToast(); }, 4200); }
const firmFeed = t => { S.feed.unshift({ t, at: 'now' }); };
function notify(ev, t, b, to) { S.ind.ntf.unshift({ id: uid('nt'), ev, t, b, to, ch: NCH.filter(c => S.ind.ns[ev][c]), at: iNow(), read: false }); }
function iErr(t) { S.ind.err = { r: route(), t }; }
const iErrHtml = () => (S.ind.err && S.ind.err.r === route() ? `<div class="notice bad" role="alert"><span>${esc(S.ind.err.t)}</span></div>` : '');
const icrumb = t => `<p class="sub small" style="margin:0"><a href="#portal-me-home" class="muted">Home</a> ›</p><h1 class="h1">${t}</h1>`;
const iView = (name, label) => `<button class="btn sm" data-act="flow" data-arg="view|${esc(name)}">${label || 'View'}</button>`;

/* ---------- the questionnaire: each answer opens only its follow-ups ---------- */
const YN = [['yes', 'Yes'], ['no', 'No']];
const has = (q, k, v) => (q[k] || []).includes(v);
const IQ = [
  { t: 'About you', sub: 'So the return is filed in the right name.', f: q => [
    { k: 'name', l: 'Full name, as on your ID card', req: 1 },
    { k: 'egn', l: 'ЕГН (personal number)', req: 1, hint: 'Shown masked after you type it. Only your accountant sees it in full.' },
    { k: 'addr', l: 'Permanent address', req: 1 },
    { k: 'phone', l: 'Mobile phone', tel: 1, req: 1 },
    { k: 'res', l: 'Did you live in Bulgaria for all of 2026?', t: 'radio', o: YN, req: 1 },
    ...(q.res === 'no' ? [{ k: 'resWhere', l: 'Where else did you live, and in which months?', req: 1 }, { t: 'info', l: 'Where you lived decides which income Bulgaria taxes. Your accountant will call you about this before anything is filed.' }] : []),
  ] },
  { t: 'Your income in 2026', sub: 'Tick everything you received, even small amounts.', f: q => [
    { k: 'inc', l: 'What did you receive in 2026?', t: 'checks', req: 1, o: [['emp', 'A salary from an employer'], ['free', 'Freelance work or civil contracts'], ['rent', 'Rent from a property'], ['sale', 'Money from selling a property, shares, funds or crypto'], ['div', 'Dividends or interest'], ['abroad', 'Work or other income from abroad']] },
    ...(has(q, 'inc', 'emp') ? [{ k: 'empN', l: 'How many employers did you have during the year?', t: 'radio', o: [['1', 'One'], ['2', 'Two or more']], req: 1 }] : []),
    ...(has(q, 'inc', 'free') ? [{ k: 'freeReg', l: 'Are you registered as self-insured (свободна професия)?', t: 'radio', o: YN, req: 1 }] : []),
    ...(has(q, 'inc', 'rent') ? [{ k: 'rentTo', l: 'Who rents the property?', t: 'radio', o: [['person', 'A private person'], ['company', 'A company or a sole trader']], req: 1 }, { k: 'rentCo', l: 'Do you own it together with someone else?', t: 'radio', o: YN, req: 1 }] : []),
    ...(has(q, 'inc', 'sale') ? [{ k: 'sold', l: 'What did you sell?', t: 'checks', req: 1, o: [['home', 'A flat, a house or land'], ['sec', 'Shares or funds'], ['crypto', 'Crypto'], ['car', 'A vehicle']] }] : []),
    ...(has(q, 'inc', 'div') ? [{ k: 'divFrom', l: 'Where did the dividends or interest come from?', t: 'checks', req: 1, o: [['bg', 'Bulgarian companies or banks'], ['abroad', 'A foreign broker or bank']] }] : []),
    ...(has(q, 'inc', 'abroad') ? [{ k: 'abWhere', l: 'Which country?', req: 1 }, { k: 'abTax', l: 'Was tax paid there?', t: 'radio', o: YN, req: 1 }] : []),
  ] },
  { t: 'Social security and health', sub: 'Gaps here are the most common surprise in a return.', f: q => [
    { k: 'gap', l: 'Were there months in 2026 when nobody paid your health insurance, for example between two jobs?', short: 'Months without health insurance', t: 'radio', o: YN, req: 1 },
    ...(q.gap === 'yes' ? [{ k: 'gapM', l: 'Which months?', req: 1 }] : []),
    ...(has(q, 'inc', 'free') ? [{ k: 'soc', l: 'Do you pay your own social security every month?', t: 'radio', o: YN, req: 1 }] : []),
    ...(has(q, 'inc', 'emp') && !has(q, 'inc', 'free') ? [{ t: 'info', l: 'Your employer pays your social security, so there is nothing more to answer here.' }] : []),
  ] },
  { t: 'Tax reliefs', sub: 'Each one lowers the tax, and each needs one document.', f: q => [
    { k: 'rel', l: 'Which of these applied to you in 2026? Leave all empty if none did.', short: 'Reliefs', t: 'checks', o: [['kids', 'Children under 18'], ['kidDis', 'A child with a disability'], ['mort', 'A mortgage for your family home'], ['don', 'Donations'], ['ins', 'Voluntary pension, life or health insurance you paid yourself'], ['dis', 'Your own reduced working capacity (ТЕЛК, 50% or more)']] },
    ...(has(q, 'rel', 'kids') ? [{ k: 'kidsN', l: 'How many children under 18?', t: 'radio', o: [['1', 'One'], ['2', 'Two'], ['3', 'Three or more']], req: 1 }, { k: 'kidsOther', l: 'Will the other parent use this relief in their own return?', short: 'Who uses the child relief', t: 'radio', o: [['no', 'No, I will use it'], ['yes', 'Yes, they will'], ['na', 'There is no other parent']], req: 1 }] : []),
    ...(has(q, 'rel', 'kids') && q.kidsOther === 'yes' ? [{ t: 'info', l: 'Only one parent can use it, so we leave it out of your return.' }] : []),
    ...(has(q, 'rel', 'mort') ? [{ t: 'info', l: 'This relief has conditions (married, under 35 when the loan was signed, your only home) [verify]. Your accountant checks them with you.' }] : []),
    ...(has(q, 'rel', 'don') ? [{ k: 'donTo', l: 'Who did you donate to?', req: 1 }] : []),
  ] },
  { t: 'Refund, identity and confirmation', sub: 'The last three things we need before we start.', f: () => [
    { k: 'iban', l: 'Bank account (IBAN) for a refund, if there is one', hint: 'Optional. It must be an account in your own name.' },
    { t: 'idphoto', l: 'Photo of your ID card, both sides', req: 1 },
    { k: 'pep', l: 'Are you, or a close relative, in a prominent public position (a politically exposed person)?', short: 'Politically exposed person', t: 'radio', o: YN, req: 1, hint: 'The anti-money-laundering law makes us ask every new client.' },
    { k: 'true', l: 'I confirm that these answers are true and complete.', short: 'Confirmation', t: 'tick', req: 1 },
  ] },
];
const iAnswered = (f, q) => { const v = f.t === 'idphoto' ? q.idPhoto : q[f.k]; return Array.isArray(v) ? v.length > 0 : typeof v === 'string' ? !!v.trim() : !!v; };
const iMissing = n => IQ[n - 1].f(S.ind.q).filter(f => f.req && !iAnswered(f, S.ind.q)).map(f => f.short || f.l);
function iqField(f, q) {
  const hint = f.hint ? `<span class="small muted">${f.hint}</span>` : '';
  if (f.t === 'info') return `<div class="notice info small"><span>${f.l}</span></div>`;
  if (f.t === 'idphoto') return `<div class="fs"><span class="small muted">${f.l}</span><div class="row" style="margin-top:6px">${q.idPhoto ? `<span>✓ lichna-karta.jpg</span><button class="btn sm" data-act="iIdPhoto">Remove</button>` : `<button class="btn" data-act="iIdPhoto">Take a photo (demo)</button>`}</div><span class="small muted">We check it against the ЕГН once and store it encrypted.</span></div>`;
  if (f.t === 'tick') return `<label class="check"><input type="checkbox" data-ch="iq" data-arg="${f.k}" ${q[f.k] ? 'checked' : ''}><span>${f.l}</span></label>`;
  if (f.t === 'radio') return `<fieldset class="fs"><legend>${f.l}</legend><div class="row">${f.o.map(o => `<label class="opt"><input type="radio" name="iq-${f.k}" data-ch="iq" data-arg="${f.k}" value="${o[0]}" ${q[f.k] === o[0] ? 'checked' : ''}><span>${o[1]}</span></label>`).join('')}</div>${hint}</fieldset>`;
  if (f.t === 'checks') return `<fieldset class="fs"><legend>${f.l}</legend><div class="opts">${f.o.map(o => `<label class="opt"><input type="checkbox" data-ch="iq" data-arg="${f.k}|${o[0]}" ${has(q, f.k, o[0]) ? 'checked' : ''}><span>${o[1]}</span></label>`).join('')}</div>${hint}</fieldset>`;
  return `<label class="field"><span>${f.l}${f.req ? '' : ' (optional)'}</span><input class="in" id="iq-${f.k}" data-iq="${f.k}" ${f.tel ? 'type="tel" autocomplete="tel"' : 'type="text"'} value="${esc(q[f.k] || '')}">${hint}</label>`;
}
function iqAnswer(f, q) {
  if (f.t === 'idphoto') return q.idPhoto ? 'lichna-karta.jpg' : '';
  if (f.t === 'tick') return q[f.k] ? 'Yes' : '';
  const lab = v => (f.o.find(o => o[0] === v) || [v, v])[1];
  if (f.t === 'radio') return q[f.k] ? lab(q[f.k]) : '';
  if (f.t === 'checks') return (q[f.k] || []).map(lab).join('; ') || (f.req ? '' : 'None');
  return String(q[f.k] || '').trim() || (f.req ? '' : '—');
}
const iqSummary = edit => IQ.map((s, i) => `<div class="panel stack" style="gap:10px"><div class="row between"><h2 class="h2">${s.t}</h2>${edit ? `<button class="btn sm" data-go="portal-me-form-${i + 1}">Edit</button>` : ''}</div><dl class="kv small iqa">${s.f(S.ind.q).filter(f => f.t !== 'info').map(f => { const a = iqAnswer(f, S.ind.q); return `<dt>${f.short || f.l}</dt><dd>${a ? esc(a) : chip('Not answered', 'bad')}</dd>`; }).join('')}</dl></div>`).join('');

/* ---------- the document list follows from the answers ---------- */
function indDocs() {
  const q = S.ind.q; const d = [];
  const add = (id, n, why, where, type, file, jan) => d.push({ id, n, why, where, type, file, jan: !!jan });
  if (has(q, 'inc', 'emp')) add('emp', 'Certificate from your employer (служебна бележка по чл. 45)', 'It shows your salary for the year and the tax your employer already paid.', q.empN === '2' ? 'Payroll or HR at each employer. They issue it in January.' : 'Payroll or HR at your employer. They issue it in January.', 'Payroll', 'sluzhebna-belezhka-2026.pdf', 1);
  if (has(q, 'inc', 'free')) add('free', 'Payment slips from your clients (сметки за изплатени суми)', 'They show what each client paid you and the tax they held back.', 'Each client who paid you gives you one.', 'Sales invoices', 'smetki-izplateni-sumi.pdf');
  if (has(q, 'inc', 'free') && (q.freeReg === 'yes' || q.soc === 'yes')) add('soc', 'Proof of the social security you paid yourself', 'What you paid lowers the income that is taxed.', 'Your online banking: the payments to the NRA.', 'Bank statements', 'osigurovki-2026.pdf');
  if (has(q, 'inc', 'rent')) add('rentC', 'Rental contract', 'It shows who rents the property, for how much and from when.', 'Your own copy of the contract.', 'Contracts', 'dogovor-naem.pdf');
  if (has(q, 'inc', 'rent')) add('rentP', 'Proof of the rent you received in 2026', 'The tax is on what you actually received.', 'A bank statement, or the receipts you gave the tenant.', 'Bank statements', 'bank-statement-rent-2026.pdf');
  if (has(q, 'inc', 'rent') && q.rentTo === 'company') add('rentW', 'Certificate for the tax your tenant held back', 'A company that rents from you pays part of the tax for you.', 'The tenant’s accountant. They issue it in January.', 'Payroll', 'belezhka-naematel.pdf', 1);
  if (has(q, 'inc', 'sale')) (q.sold && q.sold.length ? q.sold : ['other']).forEach(k => { const m = { home: ['Notary deeds for the purchase and the sale', 'Your copies, or the notary.'], sec: ['Yearly statement of your trades', 'Your broker’s website, under reports.'], crypto: ['Export of your crypto trades for 2026', 'Each exchange offers a yearly export.'], car: ['Sale contract for the vehicle', 'Your own copy.'], other: ['Contract for what you sold', 'Your own copy.'] }[k]; add('sale-' + k, m[0], 'The tax is on the profit, so we need what you paid and what you got.', m[1], 'Contracts', 'prodazhba-' + k + '.pdf'); });
  if (has(q, 'inc', 'div') && has(q, 'divFrom', 'abroad')) add('divF', 'Yearly tax statement from your foreign broker or bank', 'Foreign dividends go in the return, and tax paid abroad can lower the tax here [verify].', 'Your broker’s website, under tax documents.', 'Bank statements', 'broker-annual-statement-2026.pdf');
  if (has(q, 'inc', 'abroad')) add('ab', 'Income and tax certificate from ' + (String(q.abWhere || '').trim() || 'the other country'), 'It shows what you earned there and the tax already paid.', 'Your employer or the tax office there.', 'Payroll', 'foreign-income-2026.pdf');
  if (has(q, 'rel', 'kids') && q.kidsOther === 'no') add('kids', 'Declaration from the other parent that they will not use the child relief', 'Only one parent can use it.', 'We send you the form; the other parent signs it.', 'Contracts', 'deklaracia-roditel.pdf');
  if (has(q, 'rel', 'kids') && q.kidsOther === 'na') add('kids', 'Birth certificate of each child', 'It shows you are the only parent using the relief.', 'Your own copies.', 'Contracts', 'akt-razhdane.pdf');
  if (has(q, 'rel', 'kidDis')) add('kidDis', 'ТЕЛК decision for the child', 'The relief needs a valid decision for 2026.', 'Your own copy.', 'Contracts', 'telk-dete.pdf');
  if (has(q, 'rel', 'mort')) add('mort', 'Certificate from the bank for the interest paid in 2026', 'The relief is on the interest, not on the whole payment.', 'Your bank issues it on request.', 'Bank statements', 'lihvi-ipoteka-2026.pdf');
  if (has(q, 'rel', 'don')) add('don', 'Donation contract or receipt', 'It shows who received the donation and how much.', (String(q.donTo || '').trim() || 'The organisation') + ' gives you one.', 'Contracts', 'darenie-2026.pdf');
  if (has(q, 'rel', 'ins')) add('ins', 'Certificate for the insurance or pension payments you made', 'What you paid yourself lowers the income that is taxed.', 'The fund or the insurer issues it in January.', 'Payroll', 'zastrahovki-2026.pdf', 1);
  if (has(q, 'rel', 'dis')) add('dis', 'Your ТЕЛК decision', 'The relief needs a valid decision for 2026.', 'Your own copy.', 'Contracts', 'telk.pdf');
  return d;
}
const dSt = d => (S.ind.docs[d.id] || {}).st || (d.jan && !S.ind.jan ? 'later' : 'need');
const dDone = d => ['sent', 'none'].includes(dSt(d));
const dLeft = () => indDocs().filter(d => !dDone(d)).length;
/* Keeps the firm's document request and the job in step with her list. */
function iSync(note) {
  const r = iReq(); if (!r) return; const ds = indDocs(); const got = ds.filter(dDone).length; const was = r.st;
  r.items = ds.length; r.got = got; r.st = got >= ds.length ? 'complete' : got ? 'partial' : was === 'sent' ? 'sent' : 'viewed';
  if (note) logRec(r, note);
  if (r.st === 'complete' && was !== 'complete') logRec(r, 'Complete (client)');
  const j = iJob(); if (!j) return;
  j.docs = [got, ds.length];
  if (r.st === 'complete' && j.st === 'waiting') { j.st = 'progress'; logRec(j, 'All documents arrived: In progress (automatic)'); firmFeed('All documents arrived for ' + G[S.ind.g].n + ': the return moved to In progress'); }
}

/* ---------- made-up amounts for the summary she approves ---------- */
function iCalc() {
  const q = S.ind.q; const rows = []; const rel = [];
  if (has(q, 'inc', 'emp')) rows.push(['Salary', 3840000, 0, 'Your employer already paid 3 312,00 € of tax on it']);
  if (has(q, 'inc', 'free')) rows.push(['Freelance work', 1200000, 90000, 'After 25% recognised expenses']);
  if (has(q, 'inc', 'rent')) rows.push(['Rent', 600000, 54000, 'After 10% recognised expenses']);
  if (has(q, 'inc', 'sale')) rows.push(['Sales', 250000, 25000, 'On the profit only']);
  if (has(q, 'inc', 'div') && has(q, 'divFrom', 'abroad')) rows.push(['Foreign dividends', 42000, 2100, '5%, less tax already paid abroad where a treaty allows']);
  if (has(q, 'inc', 'div') && has(q, 'divFrom', 'bg')) rows.push(['Bulgarian dividends and interest', 30000, 0, 'Taxed when paid; shown for completeness']);
  if (has(q, 'inc', 'abroad')) rows.push(['Income from abroad', 800000, q.abTax === 'yes' ? 0 : 80000, q.abTax === 'yes' ? 'Tax was paid there' : 'No tax was paid there']);
  if (has(q, 'rel', 'kids') && q.kidsOther !== 'yes') rel.push(['Children under 18', 30678 * Math.min(3, +q.kidsN || 1)]);
  if (has(q, 'rel', 'kidDis')) rel.push(['Child with a disability', 61355]);
  if (has(q, 'rel', 'mort')) rel.push(['Mortgage interest', 12000]);
  if (has(q, 'rel', 'don')) rel.push(['Donations', 1500]);
  if (has(q, 'rel', 'ins')) rel.push(['Insurance and pension payments', 3600]);
  if (has(q, 'rel', 'dis')) rel.push(['Reduced working capacity', 40500]);
  const due = rows.reduce((a, r) => a + r[2], 0) - rel.reduce((a, r) => a + r[1], 0);
  return { rows, rel, due };
}

/* ---------- what waits for her, and what the firm is doing ---------- */
function iTodos() {
  const s = S.ind; const out = []; if (!s.acct) return out;
  if (!s.qSent) return [['Answer the questionnaire', 'About 10 minutes. Your answers build the list of documents we need.', 'portal-me-form', s.sec > 1 ? 'Continue' : 'Start']];
  const ap = iAppr(); const p = iProp(); const a = iPoaRec(); const inv = iInv(); const ds = indDocs(); const c = iCalc();
  if (ap && ap.st === 'sent') out.push(['Check and approve your return', 'Needed by ' + dd(ap.due) + '. We file only after you approve.', 'portal-me-return', 'Check and approve']);
  ds.filter(d => dSt(d) === 'again').forEach(d => out.push(['Send again: ' + d.n, s.docs[d.id].note, 'portal-me-docs', 'Open documents']));
  if (p && p.st !== 'signed') out.push(['Sign the fee agreement', eur(totals(p.lines).year) + ' a year for your tax return.', 'portal-me-fee', 'Review and sign']);
  if (a && a.st === 'signing') out.push(['Sign the power of attorney', 'It lets us file with the NRA in your name.', 'portal-me-fee', 'Read and sign']);
  const need = ds.filter(d => dSt(d) === 'need').length;
  if (need) out.push(['Send your documents', need + ' of ' + ds.length + ' still to send.', 'portal-me-docs', 'Send documents']);
  if (inv && inv.st !== 'paid') out.push(['Pay invoice ' + inv.no, eur(inv.amt) + ', due ' + dd(inv.due) + '.', 'portal-me-return', 'Pay']);
  if (iFiled() && c.due > 0 && !s.nraPaid) out.push(['Pay your tax to the NRA', eur(c.due) + ' by 30 April 2027 [verify].', 'portal-me-return', 'See how']);
  return out;
}
const iAllDone = () => { const inv = iInv(); return iFiled() && !!inv && inv.st === 'paid' && (S.ind.nraPaid || iCalc().due <= 0); };
function iFirmNow() {
  const s = S.ind; const j = iJob(); const ap = iAppr(); const L = iLead();
  if (!s.qSent) return 'Nothing yet. We start when your answers arrive.';
  if (iFiled()) return 'Your return is filed. ' + (iAllDone() ? 'Nothing is open.' : 'Only the payments are left.');
  if (ap && ap.st === 'approved') return 'You approved the return. ' + L + ' files it with the NRA.';
  if (ap) return 'Your return is prepared and checked. It waits for your approval.';
  if (!iProp()) return L + ' is reading your answers and preparing your fee. It usually takes one working day.';
  if (j && j.st === 'progress') return L + ' is preparing your return. A second accountant checks it before you see it.';
  if (indDocs().some(d => dSt(d) === 'later') && !indDocs().some(d => dSt(d) === 'need')) return 'We wait for January: one document does not exist yet. We will remind you.';
  return 'We start your return when your documents are in and both signatures are done.';
}
const ISIM = {
  fee: ['The firm checks your answers and sends the fee', () => S.ind.qSent && !iProp()],
  reject: ['The firm cannot read one file', () => !S.ind.rej && indDocs().some(d => dSt(d) === 'sent') && !iAppr()],
  remind: ['Three days pass', () => !S.ind.reminded && S.ind.qSent && indDocs().some(d => dSt(d) === 'need')],
  jan: ['It is January', () => !S.ind.jan && S.ind.qSent && indDocs().some(d => dSt(d) === 'later')],
  prepare: ['The firm prepares your return', () => { const r = iReq(); const j = iJob(); return !!r && r.st === 'complete' && iSigned() && !!j && !iAppr(); }],
  file: ['The firm files your return', () => { const ap = iAppr(); const j = iJob(); return !!ap && ap.st === 'approved' && !!j && j.st === 'ready'; }],
};
function iSimBar(keys) {
  if (!S.ind.acct) return '';
  const b = keys.filter(k => ISIM[k][1]()).map(k => `<button class="btn sm sim" title="Demo only: in the product the firm or the calendar does this" data-act="iFirm" data-arg="${k}">${ISIM[k][0]}</button>`).join('');
  return `<section class="panel isim" aria-label="Meanwhile at the firm"><span class="small muted">Meanwhile at the firm</span><span>${esc(iFirmNow())}</span>${b ? `<div class="row">${b}</div>` : ''}</section>`;
}
const ISTEPS = ['Sign up', 'Questionnaire', 'Documents', 'Fee and signatures', 'Your return', 'Filed and paid'];
function iStepper() {
  const s = S.ind; const r = iReq(); const ap = iAppr();
  const done = [s.acct, s.qSent, !!r && r.st === 'complete', iSigned(), iFiled(), iAllDone()];
  const cur = done.findIndex(d => !d);
  return `<ol class="istep" aria-label="Your progress">${ISTEPS.map((t, i) => `<li class="${done[i] ? 'done' : i === cur || (i === 4 && ap && !done[4]) ? 'cur' : ''}"${i === cur ? ' aria-current="step"' : ''}><span class="n">${done[i] ? '✓ Done' : 'Step ' + (i + 1)}</span><span>${t}</span></li>`).join('')}</ol>`;
}

/* ---------- screens ---------- */
const IP = {};
IP.public = () => {
  const su = S.ind.su;
  return `<div class="head"><div><p class="sub small mono" style="margin:0">${esc(S.brand.slug)}</p><h1 class="h1">Your tax return, done for you</h1><p class="sub">Кантора „Пример“ prepares and files the annual tax return of people with a salary, rent, freelance work or income from abroad. You answer a few questions and send photos of your documents; an accountant does the rest.</p></div></div>
    <div class="split wide"><div class="stack"><div class="cols">
      <div class="panel stack" style="gap:8px"><h2 class="h2">Annual tax return</h2><span class="h1 num">${eur(SV.pit.p)}</span><span class="small muted">a year, without VAT. You see the exact fee before you sign anything.</span></div>
      <div class="panel stack" style="gap:8px"><h2 class="h2">What you get</h2><span class="small">An accountant who knows your case, a second one who checks the return, filing with the NRA, and reminders before every deadline.</span></div></div>
      <div class="panel stack" style="gap:10px"><h2 class="h2">How it works</h2><ol class="ihow"><li><b>Answer a questionnaire.</b> About 10 minutes. It asks only what applies to you.</li><li><b>Send your documents.</b> We tell you which ones, why, and where to get each.</li><li><b>Sign the fee and a power of attorney.</b> Online, in two minutes.</li><li><b>Approve your return.</b> We file it and tell you what to pay or what comes back.</li></ol></div></div>
    <div class="panel stack"><h2 class="h2">Start now</h2>${iErrHtml()}
      <label class="field"><span>Your name</span><input class="in" id="isu-name" type="text" autocomplete="name" value="${esc(su.name)}"></label>
      <label class="field"><span>E-mail</span><input class="in" id="isu-mail" type="email" autocomplete="email" value="${esc(su.mail)}"></label>
      <label class="field"><span>Password</span><input class="in" id="isu-pw" type="password" autocomplete="new-password" aria-describedby="isu-pw-hint" value="${esc(su.pw)}"><span class="small muted" id="isu-pw-hint">At least ${IPW_MIN} characters. A long phrase beats a complex password. The demo has filled one in.</span></label>
      <label class="check"><input type="checkbox" data-ch="isu" data-arg="terms" ${su.terms ? 'checked' : ''}><span>I accept the terms and I have read the privacy notice.</span></label>
      <label class="check"><input type="checkbox" data-ch="isu" data-arg="news" ${su.news ? 'checked' : ''}><span>Send me tax deadlines and news (optional).</span></label>
      <div><button class="btn pri" data-act="iSignup">Create my account</button></div><span class="small muted">We e-mail you a link to confirm your address. After that you sign in with your e-mail and password.</span></div></div>`;
};
IP.verify = () => {
  const m = S.ind.su.mail;
  return `<div class="head"><div><p class="sub small mono" style="margin:0">${esc(S.brand.slug)}</p><h1 class="h1">Confirm your e-mail</h1><p class="sub">We sent a link to ${esc(m)}. Open it to confirm the address and finish your account. The link works once, for 24 hours.</p></div></div>
    <div class="cols"><div class="panel stack"><h2 class="h2">Nothing arrived?</h2><span class="small">Look in the spam folder first. The e-mail comes from ${esc(S.brand.sender)}.</span>
      <div class="row"><button class="btn" data-act="iResend">Send the e-mail again</button><button class="btn ghost" data-act="iBackSignup">Change the e-mail</button></div></div>
    <div class="panel stack" style="gap:8px"><span class="small muted">Demo: the e-mail that arrived</span><div class="ipv"><span class="small muted">From: Кантора „Пример“ &lt;${esc(S.brand.sender)}&gt; · To: ${esc(m)}</span><b>Confirm your e-mail for Кантора „Пример“</b><p>Hello ${esc(S.ind.su.name.trim().split(' ')[0])}, one step is left: confirm that this address is yours.</p><div><button class="btn pri" data-act="iConfirm">Confirm my e-mail</button></div><p class="small muted">If you did not create this account, ignore this e-mail.</p></div></div></div>`;
};
IP.home = () => {
  const todo = iTodos(); const first = todo[0]; const rest = todo.slice(1); const n = S.ind.ntf.slice(0, 3);
  const firstHtml = first ? `<section class="panel first" aria-labelledby="first-h"><span class="small muted">Do this next</span><h2 class="h2" id="first-h">${esc(first[0])}</h2><span class="muted">${esc(first[1])}</span><div class="row"><button class="btn pri" data-go="${first[2]}">${first[3]}</button></div></section>`
    : iAllDone() ? `<div class="panel stack" style="gap:8px"><h2 class="h2">All done for 2026</h2><span class="muted">Your return is filed and everything is paid. In January 2028 we ask only what changed, and reuse the rest.</span></div>`
      : `<div class="panel stack" style="gap:8px"><h2 class="h2">Nothing for you to do right now</h2><span class="muted">${esc(iFirmNow())}</span></div>`;
  return `<div class="head"><div><h1 class="h1">Hello, ${esc(iFirst())}</h1><p class="sub">Your 2026 tax return with Кантора „Пример“. ${iLead()} is your accountant.</p></div><div class="row"><button class="btn" data-go="portal-me-messages">Write to ${iLead()}</button></div></div>
    ${iStepper()}${firstHtml}
    ${rest.length ? `<section class="panel flush" aria-labelledby="rest-h"><div class="ph"><h2 class="h2" id="rest-h">Also waiting for you</h2><span class="small muted">${rest.length}</span></div><div class="tw"><table class="tbl"><tbody>${rest.map(t => `<tr><td><b>${esc(t[0])}</b><span class="sec">${esc(t[1])}</span></td><td class="r"><div class="acts"><button class="btn sm" data-go="${t[2]}">${t[3]}</button></div></td></tr>`).join('')}</tbody></table></div></section>` : ''}
    <div class="cols">${iSimBar(Object.keys(ISIM))}<div class="panel"><div class="ph"><h2 class="h2">Latest notifications</h2><button class="btn sm ghost" data-go="portal-me-notifications">See all</button></div><div class="list">${n.map(x => `<div><b>${esc(x.t)}</b><br><span class="small muted">${esc(x.at)} · ${x.ch.join(', ')}</span></div>`).join('') || '<div class="muted">None yet.</div>'}</div></div></div>`;
};
IP.form = a => {
  const s = S.ind; const edit = !s.qSent || s.qEdit;
  if (!edit) return `<div class="head"><div>${icrumb('Questionnaire')}<p class="sub">Sent on ${esc(s.qAt)}. ${iLead()} has your answers.</p></div>${!iAppr() ? '<div class="row"><button class="btn" data-act="iEditForm">Change an answer</button></div>' : ''}</div>${iAppr() ? '<div class="notice"><span>Your return is already prepared from these answers. If something is wrong, write to your accountant.</span><button class="btn sm" data-go="portal-me-messages">Messages</button></div>' : ''}${iqSummary(false)}`;
  const tabs = pageTabs('portal-me-form', [...IQ.map((x, i) => [String(i + 1), (iMissing(i + 1).length ? '' : '✓ ') + x.t]), ['review', 'Review and send']], a === 'review' ? 'review' : String(Math.min(IQ.length, Math.max(1, +a || s.sec))));
  if (a === 'review') return `<div class="head"><div>${icrumb('Questionnaire')}<p class="sub">Read your answers once more, then send them.</p></div></div>${tabs}${iErrHtml()}${iqSummary(true)}<div class="row"><button class="btn pri" data-act="iSendForm">${s.qSent ? 'Send the changed answers' : 'Send answers'}</button><button class="btn ghost" data-act="iLater">Save and finish later</button></div>`;
  const n = Math.min(IQ.length, Math.max(1, +a || s.sec)); s.sec = n; const sec = IQ[n - 1];
  return `<div class="head"><div>${icrumb('Questionnaire')}<p class="sub">Section ${n} of ${IQ.length}. ${sec.sub} Your answers are saved as you go.</p></div></div>${tabs}
    <div class="panel stack iform"><h2 class="h2">${sec.t}</h2>${iErrHtml()}${sec.f(s.q).map(f => iqField(f, s.q)).join('')}
    <div class="row">${n > 1 ? `<button class="btn" data-go="portal-me-form-${n - 1}">Back</button>` : ''}<button class="btn pri" data-act="iNext">${n < IQ.length ? 'Next' : 'Review answers'}</button><button class="btn ghost" data-act="iLater">Save and finish later</button></div></div>`;
};
const DCHIP = { need: ['To send', 'warn'], later: ['Not available yet', ''], sent: ['Sent', 'ok'], none: ['You don’t have it', ''], again: ['Send again', 'bad'] };
function iDocRow(d, pri) {
  const st = dSt(d); const x = S.ind.docs[d.id] || {};
  const up = (label, p) => `<button class="btn sm${p ? ' pri' : ''}" data-act="iUp" data-arg="${d.id}">${label}</button>`;
  const ask = `<button class="btn sm ghost" data-act="iAsk" data-arg="${d.id}">Ask about this</button>`;
  const btns = { need: up('Upload or take a photo', pri) + `<button class="btn sm" data-act="iNone" data-arg="${d.id}">I don’t have this</button>` + ask, later: ask, again: up('Send again', pri) + ask,
    sent: iView(x.file) + up('Replace'), none: `<button class="btn sm" data-act="iUndo" data-arg="${d.id}">Undo</button>` }[st];
  const more = { later: 'It is issued in January. We remind you when it should be ready.', again: esc(x.note || ''), sent: '📄 ' + esc(x.file || '') + ' · received', none: iLead() + ' will tell you what we can use instead.', need: '' }[st];
  return `<div class="idoc" data-doc="${d.id}"><div><b>${esc(d.n)}</b> ${chip(DCHIP[st][0], DCHIP[st][1])}<br><span class="small muted">Why: ${esc(d.why)}<br>Where to get it: ${esc(d.where)}</span>${more ? `<br><span class="small${st === 'again' ? ' ibad' : ''}">${more}</span>` : ''}</div><div class="acts">${btns}</div></div>`;
}
function iFirmDocs() {
  const p = iProp(); const a = iPoaRec(); const ap = iAppr(); const inv = iInv(); const out = [];
  if (S.ind.qSent) out.push(['Your questionnaire answers', 'Questionnaire answers 2026.pdf']);
  if (p && p.st === 'signed') out.push(['Fee agreement, signed', 'Fee agreement 2026 (signed).pdf']);
  if (a && ['signed', 'active'].includes(a.st)) out.push(['Power of attorney for the NRA, signed', 'Power of attorney NRA.pdf']);
  if (ap) out.push(['Summary of your 2026 return', 'Return summary 2026.pdf']);
  if (iFiled()) out.push(['Your return as filed', 'Annual return 2026 (filed).pdf'], ['NRA receipt with the incoming number', 'NRA receipt 2026.pdf']);
  if (inv) out.push(['Invoice ' + inv.no + (inv.st === 'paid' ? ' and receipt' : ''), 'Invoice ' + inv.no + '.pdf']);
  return out;
}
IP.docs = () => {
  const s = S.ind;
  if (!s.qSent) return `<div class="head"><div>${icrumb('Your documents')}<p class="sub">The list is built from your answers, so it comes after the questionnaire.</p></div></div><div class="panel stack"><span class="muted">No list yet.</span><div><button class="btn pri" data-go="portal-me-form">Answer the questionnaire</button></div></div>`;
  const ds = indDocs(); const firstNeed = ds.find(d => ['need', 'again'].includes(dSt(d))); const fd = iFirmDocs();
  return `<div class="head"><div>${icrumb('Your documents')}<p class="sub">Built from your answers. A photo from your phone is fine, as long as every corner is visible.</p></div>${chip(ds.filter(dDone).length + ' of ' + ds.length + ' done', dLeft() ? 'warn' : 'ok')}</div>
    <section class="panel flush" aria-label="Documents we need from you">${ds.map(d => iDocRow(d, firstNeed && d.id === firstNeed.id)).join('') || '<div class="empty">Your answers need no documents.</div>'}</section>
    <div class="row"><button class="btn" data-act="iUp" data-arg="other">Send something else</button>${s.other ? `<span class="small muted">${s.other} extra file(s) sent. ${iLead()} sorts them.</span>` : ''}</div>
    ${iSimBar(['reject', 'remind', 'jan'])}
    <section class="panel flush"><div class="ph"><h2 class="h2">From the firm</h2><span class="small muted">${fd.length}</span></div>${fd.map(f => `<div class="idoc"><div>📄 ${esc(f[0])}</div><div class="acts">${iView(f[1])}</div></div>`).join('') || '<div class="empty">Signed papers, your return and receipts appear here.</div>'}</section>`;
};
function iFeePanel() {
  const p = iProp(); const s = S.ind;
  if (!p) return `<section class="panel stack"><h2 class="h2">1. Fee agreement</h2><span class="muted">${s.qSent ? esc(iLead() + ' is preparing your fee from your answers. We notify you when it is ready to sign.') : 'Your fee comes after the questionnaire: it depends on your answers.'}</span>${s.qSent ? '' : '<div><button class="btn pri" data-go="portal-me-form">Answer the questionnaire</button></div>'}</section>`;
  const t = totals(p.lines);
  const table = `<div class="tw"><table class="tbl"><thead><tr><th>Service</th><th class="r">Price</th></tr></thead><tbody>${p.lines.map(l => `<tr><td>${SV[l[1]].n} for 2026<span class="sec">Questionnaire review, the return with all appendices, filing with the NRA, one correction if needed</span></td><td class="r num">${eur(lineAmt(l))} /${SV[l[1]].u}</td></tr>`).join('')}</tbody></table></div><span class="small muted">Without VAT. Invoiced once, after the return is filed.</span>`;
  if (p.st === 'signed') return `<section class="panel stack"><div class="row between"><h2 class="h2">1. Fee agreement</h2>${chip('Signed', 'ok')}</div>${table}<div>${iView('Fee agreement 2026 (signed).pdf', 'View the signed agreement')}</div></section>`;
  if (p.st === 'sent') { p.st = 'viewed'; logRec(p, 'Viewed by the client'); }
  return `<section class="panel stack"><div class="row between"><h2 class="h2">1. Fee agreement</h2>${chip('Waits for your signature', 'warn')}</div>${table}<dl class="kv num"><dt>Once a year</dt><dd><b>${eur(t.year)}</b></dd></dl>${iErrHtml()}
    <label class="field"><span>Type your full name to sign</span><input class="in" id="iSignName" type="text" autocomplete="name" value="${esc(s.sign.name)}" placeholder="${esc(s.q.name)}"></label>
    <label class="check"><input type="checkbox" data-ch="isign" data-arg="agree" ${s.sign.agree ? 'checked' : ''}><span>I have read the agreement and I sign it in my own name.</span></label>
    <div class="row"><button class="btn pri" data-act="iSign">Sign the agreement</button>${iView('Fee agreement 2026.pdf', 'Read the agreement')}<button class="btn ghost" data-act="iAsk" data-arg="fee">Ask a question</button></div><span class="small muted">Demo signature. The real one uses a one-time code or a qualified e-signature [verify].</span></section>`;
}
function iPoaPanel() {
  const a = iPoaRec(); const p = iProp(); const L = MEM[actual(iG().lead)].n;
  const what = `<span>It lets ${esc(L)} file your return and read the NRA’s messages about it. It does not let anyone move your money. It is valid for one year and you can withdraw it at any time.</span>`;
  if (!a) return `<section class="panel stack"><h2 class="h2">2. Power of attorney for the NRA</h2><span class="muted">It comes right after the fee agreement.</span></section>`;
  if (a.st === 'signing') return `<section class="panel stack"><div class="row between"><h2 class="h2">2. Power of attorney for the NRA</h2>${chip('Waits for your signature', 'warn')}</div>${what}<div class="row"><button class="btn${p && p.st === 'signed' ? ' pri' : ''}" data-act="iPoa">Sign with a code by e-mail (demo)</button>${iView('Power of attorney NRA.pdf', 'Read it')}</div><span class="small muted">The real step uses a qualified e-signature, or a paper form you hand in at an NRA office [verify].</span></section>`;
  return `<section class="panel stack"><div class="row between"><h2 class="h2">2. Power of attorney for the NRA</h2>${chip(a.st === 'active' ? 'Registered with the NRA' : 'Signed', 'ok')}</div>${what}<span class="small muted">${a.st === 'active' && a.exp ? 'Valid until ' + dd(a.exp) + ' ' + a.exp.slice(0, 4) + '.' : 'We register it with the NRA before we file.'}</span></section>`;
}
IP.fee = () => `<div class="head"><div>${icrumb('Fee and signatures')}<p class="sub">Two signatures before we can file for you: the fee agreement and a power of attorney.</p></div></div>${iFeePanel()}${iPoaPanel()}${iSimBar(['fee'])}`;
function iReturnSummary(c) {
  return `<div class="tw"><table class="tbl"><thead><tr><th>Income in 2026</th><th class="r">Tax still to pay</th></tr></thead><tbody>${c.rows.map(r => `<tr><td>${r[0]}: <span class="num">${eur(r[1])}</span><span class="sec">${r[3]}</span></td><td class="r num">${eur(r[2])}</td></tr>`).join('')}
    ${c.rel.map(r => `<tr><td>Relief: ${r[0]}</td><td class="r num">− ${eur(r[1])}</td></tr>`).join('')}
    <tr><td><b>${c.due > 0 ? 'Tax to pay to the NRA' : c.due < 0 ? 'Refund from the NRA' : 'Nothing to pay'}</b></td><td class="r num"><b>${eur(Math.abs(c.due))}</b></td></tr></tbody></table></div><span class="small muted">Made-up numbers for this demo. In the product they come from the tax engine and the draft of form 2001; rates and reliefs are marked [verify].</span>`;
}
function iTrack() {
  const r = iReq(); const j = iJob(); const ap = iAppr();
  const done = [!!r && r.st === 'complete', !!ap, !!ap && ap.st === 'approved', iFiled()]; const cur = done.findIndex(d => !d);
  return `<ol class="istep four" aria-label="Status of your return">${['Documents in', 'Prepared and checked', 'Approved by you', 'Filed with the NRA'].map((t, i) => `<li class="${done[i] ? 'done' : i === cur && j ? 'cur' : ''}"><span class="n">${done[i] ? '✓ Done' : i === cur && j ? 'Now' : 'Later'}</span><span>${t}</span></li>`).join('')}</ol>`;
}
function iAfterFiling(c) {
  const s = S.ind; const inv = iInv();
  const nra = c.due > 0 ? `<section class="panel stack"><div class="row between"><h2 class="h2">Tax to pay to the NRA</h2>${chip(s.nraPaid ? 'You paid it' : 'Due 30 Apr 2027', s.nraPaid ? 'ok' : 'warn')}</div><span class="h1 num">${eur(c.due)}</span><dl class="kv small"><dt>Pay by</dt><dd>30 April 2027 [verify]</dd><dt>Recipient</dt><dd>ТД на НАП София</dd><dt>IBAN and payment code</dt><dd class="mono">shown in the real portal</dd></dl>${s.nraPaid ? '' : '<div><button class="btn" data-act="iPaidNra">I have paid it</button></div>'}<span class="small muted">You pay the NRA from your own bank. Danak never moves your money.</span></section>`
    : c.due < 0 ? `<section class="panel stack"><h2 class="h2">Refund from the NRA</h2><span class="h1 num">${eur(-c.due)}</span><span>${s.q.iban.trim() ? 'It goes to the account you gave us.' : 'Tell us your IBAN in Messages so the NRA can pay it.'} The NRA pays after it checks the return, usually within 30 days [verify].</span></section>` : '';
  const fee = inv ? `<section class="panel stack"><div class="row between"><h2 class="h2">Invoice ${inv.no}</h2>${chip(inv.st === 'paid' ? 'Paid' : 'Due ' + dd(inv.due), inv.st === 'paid' ? 'ok' : 'warn')}</div><span class="h1 num">${eur(inv.amt)}</span><span class="small muted">${esc(inv.per)}. Card details are typed on the payment provider’s page, never in Danak.</span><div class="row">${inv.st === 'paid' ? '' : `<button class="btn pri" data-act="iPay">Pay ${eur(inv.amt)} (demo)</button>`}${iView('Invoice ' + inv.no + '.pdf', 'View the invoice')}</div></section>` : '';
  return `<section class="panel stack"><div class="row between"><h2 class="h2">Filed with the NRA</h2>${chip('Filed ' + dd(s.filedAt), 'ok')}</div><span>Incoming number <span class="mono">2200И0000000 (demo)</span>. The NRA receipt and the return as filed are in Documents.</span><div class="row">${iView('NRA receipt 2026.pdf', 'View the NRA receipt')}${iView('Annual return 2026 (filed).pdf', 'View the return')}</div></section><div class="cols">${nra}${fee}</div>`;
}
IP.return = () => {
  const j = iJob(); const ap = iAppr(); const c = iCalc(); const r = iReq();
  const head = `<div class="head"><div>${icrumb('Your 2026 tax return')}<p class="sub">Annual return under чл. 50 (form 2001). We file it between 10 January and 30 April 2027 [verify].</p></div></div>`;
  if (!ap) return `${head}${iTrack()}<div class="panel stack" style="gap:8px"><h2 class="h2">${j && j.st === 'progress' ? 'We are preparing it' : 'Not started yet'}</h2><span class="muted">${esc(iFirmNow())}</span><div class="list"><div class="row between"><span>Your documents</span>${chip(r ? r.got + ' of ' + r.items + ' in' : 'After the questionnaire', r && r.st === 'complete' ? 'ok' : 'warn')}</div><div class="row between"><span>Fee agreement and power of attorney</span>${chip(iSigned() ? 'Signed' : 'To sign', iSigned() ? 'ok' : 'warn')}</div></div></div>${iSimBar(['prepare'])}`;
  const act = ap.st === 'sent' ? `<div class="row"><button class="btn pri" data-act="iApprove">Approve the return</button>${iView('Annual return 2026 (draft).pdf', 'Read the full return')}<button class="btn ghost" data-act="iAsk" data-arg="return">Ask a question</button></div><span class="small muted">Approving tells ${iLead()} to file it exactly as it is.</span>` : `<span class="small muted">You approved it on ${esc(S.ind.apprAt || '')}.</span>`;
  return `${head}${iTrack()}<section class="panel stack"><div class="row between"><h2 class="h2">Summary of your return</h2>${chip(ap.st === 'sent' ? 'Waits for your approval' : 'Approved by you', ap.st === 'sent' ? 'warn' : 'ok')}</div>${iReturnSummary(c)}${act}</section>${iFiled() ? iAfterFiling(c) : ''}${iSimBar(['file'])}`;
};
IP.messages = () => {
  const th = MSGS[S.ind.g] || [];
  return `<div class="head"><div>${icrumb('Messages')}<p class="sub">One conversation with ${iLead()}, your accountant. Answers come the same working day.</p></div></div>
    <div class="panel stack"><div class="thread">${th.filter(m => m.f !== 'note').map(m => `<div class="msg ${m.f === 'c' ? 'me' : m.f === 'sys' ? 'sys' : ''}">${esc(m.t)}${m.at ? `<div class="meta">${m.f === 'c' ? 'You' : MEM[m.f].s} · ${m.at}</div>` : ''}</div>`).join('')}</div>
    <div class="row" style="flex-wrap:nowrap"><textarea class="in" id="draft" aria-label="Your message" placeholder="Write to ${iLead()}">${esc(S.draft)}</textarea><button class="btn pri" data-act="iSend">Send</button></div></div>`;
};
IP.notifications = tab => {
  const s = S.ind; const un = s.ntf.filter(n => !n.read).length; const cur = tab === 'settings' ? 'settings' : 'all';
  const head = `<div class="head"><div>${icrumb('Notifications')}<p class="sub">Everything we told you, and how each message reached you.</p></div>${cur === 'all' && un ? '<div class="row"><button class="btn" data-act="iNtfRead">Mark all as read</button></div>' : ''}</div>${pageTabs('portal-me-notifications', [['all', 'Received', un || null], ['settings', 'Settings']], cur)}`;
  if (cur === 'all') return `${head}<div class="panel"><div class="list">${s.ntf.map(n => `<div class="intf" data-ev="${n.ev}">${n.read ? '<span style="width:7px;flex:none"></span>' : '<span class="newdot"></span><span class="sr">New: </span>'}<div><b>${esc(n.t)}</b><br><span class="small muted">${esc(n.b)}</span><br><span class="small muted">${esc(n.at)}</span> ${n.ch.map(c => chip(c)).join(' ')}</div><div class="acts"><button class="btn sm" data-act="iNtf" data-arg="${n.id}">See what we sent</button></div></div>`).join('') || '<div class="muted">Nothing yet.</div>'}</div></div>`;
  return `${head}<section class="panel flush" aria-label="How we tell you about each event">${NEV.map(([k, t, d]) => `<fieldset class="inset"><legend class="sr">${t}</legend><div aria-hidden="true"><b>${t}</b><br><span class="small muted">${d}</span></div><div class="ich">${NCH.map(c => { const lock = c === 'In app' || k === 'sec'; return `<label${lock ? ' class="off"' : ''}><input type="checkbox" class="toggle" data-ch="ins" data-arg="${k}|${c}" ${s.ns[k][c] ? 'checked' : ''} ${lock ? 'disabled' : ''}><span>${c}</span></label>`; }).join('')}</div></fieldset>`).join('')}</section>
    <div class="cols"><div class="panel stack"><h2 class="h2">Quiet hours</h2><label class="row between check"><span>No push, Viber or SMS between 21:00 and 08:00. They arrive in the morning.</span><input type="checkbox" class="toggle" data-ch="ins" data-arg="quiet|" ${s.quiet ? 'checked' : ''}></label><span class="small muted">E-mail and the list in the portal are never held back.</span></div>
    <div class="panel stack"><h2 class="h2">What each channel carries</h2><span class="small">E-mail and the portal carry the detail. Push shows the title only. Viber and SMS say only that something is waiting, with a link: no names and no amounts, because they can be read on a locked screen.</span><div><button class="btn" data-act="iTest">Send me a test notification</button></div></div></div>`;
};
IP.account = () => {
  const s = S.ind; const q = s.q;
  return `<div class="head"><div>${icrumb('Your details')}<p class="sub">What we hold about you, how you sign in, and your consents.</p></div></div>
    <div class="cols"><div class="panel stack"><div class="row between"><h2 class="h2">You</h2>${iAppr() ? '' : '<button class="btn sm" data-go="portal-me-form-1">Change</button>'}</div><dl class="kv small"><dt>Name</dt><dd>${esc(q.name)}</dd><dt>ЕГН</dt><dd class="mono">${esc(q.egn)}</dd><dt>Address</dt><dd>${esc(q.addr)}</dd><dt>Phone</dt><dd>${esc(q.phone)}</dd><dt>E-mail</dt><dd>${esc(s.su.mail)}</dd><dt>Refund account</dt><dd class="mono">${esc(q.iban.trim() || '—')}</dd></dl></div>
    <div class="panel stack"><h2 class="h2">Sign-in and security</h2><dl class="kv small"><dt>How you sign in</dt><dd>E-mail and password</dd><dt>E-mail</dt><dd>Confirmed</dd><dt>Last sign-in</dt><dd>Today, this device</dd></dl><div><button class="btn" data-act="signOut">Sign out on other devices</button></div></div></div>
    <div class="cols"><div class="panel stack"><h2 class="h2">Consents</h2><dl class="kv small"><dt>Terms and privacy notice</dt><dd>Accepted on 3 Dec 2026</dd><dt>Power of attorney for the NRA</dt><dd>${iPoaRec() && ['signed', 'active'].includes(iPoaRec().st) ? 'Signed. You can withdraw it in Messages.' : 'Not signed yet'}</dd></dl><label class="row between check"><span>Tax deadlines and news by e-mail</span><input type="checkbox" class="toggle" data-ch="isu" data-arg="news" ${s.su.news ? 'checked' : ''}></label></div>
    <div class="panel stack"><h2 class="h2">Your data</h2><span class="small">You can get a copy of everything we hold. If you close your account, the firm keeps the tax documents for as long as the law requires [verify] and deletes the rest.</span><div class="row"><button class="btn" data-act="iData" data-arg="copy">Get a copy of my data</button><button class="btn danger" data-act="iData" data-arg="close">Close my account</button></div></div></div>`;
};
PR.me = () => {
  const [, , page, a] = route().split('-');
  if (!S.ind.acct) return S.ind.step === 'verify' ? IP.verify() : IP.public();
  return (IP[page] || IP.home)(a);
};
R.portal = (sub, arg) => { S.pp = sub === 'me' ? 'ind' : 'co'; return (PR[sub] || PR.home)(arg); };

/* ---------- navigation, top bar, notification preview ---------- */
const _clientNavCo = clientNav;
clientNav = function () {
  if (S.pp !== 'ind') return _clientNavCo();
  if (!S.ind.acct) return [['Кантора „Пример“', [['portal-me', 'Sign up']]]];
  return [['Your tax return', [['portal-me-home', 'Home', iTodos().length], ['portal-me-form', 'Questionnaire'], ['portal-me-docs', 'Documents', S.ind.qSent ? indDocs().filter(d => ['need', 'again'].includes(dSt(d))).length : 0], ['portal-me-fee', 'Fee and signatures'], ['portal-me-return', 'Your return']]],
    ['Your account', [['portal-me-messages', 'Messages'], ['portal-me-notifications', 'Notifications', S.ind.ntf.filter(n => !n.read).length], ['portal-me-account', 'Your details']]]];
};
const _topHtmlCo = topHtml;
topHtml = function () {
  if (S.view !== 'client' || S.pp !== 'ind') return _topHtmlCo();
  const un = S.ind.ntf.filter(n => !n.read).length;
  return `<button class="btn menu-btn" data-act="drawer" aria-expanded="${!!S.drawer}" aria-controls="side">Menu</button><span class="grow"></span>${S.ind.acct ? `<button class="btn" data-go="portal-me-notifications">Notifications${un ? ` <span class="chip info">${un}<span class="sr"> new</span></span>` : ''}</button>` : ''}<span class="small muted who">${S.ind.acct ? esc(S.ind.q.name) : 'Not signed in'}</span>`;
};
function ntfSheet(id) {
  const n = S.ind.ntf.find(x => x.id === id); if (!n) return '';
  const ev = NEV.find(e => e[0] === n.ev); const short = 'Кантора „Пример“: ' + (NSHORT[n.ev] || 'open your portal') + '. ' + S.brand.slug + '/me';
  const pv = { 'In app': '<div class="ipv"><span class="small muted">In the portal</span><span>This list, and the number next to Notifications and Home.</span></div>',
    'E-mail': `<div class="ipv"><span class="small muted">E-mail · from Кантора „Пример“ &lt;${esc(S.brand.sender)}&gt; to ${esc(S.ind.su.mail)}</span><b>${esc(n.t)}</b><p>Hello ${esc(iFirst())},</p><p>${esc(n.b)}</p><p><span class="ilink">Open your portal</span></p><p class="small muted">${iLead()} · Кантора „Пример“</p></div>`,
    Push: `<div class="ipv push"><span class="small muted">Push · Danak · now</span><b>${esc(n.t)}</b><span class="small">Open the app to see the details.</span></div>`,
    Viber: `<span class="small muted">Viber</span><div class="ipv bubble">${esc(short)}</div>`, SMS: `<span class="small muted">SMS</span><div class="ipv bubble">${esc(short)}</div>` };
  const off = NCH.filter(c => !n.ch.includes(c));
  return sheet({ kicker: ev ? ev[1] : 'Notification', title: esc(n.t),
    body: `<div class="stack" style="gap:12px"><span class="small muted">Sent ${esc(n.at)} by ${n.ch.join(', ')}.${S.ind.quiet && n.ch.some(c => ['Push', 'Viber', 'SMS'].includes(c)) ? ' Between 21:00 and 08:00, push, Viber and SMS wait until the morning.' : ''}</span>${n.ch.map(c => pv[c]).join('')}${n.ch.some(c => c === 'Viber' || c === 'SMS') ? '<span class="small muted">Viber and SMS carry no names and no amounts: they can be read on a locked screen.</span>' : ''}${off.length ? `<span class="small muted">Not sent by ${off.join(', ')}: switched off in your settings.</span>` : ''}</div>`,
    footer: `<button class="btn sm pri" data-go="${n.to}">Open it</button><button class="btn sm ghost" data-go="portal-me-notifications-settings">Notification settings</button>` });
}
const _layerHtmlCo = layerHtml;
layerHtml = function () { const p = S.pop || ''; return !S.flow && !S.rec && p.startsWith('ntf:') ? ntfSheet(p.slice(4)) : _layerHtmlCo(); };

/* ---------- what she does ---------- */
function iCreateClient() {
  const s = S.ind; const gid = 'g' + (Object.keys(G).length + 1); const eid = 'e' + (Object.keys(E).length + 1); const name = s.su.name.trim();
  G[gid] = { n: name, c: '#f687b3', lead: 'dn', backup: 'gp', st: 'prospect', since: 2026, risk: null, aml: { st: 'progress', last: null, next: null, done: [] }, contacts: [[name, 'Client', s.su.mail.trim()]], facts: ['Signed up alone on the firm’s public page for a personal tax return.'], ents: [eid], ans: { country: 'bg', cash: 'no', pep: 'no', owners: 'simple' } };
  E[eid] = { g: gid, n: name, kind: 'Person', eik: null, vat: false, svc: [] };
  const q = { id: uid('q'), g: gid, st: 'enquiry', svc: ['pit'], src: 'Self sign-up (public page)', h: [] }; logRec(q, 'Signed up on the public page (client)'); RX.enq.unshift(q);
  RX.contact.unshift({ id: uid('c'), g: gid, t: name, role: 'Client', st: 'active', h: [[clock(), 'Created her own portal account']] });
  MSGS[gid] = [{ f: 'sys', t: MEM[actual('dn')].s + ' is your accountant. Write here any time.' }];
  Object.assign(s, { g: gid, e: eid, acct: true, step: 'in' }); s.q.name = name;
}
function iSetUpClient() {
  const s = S.ind; const g = iG(); const q = iEnq(); const en = E[s.e];
  Object.assign(g, { st: 'client', risk: g.risk || 'low' }); Object.assign(g.aml, { st: 'ok', last: TODAY, next: '2028-12-03' });
  if (!en.svc.some(x => x[0] === 'pit')) en.svc.push(['pit', 1]);
  if (!iJob()) J.push({ id: 'j' + (J.length + 1), e: s.e, g: s.g, s: 'pit', per: '2026', st: 'waiting', who: g.lead, rev: g.backup, due: '2027-04-30', docs: [0, 0], bud: 2, spent: 0, h: [[clock(), 'Created when the client signed (automatic)']] });
  if (!iPoaRec()) POA.push({ id: uid('poa'), e: s.e, auth: 'NRA', holder: g.lead, exp: null, st: 'signing', how: 'E-signature in the portal', h: [[clock(), 'Sent to the client to sign (automatic)']] });
  if (q && q.st !== 'active') { q.st = 'active'; logRec(q, 'Set up as a client when she signed (automatic)'); }
  iSync('');
}
function iFacts() {
  const q = S.ind.q; const g = iG(); const lab = (k, sec) => (q[k] || []).map(v => (IQ[sec].f(q).find(f => f.k === k).o.find(o => o[0] === v) || [v, v])[1].toLowerCase()).join('; ') || 'none';
  g.facts = g.facts.filter(f => !/^(Income 2026|Reliefs asked)/.test(f)).concat(['Income 2026: ' + lab('inc', 1) + '.', 'Reliefs asked: ' + lab('rel', 3) + '.']);
  g.ans.pep = q.pep; g.contacts[0][0] = q.name.trim(); g.n = q.name.trim(); E[S.ind.e].n = q.name.trim();
  ['id', 'pep'].forEach(c => { if (!g.aml.done.includes(c)) g.aml.done.push(c); });
}
Object.assign(ACT, {
  iSignup: () => {
    const su = S.ind.su; const miss = [!su.name.trim() && 'your name', !/^\S+@\S+\.\S+$/.test(su.mail.trim()) && 'a valid e-mail', su.pw.length < IPW_MIN && 'a password of at least ' + IPW_MIN + ' characters', !su.terms && 'the terms and the privacy notice'].filter(Boolean);
    if (miss.length) { iErr('Still needed: ' + miss.join(', ') + '.'); return; }
    S.ind.err = null; S.ind.step = 'verify'; say('Confirmation e-mail sent to ' + su.mail.trim());
  },
  iBackSignup: () => { S.ind.step = 'public'; S.ind.err = null; },
  iResend: () => { say('Sent again to ' + S.ind.su.mail.trim()); },
  iConfirm: () => {
    if (S.ind.acct || S.ind.step !== 'verify') return;
    S.ind.err = null; S.ind.su.pw = ''; iCreateClient();
    notify('sec', 'Welcome to Кантора „Пример“', 'Your e-mail is confirmed and your account is ready. You sign in with your e-mail and password.', 'portal-me-home');
    firmFeed('New sign-up from the public page: ' + G[S.ind.g].n + ' (personal tax return)');
    say('Welcome, ' + iFirst() + '. Your account is ready.'); location.hash = 'portal-me-home';
  },
  iIdPhoto: () => { S.ind.q.idPhoto = !S.ind.q.idPhoto; S.ind.err = null; },
  iNext: () => {
    const n = S.ind.sec; const m = iMissing(n);
    if (m.length) { iErr('Still to answer: ' + m.join('; ') + '.'); return; }
    S.ind.err = null; location.hash = 'portal-me-form-' + (n < IQ.length ? n + 1 : 'review');
  },
  iLater: () => { say('Saved. We remind you in 3 days if it is still open.'); location.hash = 'portal-me-home'; },
  iEditForm: () => { S.ind.qEdit = true; location.hash = 'portal-me-form-1'; },
  iSendForm: () => {
    const s = S.ind; const miss = IQ.filter((x, i) => iMissing(i + 1).length).map(x => x.t);
    if (miss.length) { iErr('Please finish these sections first: ' + miss.join(', ') + '.'); return; }
    const first = !s.qSent; const q = iEnq(); Object.assign(s, { qSent: true, qEdit: false, qAt: iNow(), err: null }); iFacts();
    if (first) {
      const r = mkReq(s.g, [s.e], 'Personal tax return 2026', indDocs().length, '2027-01-31', 'Portal, e-mail'); r.ind = true; r.h = [[clock(), 'Created from the questionnaire answers (automatic)']]; RX.req.unshift(r);
      if (q.st === 'enquiry') q.st = 'aml';
      logRec(q, 'Questionnaire answered in the portal (client); ID photo received');
      firmFeed(G[s.g].n + ' answered the questionnaire: ' + indDocs().length + ' documents requested automatically');
      notify('doc', 'Your document list is ready', indDocs().length + ' documents. For each one we say why we need it and where to get it.', 'portal-me-docs');
    } else { logRec(q, 'Questionnaire answers changed (client)'); firmFeed(G[s.g].n + ' changed her questionnaire answers'); }
    iSync(first ? '' : 'The answers changed: the list was rebuilt');
    say(first ? 'Sent. Your document list is ready.' : 'Sent. Your document list was updated.'); location.hash = 'portal-me-docs';
  },
  iUp: id => {
    const s = S.ind; const d = id === 'other' ? { id, n: 'Extra file', file: 'IMG_31' + String(s.other + 1).padStart(2, '0') + '.jpg', type: '' } : indDocs().find(x => x.id === id); if (!d) return;
    const old = (s.docs[id] || {}).up; if (old) { const o = rec('up', old); if (o && o.st !== 'rejected') drop(RX.up, o); }
    const u = { id: uid('u'), t: d.file, g: s.g, e: s.e, y: '2026', type: d.type, st: id === 'other' ? 'tosort' : 'sorted', h: [] };
    logRec(u, 'Uploaded by the client in the portal'); logRec(u, id === 'other' ? 'Not recognised: waits in To sort (automatic)' : 'Recognised: ' + d.n + ' (automatic)'); RX.up.unshift(u);
    firmFeed(G[s.g].n + ' uploaded ' + d.file + ' in the portal');
    if (id === 'other') { s.other++; say('Received. ' + iLead() + ' sorts it.'); return; }
    s.docs[id] = { st: 'sent', up: u.id, file: d.file }; iSync('Client uploaded: ' + d.n);
    if (!dLeft()) { notify('doc', 'We have all your documents', 'Nothing more to send. We start your return as soon as both signatures are done.', 'portal-me-return'); say('All sent. Thank you.'); } else say('Received. ' + dLeft() + ' still to go.');
  },
  iNone: id => { const d = indDocs().find(x => x.id === id); if (!d) return; S.ind.docs[id] = { st: 'none' }; iSync('Client has none: ' + d.n); firmFeed(G[S.ind.g].n + ' does not have: ' + d.n); say('Noted. ' + iLead() + ' will tell you what we can use instead.'); },
  iUndo: id => { delete S.ind.docs[id]; iSync('Client took back “none”'); },
  iAsk: id => { const d = indDocs().find(x => x.id === id); S.draft = 'A question about ' + (d ? '“' + d.n + '”' : id === 'fee' ? 'the fee agreement' : 'my return') + ': '; location.hash = 'portal-me-messages'; },
  iSend: () => {
    const v = ($('#draft') || {}).value || ''; if (!v.trim()) { say('Write a message first'); return 'keep'; }
    const s = S.ind; const th = MSGS[s.g] || (MSGS[s.g] = []); const lead = actual(iG().lead); S.draft = '';
    th.push({ f: 'c', t: v.trim(), at: 'now' }); firmFeed(G[s.g].n + ' wrote in the portal'); say('Sent. ' + MEM[lead].s + ' answers today.');
    setTimeout(() => { const t = 'Благодаря, ' + iFirst() + '! Ще погледна и ще Ви отговоря днес.'; th.push({ f: lead, t, at: 'now', st: 'read' }); notify('msg', 'New message from ' + MEM[lead].s, t, 'portal-me-messages'); softRender(); }, 1400);
  },
  iSign: () => {
    const s = S.ind; const p = iProp(); if (!p || p.st === 'signed') return;
    const miss = [s.sign.name.trim().length < 3 && 'your full name', !s.sign.agree && 'the tick that you have read the agreement'].filter(Boolean);
    if (miss.length) { iErr('To sign we still need ' + miss.join(' and ') + '.'); return; }
    s.err = null; s.signAt = iNow(); advance('prop', p.id, 'signed', true); iSetUpClient();
    firmFeed(G[s.g].n + ' signed the fee agreement: she is now an active client');
    notify('sign', 'One more signature: the power of attorney', 'It lets us file your return with the NRA in your name. It takes one minute.', 'portal-me-fee');
    say('Signed. Thank you. One more signature below.');
  },
  iPoa: () => { const a = iPoaRec(); if (!a || a.st !== 'signing') return; advance('poa', a.id, 'signed', true); firmFeed(G[S.ind.g].n + ' signed the power of attorney for the NRA'); say('Signed. We register it with the NRA.'); },
  iApprove: () => { const ap = iAppr(); if (!ap || ap.st !== 'sent') return; S.ind.apprAt = iNow(); advance('appr', ap.id, 'approved', true); firmFeed(G[S.ind.g].n + ' approved her return: ready to file'); say('Approved. We file it and send you the NRA receipt.'); },
  iPaidNra: () => { S.ind.nraPaid = true; const j = iJob(); if (j) logRec(j, 'The client says the tax is paid'); say('Thank you. Keep the bank confirmation.'); },
  iPay: () => { const inv = iInv(); if (!inv || inv.st === 'paid') return; advance('inv', inv.id, 'paid', true); inv.h[0][1] = 'Paid by card in the portal (client)'; firmFeed(G[S.ind.g].n + ' paid invoice ' + inv.no + ' by card'); notify('inv', 'Payment received', 'Thank you. The receipt for invoice ' + inv.no + ' is in Documents.', 'portal-me-docs'); say('Paid. Thank you.'); },
  iNtf: id => { const n = S.ind.ntf.find(x => x.id === id); if (!n) return; n.read = true; S.pop = 'ntf:' + id; S.rec = null; S.flow = null; },
  iNtfRead: () => { S.ind.ntf.forEach(n => { n.read = true; }); },
  iTest: () => { notify('msg', 'Test notification', 'This is how a message from your accountant reaches you.', 'portal-me-messages'); say('Sent. It is first in Received.'); },
  iData: a => { say(a === 'copy' ? 'We e-mail you a link to the copy within a day.' : 'Demo: closing asks you to confirm by e-mail first.'); return 'keep'; },
});

/* ---------- what the firm and the calendar do (Demo buttons) ---------- */
const IFIRM = {
  fee: () => {
    const s = S.ind; const g = iG(); const q = iEnq(); const L = iLead();
    g.aml.done = ['id', 'ubo', 'pep', 'rating']; g.aml.st = 'ok'; g.risk = g.risk || 'low';
    let p = q.prop ? rec('prop', q.prop) : null;
    if (!p) { p = { id: 'p' + (P.length + 1), g: s.g, title: 'Personal tax return 2026', st: 'draft', sent: null, lines: [[s.e, 'pit', 1]], h: [[clock(), 'Drafted from the questionnaire']] }; P.push(p); q.prop = p.id; }
    p.st = 'sent'; p.sent = TODAY; logRec(p, 'Sent for e-signature · ' + L);
    q.st = 'proposal'; logRec(q, 'Identity and answers checked; proposal sent · ' + L);
    notify('sign', 'Your fee is ready to sign', 'The fee for your 2026 tax return is ' + eur(totals(p.lines).year) + '. Read the agreement and sign it online.', 'portal-me-fee');
    return 'the firm sent the fee agreement';
  },
  reject: () => {
    const s = S.ind; const d = indDocs().find(x => dSt(x) === 'sent'); if (!d) return '';
    const u = rec('up', s.docs[d.id].up); if (u) { u.st = 'rejected'; logRec(u, 'Rejected, asked again · ' + iLead()); }
    s.docs[d.id] = { st: 'again', note: 'The last page is cut off. Please send all pages again, with every corner visible.' }; s.rej = true; iSync('Asked again: ' + d.n);
    notify('doc', 'Please send again: ' + d.n, s.docs[d.id].note, 'portal-me-docs');
    return 'the firm asked for one file again';
  },
  remind: () => {
    const r = iReq(); const n = indDocs().filter(d => dSt(d) === 'need').length; S.ind.reminded = true;
    if (r) { r.rem = (r.rem || 0) + 1; logRec(r, 'Reminder sent by e-mail and Viber (automatic)'); }
    notify('rem', 'Reminder: ' + n + ' document' + (n === 1 ? '' : 's') + ' still to send', 'We cannot start your return without ' + (n === 1 ? 'it' : 'them') + '. If one is hard to get, tell us and we find another way.', 'portal-me-docs');
    return 'three days passed and a reminder went out';
  },
  jan: () => {
    S.ind.jan = true;
    notify('doc', 'Your January documents should be ready', 'Employers and funds issue their yearly certificates in January. Ask for yours and send it here.', 'portal-me-docs');
    return 'it is now 18 January 2027';
  },
  prepare: () => {
    const s = S.ind; const j = iJob(); const a = iPoaRec(); const L = iLead();
    if (a && a.st === 'signed') advance('poa', a.id, 'active', true);
    j.st = 'review'; logRec(j, 'Prepared by ' + MEM[actual(j.who)].s); logRec(j, 'Reviewed by ' + MEM[actual(j.rev)].s + ' and sent to the client for approval');
    const ap = { id: uid('ap'), g: s.g, job: j.id, t: 'Annual return 2026 · ' + G[s.g].n, msg: 'Моля, прегледайте обобщението на декларацията си за 2026 г. и я одобрете, за да я подадем.', att: ['Return summary (PDF)', 'Form 2001 draft (PDF)'], due: s.jan ? '2027-01-25' : '2026-12-10', st: 'sent', h: [] };
    logRec(ap, 'Sent to ' + G[s.g].n + ' · ' + L); RX.appr.unshift(ap);
    notify('ret', 'Your return is ready to approve', 'Check the summary: your income, your reliefs and the result. We file only after you approve.', 'portal-me-return');
    return 'the firm prepared the return and asked you to approve';
  },
  file: () => {
    const s = S.ind; const j = iJob(); const c = iCalc(); const no = s.jan ? '2027-0007' : '2026-0431';
    j.st = 'invoiced'; logRec(j, 'Filed with КЕП · ' + iLead() + '; the NRA receipt went to the client'); logRec(j, 'Invoiced (automatic)'); s.filedAt = iDay();
    I.push({ no, id: no, g: s.g, per: 'Personal tax return 2026', amt: SV.pit.p, iss: iDay(), due: s.jan ? '2027-02-01' : '2026-12-17', st: 'sent', h: [[clock(), 'Created when the return was filed (automatic) and sent']] });
    notify('ret', 'Your return is filed', 'The NRA accepted it. The receipt with the incoming number is in Documents.', 'portal-me-return');
    if (c.due > 0) notify('ret', 'Tax to pay to the NRA', 'You have ' + eur(c.due) + ' to pay by 30 April 2027. The payment details are in Your return.', 'portal-me-return');
    if (c.due < 0) notify('ret', 'A refund is coming', 'The NRA pays ' + eur(-c.due) + ' back after it checks the return.', 'portal-me-return');
    notify('inv', 'Invoice ' + no + ' from Кантора „Пример“', 'Our fee of ' + eur(SV.pit.p) + ' for your 2026 tax return. You can pay by card in the portal.', 'portal-me-return');
    return 'the firm filed the return';
  },
};
ACT.iFirm = k => { if (!IFIRM[k] || !ISIM[k][1]()) return; const t = IFIRM[k](); if (t) say('Demo: ' + t + '. A notification arrived.'); };
Object.assign(CH, {
  iq: (val, arg, el) => {
    const q = S.ind.q; const [k, v] = arg.split('|'); S.ind.err = null;
    if (el.type === 'radio') q[k] = val; else if (v === undefined) q[k] = el.checked; else q[k] = el.checked ? (q[k] || []).filter(x => x !== v).concat(v) : (q[k] || []).filter(x => x !== v);
  },
  isu: (val, arg, el) => { S.ind.su[arg] = el.checked; S.ind.err = null; },
  isign: (val, arg, el) => { S.ind.sign.agree = el.checked; S.ind.err = null; },
  ins: (val, arg, el) => { const [ev, c] = arg.split('|'); if (ev === 'quiet') S.ind.quiet = el.checked; else S.ind.ns[ev][c] = el.checked; return 'keep'; },
});
document.addEventListener('input', e => {
  const t = e.target; const s = S.ind; if (!t || !t.dataset) return;
  if (t.dataset.iq) s.q[t.dataset.iq] = t.value;
  if (t.id === 'isu-name') s.su.name = t.value;
  if (t.id === 'isu-mail') s.su.mail = t.value;
  if (t.id === 'isu-pw') s.su.pw = t.value;
  if (t.id === 'iSignName') s.sign.name = t.value;
});
/* Enter in a single-line field does what the button next to it does. */
const IENTER = { 'isu-name': 'iSignup', 'isu-mail': 'iSignup', 'isu-pw': 'iSignup', iSignName: 'iSign' };
document.addEventListener('keydown', e => {
  const act = e.key === 'Enter' && e.target && IENTER[e.target.id]; if (!act) return;
  const b = document.querySelector('#main [data-act="' + act + '"]'); if (b) { e.preventDefault(); b.click(); }
});
DECISIONS.push(
  ['New in v2', 'A private person signs up alone', 'The firm’s public page creates the account and the enquiry in one step, with no invite. She gets a normal account: a password and a confirmed e-mail, the same sign-in as every other portal contact.', 'portal-me'],
  ['New in v2', 'The questionnaire builds the document list', 'Each answer opens only its follow-ups, and every document on the list says why it is needed and where to get it. Documents that do not exist yet are shown with their date.', 'portal-me-form'],
  ['New in v2', 'The client approves a plain summary before filing', 'Income by source, reliefs and the result in one table; the full return is one click away. Nothing is filed without her approval.', 'portal-me-return'],
  ['New in v2', 'Viber and SMS carry no names and no amounts', 'They can be read on a locked screen, so they say only that something is waiting, with a link. E-mail and the portal carry the detail, and every notification shows how it was sent.', 'portal-me-notifications'],
);
