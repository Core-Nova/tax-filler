// @vitest-environment jsdom
import { render, screen as dom, waitFor } from '@testing-library/react';
import { useEffect, useLayoutEffect, useState } from 'react';
import { expect, it, vi } from 'vitest';

/** Longer than the 5 ms React works before it lets other work run: the effects then come in a later turn. */
const SLOW_MS = 8;

function burn(ms: number): void {
  const start = performance.now();
  while (performance.now() - start < ms);
}

/** Holds the thread once `waitFor` has set the timer it returns on, so that timer is due before the effects are. */
async function holdAfterWaitFor(): Promise<void> {
  for (let turn = 0; turn < 50; turn += 1) await Promise.resolve();
  burn(3);
}

/** Shows its text in a slow render and reports when the effects of that render have run. */
function Late({ onEffects }: Readonly<{ onEffects: () => void }>) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    void Promise.resolve().then(() => {
      setShown(true);
    });
  }, []);
  useLayoutEffect(() => {
    if (!shown) return;
    burn(SLOW_MS);
    void holdAfterWaitFor();
  }, [shown]);
  useEffect(() => {
    if (shown) onEffects();
  }, [shown, onEffects]);
  return shown ? <span data-testid="late" /> : null;
}

/**
 * A button takes over `disabled` in an effect, so a click between the render and its effects was dropped and the test
 * waited in vain for what the click does (test/setup.ts).
 */
it('waitFor returns after the effects of the render it waited for', async () => {
  const ran = vi.fn();
  for (let round = 0; round < 10; round += 1) {
    ran.mockClear();
    const view = render(<Late onEffects={ran} />);
    await waitFor(() => dom.getByTestId('late'));
    expect(ran).toHaveBeenCalledOnce();
    view.unmount();
  }
});
