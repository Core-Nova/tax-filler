/* eslint-disable @typescript-eslint/no-explicit-any -- the services' JSON bodies are read field by field */
import type { Page } from '@playwright/test';

import { APP_ORIGIN_RE, LOGIN_START_URL } from '../env';
import { pinFlags } from '../fixtures';
import { type Account, uiSignIn } from './identity';
import {
  type Firm,
  type Practice,
  documentRequest,
  makeFirm,
  makePractice,
  signProposal,
} from './world';

/**
 * AF53: what the v2 specs share. One firm per project and worker process: its partner, a client group with one person
 * and five companies, a portal contact, the five jobs of the signed proposal and one document request (so the portal
 * Home has a task to do first). Synthetic data only, made through the services' APIs (world.ts).
 */
export const SLOW = 900_000;
export const LOADED = { timeout: 30_000 };

export interface V2World {
  firm: Firm;
  practice: Practice;
  jobs: any[];
}

const worlds = new Map<string, Promise<V2World>>();

/** The firm of this project, made once. */
export function v2World(project: string): Promise<V2World> {
  let made = worlds.get(project);
  if (!made) {
    made = (async () => {
      const firm = await makeFirm();
      const practice = await makePractice(firm);
      const jobs = await signProposal(firm, practice);
      await documentRequest(firm, practice, jobs[0]);
      return { firm, practice, jobs };
    })();
    worlds.set(project, made);
  }
  return made;
}

/**
 * Signs in through the real identity form. With `frame`, the flag `firm.workspace_frame` is pinned on in the browser
 * first (it is off by default), so a wide window shows the AF44 frame: sidebar, top bar, side sheet.
 */
export async function signInAs(page: Page, account: Account, frame = true): Promise<void> {
  if (frame) await pinFlags(page, { 'firm.workspace_frame': true });
  await uiSignIn(page, account, LOGIN_START_URL, APP_ORIGIN_RE);
}
