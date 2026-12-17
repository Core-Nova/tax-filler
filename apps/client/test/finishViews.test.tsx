import { describe, expect, it } from 'vitest';
import { DetailsView } from '../src/features/finish/components/DetailsView';
import { FinishView } from '../src/features/finish/components/FinishView';
import { PreparedView } from '../src/features/finish/components/PreparedView';
import { ReviewView, type ReviewViewProps } from '../src/features/finish/components/ReviewView';
import { loadForm } from '../src/features/finish/model/details';
import type { MissingItem, Review } from '../src/features/finish/model/types';
import { CASE, reviewOf } from './finishFixtures';
import { count, html } from './render';

const noop = () => undefined;
const text = (bg: string) => ({ bg, en: bg });

const card = {
  id: 'income.EMPLOYMENT',
  title: { bg: 'Трудов доход', en: 'Employment income' },
  lines: [
    {
      code: 'income.inc-1',
      label: { bg: 'Работодател', en: 'Employer' },
      value: '18000.00',
      edit: { screen: 'documents', key: 'sb_45_1' },
    },
    { code: 'tax.due', label: { bg: 'Данък', en: 'Tax' }, value: '1234.50', edit: null },
  ],
} as const;

function reviewProps(review: Review, over: Partial<ReviewViewProps> = {}): ReviewViewProps {
  return {
    review,
    ticked: [],
    busy: false,
    onToggle: noop,
    onEdit: noop,
    onPrepare: noop,
    onFinish: noop,
    onOpenPrepared: noop,
    onHome: noop,
    ...over,
  };
}

/** The opening tag of the element with this test id, so attributes of that element can be checked. */
function tagOf(markup: string, testId: string): string {
  const at = markup.indexOf(`data-testid="${testId}"`);
  const start = markup.lastIndexOf('<', at);
  return markup.slice(start, markup.indexOf('>', at) + 1);
}

describe('details view', () => {
  const base = loadForm({ case: CASE, stored: { details: {} }, suggested: null }).form;
  const props = {
    form: base,
    errors: {},
    prefilled: false,
    reveal: 'hidden' as const,
    saving: false,
    focus: null,
    onChange: noop,
    onToggleReveal: noop,
    onSave: noop,
    residence: null,
    onResidence: noop,
    kids: null,
    relief: null,
  };

  it('has the title, every field with its label, and the account hint', () => {
    const out = html(<DetailsView {...props} />);
    expect(out).toContain('Твоите данни');
    for (const field of [
      'firstName',
      'middleName',
      'lastName',
      'egn',
      'address',
      'phone',
      'email',
      'iban',
    ]) {
      expect(out).toContain(`data-testid="details-${field}"`);
    }
    expect(out).toContain('ЕГН или ЛНЧ');
    expect(out).toContain('Постоянен адрес');
    expect(out).toContain('Сметката трябва да е на твое име.');
    expect(out).not.toContain('details-prefilled');
  });

  it('shows the prefilled note and the values it was given', () => {
    const out = html(
      <DetailsView {...props} prefilled form={{ ...base, firstName: 'Тест', iban: 'BG00TEST' }} />,
    );
    expect(out).toContain('data-testid="details-prefilled"');
    expect(out).toContain('Попълнено от документите ти. Провери го.');
    expect(out).toContain('value="Тест"');
  });

  it('marks each wrong field with its message, and only that field', () => {
    const out = html(
      <DetailsView {...props} errors={{ egn: 'invalid_egn', iban: 'iban_not_bulgarian' }} />,
    );
    expect(count(out, 'data-testid="field-error"')).toBe(2);
    expect(out).toContain('Провери номера');
    expect(out).toContain('българска');
  });

  it('offers the eye only when it can work, and names what it does', () => {
    expect(html(<DetailsView {...props} />)).not.toContain('details-reveal');
    expect(html(<DetailsView {...props} reveal="show" />)).toContain('Покажи номера');
    expect(html(<DetailsView {...props} reveal="hide" />)).toContain('Скрий номера');
  });

  it('focuses the field a fix-it card named, and shows a banner', () => {
    const out = html(<DetailsView {...props} focus="iban" banner="Данните са променени отвън." />);
    expect(tagOf(out, 'details-iban')).toContain('autofocus');
    expect(tagOf(out, 'details-address')).not.toContain('autofocus');
    expect(out).toContain('data-testid="details-banner"');
  });
});

describe('to finish view', () => {
  const items: MissingItem[] = [
    {
      kind: 'QUESTION',
      key: 'R3',
      reason: text('Кажи за наема'),
      target: { screen: 'interview', key: 'R3' },
    },
    {
      kind: 'DOCUMENT',
      key: 'sb_45_1',
      reason: text('Нужна е служебна бележка'),
      target: { screen: 'documents', key: 'sb_45_1' },
    },
    {
      kind: 'DETAIL',
      key: 'iban',
      reason: text('Липсва сметка'),
      target: { screen: 'details', key: 'iban' },
    },
  ];

  it('draws one card per missing thing, with its kind and the reason from the server', () => {
    const out = html(<FinishView items={items} onOpen={noop} onReview={noop} onHome={noop} />);
    expect(out).toContain('Остава да довършиш');
    expect(out).toContain('data-testid="fixit-QUESTION-R3"');
    expect(out).toContain('data-testid="fixit-DOCUMENT-sb_45_1"');
    expect(out).toContain('data-testid="fixit-DETAIL-iban"');
    expect(out).toContain('Липсва отговор');
    expect(out).toContain('Липсва документ');
    expect(out).toContain('Нужна е служебна бележка');
    expect(out).not.toContain('finish-review');
  });

  it('with nothing missing says so and goes on to the review', () => {
    const out = html(<FinishView items={[]} onOpen={noop} onReview={noop} onHome={noop} />);
    expect(out).toContain('Всичко е попълнено.');
    expect(out).toContain('data-testid="finish-review"');
  });
});

describe('review view: history link', () => {
  it('links to the history of changes only when the screen offers it (PV19)', () => {
    const withLink = html(<ReviewView {...reviewProps(reviewOf(), { onHistory: noop })} />);
    expect(tagOf(withLink, 'review-history')).toBeTruthy();
    expect(withLink).toContain('История на промените');
    expect(html(<ReviewView {...reviewProps(reviewOf())} />)).not.toContain(
      'data-testid="review-history"',
    );
  });
});

describe('review view', () => {
  it('shows the amount in euro with the words for a refund', () => {
    const out = html(<ReviewView {...reviewProps(reviewOf({ warnings: [] }))} />);
    expect(tagOf(out, 'review-result')).toBeTruthy();
    expect(out).toContain('412,50 €');
    expect(out).toContain('за възстановяване');
  });

  it('shows lev for a levs year, an amount to pay, and the zero sentence', () => {
    const bgn = reviewOf({
      case: { ...CASE, currency: 'BGN' },
      result: { kind: 'pay', amount: '1234.50', discount: { eligible: false, amount: '0.00' } },
      warnings: [],
    });
    const out = html(<ReviewView {...reviewProps(bgn)} />);
    expect(out).toContain('1 234,50 лв.');
    expect(out).toContain('за доплащане');
    const zero = reviewOf({
      result: { kind: 'zero', amount: '0.00', discount: { eligible: false, amount: '0.00' } },
      warnings: [],
    });
    const zeroOut = html(<ReviewView {...reviewProps(zero)} />);
    expect(zeroOut).toContain('Няма данък за доплащане или възстановяване');
    expect(zeroOut).not.toContain('review-result-amount');
  });

  it('draws the cards with their lines and Change links only where there is a place to fix', () => {
    const out = html(
      <ReviewView {...reviewProps(reviewOf({ warnings: [], cards: [card as never] }))} />,
    );
    expect(out).toContain('data-testid="card-income.EMPLOYMENT"');
    expect(out).toContain('18 000,00 €');
    expect(out).toContain('data-testid="edit-income.inc-1"');
    expect(out).toContain('Промени');
    expect(out).not.toContain('data-testid="edit-tax.due"');
  });

  it('gives each warning a checkbox that announces its state, and gates the button on them', () => {
    const none = html(<ReviewView {...reviewProps(reviewOf())} />);
    expect(count(none, 'role="checkbox"')).toBe(2);
    expect(tagOf(none, 'ack-w1')).toContain('aria-checked="false"');
    expect(tagOf(none, 'review-prepare')).toContain('aria-disabled="true"');
    expect(none).toContain('Видях това');

    const one = html(<ReviewView {...reviewProps(reviewOf(), { ticked: ['w1'] })} />);
    expect(tagOf(one, 'ack-w1')).toContain('aria-checked="true"');
    expect(tagOf(one, 'ack-w2')).toContain('aria-checked="false"');
    expect(tagOf(one, 'review-prepare')).toContain('aria-disabled="true"');

    const all = html(<ReviewView {...reviewProps(reviewOf(), { ticked: ['w1', 'w2'] })} />);
    expect(tagOf(all, 'review-prepare')).not.toContain('aria-disabled="true"');
    expect(all).toContain('Подготви декларацията');
  });

  it('keeps the button off when the server says the return cannot be prepared', () => {
    const out = html(
      <ReviewView {...reviewProps(reviewOf({ canPrepare: false, warnings: [] }))} />,
    );
    expect(tagOf(out, 'review-prepare')).toContain('aria-disabled="true"');
  });

  it('shows an error as blocking with its Change link and no checkbox', () => {
    const review = reviewOf({
      canPrepare: false,
      warnings: [
        {
          code: 'abroad_needs_accountant',
          severity: 'ERROR',
          text: text('Нужен е счетоводител'),
          ackRequired: false,
          blocking: true,
          edit: { screen: 'interview', key: 'A1' },
        },
      ],
    });
    const out = html(<ReviewView {...reviewProps(review)} />);
    expect(out).toContain('data-testid="blocking-abroad_needs_accountant"');
    expect(out).toContain('data-testid="edit-warning-abroad_needs_accountant"');
    expect(out).not.toContain('role="checkbox"');
  });

  it('shows the not-legal-advice line only when something is still being checked', () => {
    const plain = html(<ReviewView {...reviewProps(reviewOf({ warnings: [] }))} />);
    expect(plain).not.toContain('review-verify');
    const verify = html(
      <ReviewView {...reviewProps(reviewOf({ warnings: [], verify: ['rate.final'] }))} />,
    );
    expect(verify).toContain('data-testid="review-verify"');
    expect(verify).toContain('Това не е правен съвет. Някои стойности още се проверяват.');
  });

  it('points to what is missing and to a version that is already prepared', () => {
    const prep = { id: 'p1', caseId: 'c1', caseVersion: 4, createdAt: '2026-11-17T10:00:00Z' };
    const out = html(
      <ReviewView
        {...reviewProps(
          reviewOf({ warnings: [], missingCount: 2, canPrepare: false, preparation: prep }),
        )}
      />,
    );
    expect(out).toContain('data-testid="review-missing"');
    expect(out).toContain('data-testid="review-prepared"');
    expect(html(<ReviewView {...reviewProps(reviewOf({ warnings: [] }))} />)).not.toContain(
      'review-prepared',
    );
  });

  it('shows why the last prepare did not work', () => {
    const out = html(<ReviewView {...reviewProps(reviewOf(), { error: 'Не успяхме.' })} />);
    expect(out).toContain('data-testid="review-error"');
  });
});

describe('prepared view', () => {
  it('says the return is prepared and not filed, with both PDF buttons on the web', () => {
    const out = html(<PreparedView canOpenPdf onView={noop} onDownload={noop} onHome={noop} />);
    expect(out).toContain('Декларацията ти е подготвена');
    expect(out).toContain('Тя не е подадена в НАП.');
    expect(out).toContain('Виж PDF файла');
    expect(out).toContain('Изтегли PDF файла');
    expect(out).not.toContain('prepared-native-note');
  });

  it('on a phone shows the note instead of buttons that could not work', () => {
    const out = html(
      <PreparedView canOpenPdf={false} onView={noop} onDownload={noop} onHome={noop} />,
    );
    expect(out).toContain('data-testid="prepared-native-note"');
    expect(out).not.toContain('prepared-view');
    expect(out).toContain('Тя не е подадена в НАП.');
  });
});

function desktop(review: Review, over: Partial<ReviewViewProps> = {}): string {
  return html(<ReviewView {...reviewProps(review, { width: 1280, ...over })} />);
}

function at(out: string, id: string): number {
  return out.indexOf(`data-testid="${id}"`);
}

describe('review view on desktop (M11)', () => {
  it('shows two columns at desktop width: cards left, warnings and status right', () => {
    const out = desktop(reviewOf({ verify: [], cards: [card as never] }));
    expect(out).toContain('data-testid="review-desktop"');
    const cards = at(out, 'review-col-cards');
    const warnings = at(out, 'review-col-warnings');
    expect(cards).toBeGreaterThan(-1);
    expect(warnings).toBeGreaterThan(cards);
    expect(at(out, 'warning-w1')).toBeGreaterThan(warnings);
    expect(at(out, 'card-income.EMPLOYMENT')).toBeGreaterThan(cards);
    expect(at(out, 'card-income.EMPLOYMENT')).toBeLessThan(warnings);
  });

  it('keeps the result, the not-advice line and the button in the band, button last', () => {
    const out = desktop(reviewOf({ verify: ['rate.final'] }));
    const band = at(out, 'review-band');
    expect(at(out, 'review-result')).toBeGreaterThan(band);
    expect(at(out, 'review-verify')).toBeGreaterThan(band);
    expect(at(out, 'review-verify')).toBeLessThan(at(out, 'review-col-cards'));
    expect(at(out, 'review-band-button')).toBeGreaterThan(at(out, 'review-col-warnings'));
    expect(at(out, 'review-prepare')).toBeGreaterThan(at(out, 'warning-w1'));
    expect(out).toContain('Подготви декларацията');
  });

  it('announces the acknowledgement state and gates the button as on the phone', () => {
    const none = desktop(reviewOf());
    expect(tagOf(none, 'ack-w1')).toContain('aria-checked="false"');
    const one = desktop(reviewOf(), { ticked: ['w1'] });
    expect(tagOf(one, 'ack-w1')).toContain('aria-checked="true"');
    expect(tagOf(none, 'review-prepare')).toContain('disabled');
  });

  it('leaves the phone layout unchanged below the desktop breakpoint', () => {
    for (const width of [375, 800, 1023]) {
      const out = html(<ReviewView {...reviewProps(reviewOf(), { width })} />);
      expect(out).not.toContain('review-desktop');
      expect(out).not.toContain('review-col-cards');
      expect(out).toContain('data-testid="review-prepare"');
    }
  });
});

describe('review: not included in this return', () => {
  const item = {
    outcomeKey: 'abroad_pension',
    reason: 'handoff',
    title: { bg: 'Пенсия от чужбина', en: 'Pension from abroad' },
    edit: { screen: 'interview', key: 'S6' },
  } as const;

  it('lists a handoff as not included, with Change my answer for its deciding question', () => {
    const out = html(<ReviewView {...reviewProps(reviewOf({ notIncluded: [item] }))} />);
    expect(out).toContain('Не е включено в тази декларация');
    expect(out).toContain('data-testid="not-included-abroad_pension"');
    expect(out).toContain('Пенсия от чужбина');
    expect(out).toContain('data-testid="edit-not-included-abroad_pension"');
  });

  it('shows a generic line without a title and no change link without a target', () => {
    const bare = { ...item, title: null, edit: null };
    const out = html(<ReviewView {...reviewProps(reviewOf({ notIncluded: [bare] }))} />);
    expect(out).toContain('Тази част иска счетоводител');
    expect(out).not.toContain('edit-not-included');
  });

  it('shows nothing when the list is empty or an older BFF sends none', () => {
    expect(html(<ReviewView {...reviewProps(reviewOf({ notIncluded: [] }))} />)).not.toContain(
      'Не е включено',
    );
    expect(html(<ReviewView {...reviewProps(reviewOf())} />)).not.toContain('Не е включено');
  });
});

describe('review view, client approval', () => {
  it('offers Approve instead of Prepare while the return waits for the client (PV11)', () => {
    const waiting = reviewOf({
      case: { ...CASE, status: 'awaiting_client_approval' },
      warnings: [],
      canPrepare: false,
    });
    const out = html(<ReviewView {...reviewProps(waiting, { onApprove: noop })} />);
    expect(out).toContain('data-testid="review-approve"');
    expect(out).not.toContain('data-testid="review-prepare"');
    expect(out).toContain('Одобрявам декларацията');
    const desktop = html(
      <ReviewView {...reviewProps(waiting, { onApprove: noop, width: 1400 })} />,
    );
    expect(desktop).toContain('data-testid="review-approve"');
    // another status, or no approve handler: the prepare button as before
    const ready = html(<ReviewView {...reviewProps(reviewOf(), { onApprove: noop })} />);
    expect(ready).not.toContain('data-testid="review-approve"');
    const noHandler = html(<ReviewView {...reviewProps(waiting)} />);
    expect(noHandler).toContain('data-testid="review-prepare"');
  });
});
