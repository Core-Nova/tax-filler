import { afterEach, describe, expect, it } from 'vitest';
import { handBackView, partOf } from '../src/services/handBack.js';
import { cookie, firmApp, memberToken, type FirmApp } from './firmHarness.js';

let ctx: FirmApp;
afterEach(async () => ctx?.app.close());

const COVER = '6b7c8d9e-0f1a-4b2c-8d3e-4f5a6b7c8d9e';
const TASK = '7c8d9e0f-1a2b-4c3d-9e4f-5a6b7c8d9e0f';
const ITEM = '8d9e0f1a-2b3c-4d4e-8f5a-6b7c8d9e0f1a';
const THREAD = '9e0f1a2b-3c4d-4e5f-9a6b-7c8d9e0f1a2b';

const workPart = {
  from: '2026-12-01',
  to: '2026-12-08',
  coverId: COVER,
  taskIds: [TASK],
  tasksDone: 2,
  tasksOpen: 1,
};
const talkPart = {
  from: '2026-12-01',
  to: '2026-12-08',
  coverId: COVER,
  triageItemIds: [ITEM],
  threadIds: [THREAD],
  itemsDone: 0,
  itemsOpen: 1,
};

describe('hand-back summary (AF05)', () => {
  it('joins the tasks and the inbox the cover took, with the caller token to each service', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['work GET /v1/hand-back'] = { status: 200, body: { summary: workPart } };
    ctx.upstream.answers['conversation GET /v1/hand-back'] = {
      status: 200,
      body: { summary: talkPart },
    };
    const res = await ctx.app.inject({
      url: '/api/firm/v1/hand-back',
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      summary: {
        from: '2026-12-01',
        to: '2026-12-08',
        coverId: COVER,
        taskIds: [TASK],
        tasksDone: 2,
        tasksOpen: 1,
        triageItemIds: [ITEM],
        threadIds: [THREAD],
        itemsDone: 0,
        itemsOpen: 1,
      },
      partial: [],
    });
    expect(ctx.upstream.seen.map((s) => `${s.service} ${s.token === memberToken}`).sort()).toEqual([
      'conversation true',
      'work true',
    ]);
  });

  it('shows what one service has when the other does not answer, and nothing when none has a summary', async () => {
    ctx = await firmApp();
    ctx.upstream.answers['work GET /v1/hand-back'] = { status: 200, body: { summary: workPart } };
    ctx.upstream.answers['conversation GET /v1/hand-back'] = 'throw';
    const partial = await ctx.app.inject({ url: '/api/firm/v1/hand-back', headers: { cookie } });
    expect(partial.json().partial).toEqual(['conversation']);
    expect(partial.json().summary.taskIds).toEqual([TASK]);
    expect(partial.json().summary.itemsOpen).toBe(0);

    ctx.upstream.answers['work GET /v1/hand-back'] = { status: 200, body: { summary: null } };
    ctx.upstream.answers['conversation GET /v1/hand-back'] = { status: 404, body: {} };
    const none = await ctx.app.inject({ url: '/api/firm/v1/hand-back', headers: { cookie } });
    expect(none.json()).toEqual({ summary: null, partial: [] });
  });

  it('reads only what a service may send: ids as text, counts as whole numbers', () => {
    expect(partOf(500, {})).toBeUndefined();
    expect(partOf(404, {})).toBeNull();
    expect(partOf(200, 'x')).toBeUndefined();
    const view = handBackView(
      { ...workPart, taskIds: [TASK, 5], tasksDone: -1, tasksOpen: 1.5 },
      null,
    );
    expect(view.summary?.taskIds).toEqual([TASK]);
    expect(view.summary?.tasksDone).toBe(0);
    expect(view.summary?.tasksOpen).toBe(0);
  });
});
