import { test, expect } from '@playwright/test';
import { unlink } from 'node:fs/promises';

test.afterAll(async () => { if (process.env.DATA_FILE) await unlink(process.env.DATA_FILE).catch(() => {}); });
test('register players, select cards, redraw teams and record winner', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/');
  await page.getByLabel('아이디', { exact: true }).fill('admin');
  await page.getByLabel('비밀번호', { exact: true }).fill('1234567');
  await page.getByRole('button', { name: '로그인 →' }).click();
  await page.getByRole('button', { name: '오늘 매치데이 만들기' }).click();
  await page.locator('header').getByRole('button', { name: '선수 편집' }).click();
  for (const name of ['김민수', '이준호', '박지훈', '최현우', '추가선수']) {
    await page.getByLabel('선수 이름').fill(name);
    await page.getByRole('button', { name: '선수 추가' }).click();
    await expect(page.getByLabel('선수 이름')).toHaveValue('');
  }
  await page.getByRole('button', { name: '이전 화면으로' }).click();
  for (const name of ['김민수', '이준호', '박지훈', '최현우']) {
    await page.locator('.roster-grid').getByRole('button', { name }).click();
  }
  await expect(page.locator('textarea')).toHaveCount(0);
  await page.getByRole('button', { name: '참여 명단 저장' }).click();
  await page.getByRole('button', { name: '랜덤 매치 생성', exact: false }).click();
  await expect(page.locator('.teams .player-pill')).toHaveCount(4);
  const first = await page.locator('.team-A .player-pill').allTextContents();
  await page.getByRole('button', { name: '랜덤 매치 생성' }).click();
  await expect.poll(async () => (await page.locator('.team-A .player-pill').allTextContents()).sort().join(',')).not.toBe(first.sort().join(','));
  await expect(page.locator('.match-card')).toHaveCount(0);
  const teamA = await page.locator('.team-A .player-pill').allTextContents();
  await page.reload();
  await page.locator('.day-card').click();
  expect(await page.locator('.team-A .player-pill').allTextContents()).toEqual(teamA);
  await page.locator('.team-A').getByRole('button', { name: '승리', exact: true }).click();
  await expect(page.locator('.match-card')).toHaveCount(1);
  await expect(page.locator('.teams')).toHaveCount(0);
  await page.getByRole('button', { name: '명단 편집', exact: true }).click();
  await page.locator('.roster-grid').getByRole('button', { name: '김민수' }).click();
  await page.getByRole('button', { name: '참여 명단 저장' }).click();
  await page.getByRole('button', { name: '랜덤 매치 생성', exact: false }).click();
  await expect(page.locator('.teams .player-pill')).toHaveCount(3);
  const draftNames = await page.locator('.teams .player-pill').allTextContents();
  const recordNames = await page.locator('.match-card .record-players').allTextContents();
  await page.locator('.match-card').getByRole('button', { name: '되돌리기' }).click();
  await expect(page.locator('.match-card').getByRole('button', { name: '승리', exact: true })).toHaveCount(2);
  await expect(page.locator('.match-card .result-tag')).toHaveCount(0);
  expect(await page.locator('.teams .player-pill').allTextContents()).toEqual(draftNames);
  await page.reload();
  await page.locator('.day-card').click();
  await expect(page.locator('.match-card').getByRole('button', { name: '승리', exact: true })).toHaveCount(2);
  expect(await page.locator('.match-card .record-players').allTextContents()).toEqual(recordNames);
  await page.locator('.match-card .history-team-B').getByRole('button', { name: '승리', exact: true }).click();
  await expect(page.locator('.match-card')).toHaveCount(1);
  await expect(page.locator('.match-card .history-team-B .win')).toHaveText('승');
  await expect(page.locator('.match-card')).not.toContainText('A팀');
  await expect(page.locator('.match-card')).not.toContainText('B팀');
  expect(await page.locator('.teams .player-pill').allTextContents()).toEqual(draftNames);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/matchday-mobile.png', fullPage: true });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({ path: 'test-results/matchday-desktop.png', fullPage: true });
  expect(errors).toEqual([]);
});

test('three and four teams get all pairwise games with independent results', async ({ page }) => {
  await page.request.post('/api/login', { data: { username: 'admin', password: '1234567' } });
  const players = Array.from({ length: 15 }, (_, i) => `선수${i + 1}`);
  for (const name of players) expect((await page.request.post('/api/players', { data: { name } })).ok()).toBe(true);
  const day = await (await page.request.post('/api/matchdays')).json();
  for (const [count, gameCount] of [[11, 3], [14, 3], [15, 6]] as const) {
    await page.request.put(`/api/matchdays/${day.id}/players`, { data: { players: players.slice(0, count) } });
    await page.goto('/');
    await page.locator('.day-card').click();
    await page.getByRole('button', { name: '랜덤 매치 생성', exact: false }).click();
    await expect(page.locator('.round-match')).toHaveCount(gameCount);
    const previousCount = await page.locator('.match-card').count();
    await page.locator('.round-match').first().locator('.team-A').getByRole('button', { name: '승리', exact: true }).click();
    await expect(page.locator('.round-match').first().getByRole('button', { name: '승리', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: '랜덤 매치 생성' })).toBeDisabled();
    await page.reload();
    await page.locator('.day-card').click();
    await expect(page.locator('.round-match')).toHaveCount(gameCount);
    await expect(page.locator('.round-progress')).toContainText(`${gameCount}경기 중 1경기`);
    for (let i = 1; i < gameCount; i++) {
      await page.locator('.round-match').nth(i).locator('.team-B').getByRole('button', { name: '승리', exact: true }).click();
      await expect(page.locator('.match-card')).toHaveCount(previousCount + i + 1);
    }
    await expect(page.locator('.round-match')).toHaveCount(0);
    await page.locator('.match-card').last().getByRole('button', { name: '되돌리기' }).click();
    await expect(page.locator('.match-card').last().getByRole('button', { name: '승리', exact: true })).toHaveCount(2);
    await page.locator('.match-card').last().locator('.history-team-A').getByRole('button', { name: '승리', exact: true }).click();
    await expect(page.locator('.match-card').last().locator('.history-team-A .win')).toHaveText('승');
  }
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('delete a player, cancel deletion and retain historical match names', async ({ page }) => {
  await page.request.post('/api/login', { data: { username: 'admin', password: '1234567' } });
  const day = await (await page.request.post('/api/matchdays')).json();
  await page.request.post(`/api/matchdays/${day.id}/draft`);
  await page.goto('/');
  await page.locator('.day-card').click();
  await page.locator('header').getByRole('button', { name: '선수 편집' }).click();
  await expect(page.getByRole('heading', { name: '선수 편집', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '선수1 삭제', exact: true }).click();
  await page.getByRole('button', { name: '취소', exact: true }).click();
  await expect(page.getByRole('button', { name: '선수1 삭제', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '선수1 삭제', exact: true }).click();
  await page.getByRole('button', { name: '삭제 확인', exact: true }).click();
  await expect(page.getByRole('button', { name: '선수1 삭제', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '이전 화면으로' }).click();
  await expect(page.locator('.teams')).toHaveCount(0);
  await expect(page.locator('.match-card .record-players').getByText('선수1', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: '명단 편집', exact: true }).click();
  await expect(page.locator('.roster-grid').getByRole('button', { name: /선수1\s/ })).toHaveCount(0);
  await page.reload();
  await page.locator('header').getByRole('button', { name: '선수 편집' }).click();
  await expect(page.getByRole('button', { name: '선수1 삭제', exact: true })).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('manual team selection, cancel, persistence and result entry', async ({ page }) => {
  await page.request.post('/api/login', { data: { username: 'admin', password: '1234567' } });
  const players = ['직접선택1', '직접선택2', '직접선택3', '직접선택4'];
  for (const name of players) await page.request.post('/api/players', { data: { name } });
  const day = await (await page.request.post('/api/matchdays')).json();
  await page.request.put(`/api/matchdays/${day.id}/players`, { data: { players } });
  await page.goto('/');
  await page.locator('.day-card').click();
  await page.getByRole('button', { name: '랜덤 매치 생성' }).click();
  const before = await page.locator('.round-match .player-pill').allTextContents();
  await page.getByRole('button', { name: '수동 매치 생성' }).click();
  await page.locator('.manual-editor').getByRole('button', { name: '취소', exact: true }).click();
  expect(await page.locator('.round-match .player-pill').allTextContents()).toEqual(before);
  await page.getByRole('button', { name: '수동 매치 생성' }).click();
  await expect(page.getByRole('button', { name: '편성 완료' })).toBeDisabled();
  for (const name of players.slice(0, 2)) await page.locator('.manual-group').nth(0).getByRole('button', { name, exact: true }).click();
  await expect(page.locator('.manual-group').nth(1).getByRole('button', { name: players[0], exact: true })).toBeDisabled();
  for (const name of players.slice(2)) await page.locator('.manual-group').nth(1).getByRole('button', { name, exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/manual-mobile.png', fullPage: true });
  await page.getByRole('button', { name: '편성 완료' }).click();
  await expect(page.locator('.manual-editor')).toHaveCount(0);
  expect(await page.locator('.team-A .player-pill').allTextContents()).toEqual(players.slice(0, 2));
  await page.reload();
  await page.locator('.day-card').click();
  expect(await page.locator('.team-B .player-pill').allTextContents()).toEqual(players.slice(2));
  await page.locator('.team-B').getByRole('button', { name: '승리', exact: true }).click();
  await expect(page.locator('.match-card').last().locator('.match-team').first()).toContainText(players[2]);
});
