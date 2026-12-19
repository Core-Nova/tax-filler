import { describe, expect, it } from 'vitest';
import { todayBlocks } from '../src/features/firm/model/today';
import { screen } from './firmFixtures';

const MEETING = '5d3c1b7e-2a4f-4c8d-9e6b-0f1a2b3c4d5e';

function meetings(items: Record<string, unknown>[], partial?: string[]) {
  return screen([{ key: 'meetings', count: items.length, items }], partial);
}

describe('today model: meetings', () => {
  it('adds the meetings block after my work, with the label of the status', () => {
    const blocks = todayBlocks(
      meetings([
        {
          meetingId: MEETING,
          clientId: 'c1',
          start: '2026-12-19T07:00:00Z',
          end: '2026-12-19T07:30:00Z',
          status: 'scheduled',
          statusLabel: 'Scheduled',
        },
        { meetingId: 'm2', start: '2026-12-19T09:00:00Z', status: 'accepted' },
        { start: '2026-12-19T09:00:00Z', status: 'done' },
      ]),
    );
    expect(blocks.map((b) => b.key)).toEqual([
      'my-work',
      'meetings',
      'waiting-for-review',
      'risk',
      'my-time',
    ]);
    expect(blocks[1]?.meetings).toEqual([
      {
        id: MEETING,
        clientId: 'c1',
        start: '2026-12-19T07:00:00Z',
        end: '2026-12-19T07:30:00Z',
        status: 'Scheduled',
      },
      { id: 'm2', start: '2026-12-19T09:00:00Z', status: 'accepted' },
    ]);
  });

  it('keeps the block when the meetings failed, and leaves it out when the BFF sent none', () => {
    const failed = todayBlocks(screen([], ['meetings']));
    expect(failed[1]).toMatchObject({ key: 'meetings', partial: true, meetings: [] });
    expect(todayBlocks(screen([])).some((b) => b.key === 'meetings')).toBe(false);
  });
});
