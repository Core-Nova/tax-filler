/* Walks the individual client's journey in firm-workspace-v2.html and reports what failed.
   Run it in the page: open the demo, then in the console
     await (await import('./v2-build/individual-check.js')).run()
   It needs a freshly loaded page (the journey starts before sign-up). */
const sleep = ms => new Promise(r => setTimeout(r, ms));
const q = s => document.querySelector(s);
const main = () => q('#main');
const text = () => main().textContent;

export async function run() {
  const out = { passed: 0, failed: [], errors: [] };
  const ok = (name, cond) => { if (cond) out.passed++; else out.failed.push(name); };
  const onErr = e => out.errors.push(String(e.message || e.reason || e));
  window.addEventListener('error', onErr); window.addEventListener('unhandledrejection', onErr);
  const go = async h => { location.hash = h; await sleep(40); };
  const click = async sel => { const el = q(sel); if (!el) throw new Error('nothing to click: ' + sel); el.click(); await sleep(40); };
  const type = (sel, v) => { const el = q(sel); if (!el) throw new Error('no field: ' + sel); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
  const grp = () => Object.keys(G).find(g => G[g].n === 'Елена Маринова');
  const st = () => S.ind;
  try {
    /* 1. the public page, before any account */
    await click('#side .demo [data-go="portal-me"]');
    ok('public page: sign-up form', !!q('[data-act="iSignup"]'));
    ok('public page: no client record yet', !grp());
    ok('view switch marks Individual', q('#side .demo [data-go="portal-me"]').getAttribute('aria-pressed') === 'true');
    await click('[data-act="iSignup"]');
    ok('sign-up: terms are required', !!main().querySelector('[role="alert"]') && !st().acct);
    await click('[data-ch="isu"][data-arg="terms"]');
    ok('sign-up: asks for a password', !!q('#isu-pw') && q('#isu-pw').type === 'password');
    type('#isu-pw', 'short'); await click('[data-act="iSignup"]');
    ok('sign-up: a short password is refused', !!main().querySelector('[role="alert"]') && !st().acct && !q('[data-act="iConfirm"]'));
    type('#isu-pw', 'a long demo phrase');
    q('#isu-pw').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await sleep(40);
    ok('sign-up: asks to confirm the e-mail, no account yet', !!q('[data-act="iConfirm"]') && !st().acct && !grp());
    ok('sign-up: the password is not shown again', !document.body.textContent.includes('a long demo phrase'));
    ok('sign-up: no e-mailed code', !/\bcode\b/i.test(text()));
    await click('[data-act="iResend"]');
    ok('sign-up: sending the e-mail again keeps her on the page', !!q('[data-act="iConfirm"]') && !st().acct);
    await click('[data-act="iConfirm"]');
    const g = grp();
    ok('sign-up: account and client record', st().acct && !!g && G[g].st === 'prospect');
    ok('sign-up: the firm sees a self sign-up enquiry', RX.enq.some(e => e.g === g && /sign-up/i.test(e.src)));
    ok('sign-up: lands on Home with a stepper', route() === 'portal-me-home' && !!main().querySelector('.istep'));
    ok('sign-up: a notification arrived', st().ntf.length >= 1);
    ok('sign-up: the firm feed says so', S.feed.some(f => /Елена Маринова/.test(f.t)));

    /* 2. the questionnaire */
    await click('#main .first .btn.pri');
    ok('questionnaire: opens on section 1', /^portal-me-form/.test(route()) && /About you/.test(text()));
    await go('portal-me-form-2');
    const docsBefore = indDocs().length;
    await click('[data-ch="iq"][data-arg="inc|rent"]');
    ok('questionnaire: unticking rent hides its follow-ups', !q('[name="iq-rentTo"]'));
    ok('questionnaire: unticking rent removes its documents', indDocs().length === docsBefore - 2);
    await click('[data-ch="iq"][data-arg="inc|rent"]');
    ok('questionnaire: ticking rent brings them back', !!q('[name="iq-rentTo"]') && indDocs().length === docsBefore);
    await go('portal-me-form-review');
    await click('[data-act="iSendForm"]');
    ok('questionnaire: cannot be sent with required answers missing', !st().qSent && !!main().querySelector('[role="alert"]'));
    await go('portal-me-form-5');
    await click('[data-act="iIdPhoto"]');
    await click('[name="iq-pep"][value="no"]');
    await click('[data-ch="iq"][data-arg="true"]');
    await click('[data-act="iNext"]');
    ok('questionnaire: section 5 leads to the review', route() === 'portal-me-form-review');
    await click('[data-act="iSendForm"]');
    const req = RX.req.find(r => r.g === g);
    ok('questionnaire: sent', st().qSent);
    ok('questionnaire: a document request with one item per document', !!req && req.items === indDocs().length && req.items === 6);
    ok('questionnaire: the enquiry history says so', RX.enq.find(e => e.g === g).h.some(h => /questionnaire/i.test(h[1])));

    /* 3. documents */
    await go('portal-me-docs');
    ok('documents: six rows', main().querySelectorAll('.idoc[data-doc]').length === 6);
    ok('documents: the employer certificate is not available yet', !q('[data-act="iUp"][data-arg="emp"]') && /January/.test(q('.idoc[data-doc="emp"]').textContent));
    await click('[data-act="iUp"][data-arg="rentC"]');
    ok('documents: an upload reaches the firm', RX.up.some(u => u.g === g) && req.got === 1 && req.st === 'partial');
    await click('[data-act="iNone"][data-arg="don"]');
    ok('documents: "I don\'t have this" counts as answered', req.got === 2);
    await click('[data-act="iFirm"][data-arg="reject"]');
    ok('documents: a rejected file must be sent again', req.got === 1 && /again/i.test(q('.idoc[data-doc="rentC"]').textContent));
    ok('documents: the rejection is notified by e-mail', st().ntf[0].ev === 'doc' && st().ntf[0].ch.includes('E-mail'));
    await click('[data-act="iUp"][data-arg="rentC"]');
    for (const id of ['rentP', 'divF', 'kids']) await click(`[data-act="iUp"][data-arg="${id}"]`);
    ok('documents: five of six done, waiting for January', req.got === 5 && req.st === 'partial');

    /* 4. fee and signatures */
    await go('portal-me-fee');
    ok('fee: nothing to sign before the firm sends it', !q('[data-act="iSign"]'));
    await click('[data-act="iFirm"][data-arg="fee"]');
    const p = P.find(x => x.g === g);
    ok('fee: the proposal exists and was opened', !!p && p.st === 'viewed' && !!q('[data-act="iSign"]'));
    await click('[data-act="iSign"]');
    ok('fee: signing needs a name and agreement', p.st !== 'signed' && !!main().querySelector('[role="alert"]'));
    type('#iSignName', 'Елена Маринова');
    await click('[data-ch="isign"]');
    await click('[data-act="iSign"]');
    const job = () => J.find(j => j.g === g || (E[j.e] && E[j.e].g === g));
    ok('fee: signed, and she is an active client', p.st === 'signed' && G[g].st === 'client');
    ok('fee: a personal tax return job exists', !!job() && job().s === 'pit' && job().st === 'waiting');
    ok('fee: the power of attorney waits for her', POA.some(x => E[x.e].g === g && x.st === 'signing'));
    await click('[data-act="iPoa"]');
    ok('fee: power of attorney signed', POA.some(x => E[x.e].g === g && x.st === 'signed'));

    /* 5. January, the last document, the return */
    await go('portal-me-docs');
    await click('[data-act="iFirm"][data-arg="jan"]');
    await click('[data-act="iUp"][data-arg="emp"]');
    ok('documents: complete, and the job starts', req.st === 'complete' && job().st === 'progress');
    await go('portal-me-return');
    ok('return: no approval before the firm asks', !q('[data-act="iApprove"]'));
    await click('[data-act="iFirm"][data-arg="prepare"]');
    const ap = RX.appr.find(a => a.g === g);
    ok('return: sent for approval with a summary', !!ap && ap.st === 'sent' && job().st === 'review' && /Rent/.test(text()) && /€/.test(text()));
    await click('[data-act="iApprove"]');
    ok('return: approved, ready to file', ap.st === 'approved' && job().st === 'ready');
    await click('[data-act="iFirm"][data-arg="file"]');
    const inv = I.find(i => i.g === g);
    ok('return: filed and invoiced', ['filed', 'invoiced'].includes(job().st) && !!inv && inv.st === 'sent');
    ok('return: the receipt and the tax to pay are shown', /receipt/i.test(text()) && !!q('[data-act="iPaidNra"]'));
    await click('[data-act="iPaidNra"]');
    await click('[data-act="iPay"]');
    ok('return: invoice paid', inv.st === 'paid');
    await go('portal-me-home');
    ok('home: nothing left to do', !q('#main .first .btn.pri') && /all done/i.test(text()));

    /* 6. messages and notifications */
    await go('portal-me-messages');
    type('#draft', 'Thank you!');
    await click('[data-act="iSend"]');
    ok('messages: her message is in the firm’s thread', MSGS[g].some(m => m.f === 'c' && m.t === 'Thank you!'));
    await go('portal-me-notifications');
    const n = st().ntf;
    ok('notifications: one per event', n.length >= 9 && main().querySelectorAll('.intf').length === n.length);
    ok('notifications: each says how it was sent', n.every(x => x.ch.length >= 1 && x.ch.includes('In app')));
    await click('.intf[data-ev="ret"] [data-act="iNtf"]');
    const sheet = q('#layer [role="dialog"]');
    ok('notifications: a preview opens', !!sheet && /E-mail/.test(sheet.textContent));
    const vib = [...document.querySelectorAll('#layer .ipv.bubble')].map(x => x.textContent).join(' ');
    ok('notifications: Viber and SMS carry no names or amounts', !/€|Елена|Маринова|\d{2,}/.test(vib.replace(/primer\.danak\.bg\S*/g, '')));
    await click('#layer [data-act="closeLayer"]');
    await go('portal-me-notifications-settings');
    const sms = q('[data-ch="ins"][data-arg="msg|SMS"]');
    sms.click(); await sleep(40);
    ok('notifications: settings switch a channel', st().ns.msg.SMS === true);
    await click('[data-act="iTest"]');
    ok('notifications: the next one uses the new channel', st().ntf[0].ch.includes('SMS'));

    /* 7. the firm side agrees */
    for (const r of ['client-' + g, 'client-' + g + '-documents', 'client-' + g + '-messages', 'client-' + g + '-billing', 'onboarding', 'pipelines', 'documents', 'proposals', 'billing-invoices', 'today', 'clients']) {
      await go(r);
      ok('firm page renders: ' + r, S.view === 'firm' && main().textContent.length > 200);
    }
    await go('client-' + g);
    ok('firm: her client page names her', /Елена Маринова/.test(q('#main h1').textContent));
    await go('portal-home');
    ok('company client view is untouched', S.pp === 'co' && /Мария/.test(text()));
    await go('portal-me');
    ok('back to the individual: still signed in, on Home', S.pp === 'ind' && /Елена/.test(q('#main h1').textContent));
  } catch (e) {
    out.failed.push('stopped: ' + e.message + ' (at ' + route() + ')');
  }
  window.removeEventListener('error', onErr); window.removeEventListener('unhandledrejection', onErr);
  return out;
}

/* A second person on a fresh page: only a salary and a child, so no rent and a refund; she changes an answer after sending. */
export async function runRefund() {
  const out = { passed: 0, failed: [], errors: [] };
  const ok = (name, cond) => { if (cond) out.passed++; else out.failed.push(name); };
  const onErr = e => out.errors.push(String(e.message || e.reason || e));
  window.addEventListener('error', onErr);
  const go = async h => { location.hash = h; await sleep(40); };
  const click = async sel => { const el = q(sel); if (!el) throw new Error('nothing to click: ' + sel); el.click(); await sleep(40); };
  const tick = k => click(`[data-ch="iq"][data-arg="${k}"]`);
  try {
    await click('#side .demo [data-go="portal-me"]');
    await click('[data-ch="isu"][data-arg="terms"]'); await click('[data-act="iSignup"]'); await click('[data-act="iConfirm"]');
    const g = Object.keys(G).find(k => G[k].n === 'Елена Маринова'); const req = () => RX.req.find(r => r.g === g);
    await go('portal-me-form-2'); await tick('inc|rent'); await tick('inc|div');
    await go('portal-me-form-4'); await tick('rel|don');
    await go('portal-me-form-5'); await click('[data-act="iIdPhoto"]'); await click('[name="iq-pep"][value="no"]'); await tick('true');
    await go('portal-me-form-review'); await click('[data-act="iSendForm"]');
    ok('salary and a child: two documents', req().items === 2 && indDocs().map(d => d.id).join() === 'emp,kids');
    await go('portal-me-form'); await click('[data-act="iEditForm"]');
    await go('portal-me-form-2'); await tick('inc|free');
    await go('portal-me-form-review'); await click('[data-act="iSendForm"]');
    ok('a changed answer cannot be sent with its follow-up unanswered', req().items === 2 && !!main().querySelector('[role="alert"]'));
    await go('portal-me-form-2'); await click('[name="iq-freeReg"][value="yes"]');
    await go('portal-me-form-3'); await click('[name="iq-soc"][value="yes"]');
    await go('portal-me-form-review'); await click('[data-act="iSendForm"]');
    ok('a changed answer rebuilds the list', req().items === 4 && req().h.some(h => /rebuilt/.test(h[1])));
    await go('portal-me-form'); await click('[data-act="iEditForm"]'); await go('portal-me-form-2'); await tick('inc|free');
    await go('portal-me-form-review'); await click('[data-act="iSendForm"]');
    ok('and back again', req().items === 2);
    await click('[data-act="iUp"][data-arg="kids"]'); await click('[data-act="iFirm"][data-arg="jan"]'); await click('[data-act="iUp"][data-arg="emp"]');
    ok('documents complete', req().st === 'complete');
    await go('portal-me-fee'); await click('[data-act="iFirm"][data-arg="fee"]');
    const n = q('#iSignName'); n.value = 'Елена Маринова'; n.dispatchEvent(new Event('input', { bubbles: true }));
    await click('[data-ch="isign"]'); await click('[data-act="iSign"]'); await click('[data-act="iPoa"]');
    await go('portal-me-return'); await click('[data-act="iFirm"][data-arg="prepare"]');
    ok('the questionnaire is locked once the return is prepared', (await go('portal-me-form'), !q('[data-act="iEditForm"]')));
    await go('portal-me-return'); await click('[data-act="iApprove"]'); await click('[data-act="iFirm"][data-arg="file"]');
    ok('a refund is shown, with nothing to pay to the NRA', /Refund from the NRA/.test(text()) && !q('[data-act="iPaidNra"]'));
    ok('a refund is notified', S.ind.ntf.some(x => /refund/i.test(x.t)));
    await click('[data-act="iPay"]'); await go('portal-me-home');
    ok('home: all done without an NRA payment', /all done/i.test(text()));
  } catch (e) {
    out.failed.push('stopped: ' + e.message + ' (at ' + route() + ')');
  }
  window.removeEventListener('error', onErr);
  return out;
}
