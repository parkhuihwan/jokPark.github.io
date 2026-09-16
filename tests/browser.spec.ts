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
  await page.locator('header').getByRole('button', { name: '선수 등록' }).click();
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
  await page.getByRole('button', { name: '매치 생성', exact: false }).click();
  await expect(page.locator('.teams .player-pill')).toHaveCount(4);
  const first = await page.locator('.team-A .player-pill').allTextContents();
  await page.getByRole('button', { name: '매치 다시 생성' }).click();
  await expect.poll(async () => (await page.locator('.team-A .player-pill').allTextContents()).sort().join(',')).not.toBe(first.sort().join(','));
  await expect(page.locator('.match-card')).toHaveCount(0);
  const teamA = await page.locator('.team-A .player-pill').allTextContents();
  await page.reload();
  await page.locator('.day-card').click();
  expect(await page.locator('.team-A .player-pill').allTextContents()).toEqual(teamA);
  await page.getByRole('button', { name: 'A팀 승리 · 결과 기록' }).click();
  await expect(page.locator('.match-card')).toHaveCount(1);
  await expect(page.locator('.teams')).toHaveCount(0);
  await page.getByRole('button', { name: '명단 편집', exact: true }).click();
  await page.locator('.roster-grid').getByRole('button', { name: '김민수' }).click();
  await page.getByRole('button', { name: '참여 명단 저장' }).click();
  await page.getByRole('button', { name: '매치 생성', exact: false }).click();
  await expect(page.locator('.teams .player-pill')).toHaveCount(3);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/matchday-mobile.png', fullPage: true });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({ path: 'test-results/matchday-desktop.png', fullPage: true });
  expect(errors).toEqual([]);
});

test('three and four teams show all players and record C/D winners', async ({ page }) => {
  await page.request.post('/api/login', { data: { username: 'admin', password: '1234567' } });
  const players = Array.from({ length: 15 }, (_, i) => `선수${i + 1}`);
  for (const name of players) expect((await page.request.post('/api/players', { data: { name } })).ok()).toBe(true);
  const day = await (await page.request.post('/api/matchdays')).json();
  for (const [count, winner, sizes] of [[11, 'C', [4, 4, 3]], [14, 'C', [5, 5, 4]], [15, 'D', [4, 4, 4, 3]]] as const) {
    await page.request.put(`/api/matchdays/${day.id}/players`, { data: { players: players.slice(0, count) } });
    await page.goto('/');
    await page.locator('.day-card').click();
    await page.getByRole('button', { name: '매치 생성', exact: false }).click();
    await expect(page.locator('.teams .team')).toHaveCount(sizes.length);
    await expect(page.locator('.teams .player-pill')).toHaveCount(count);
    for (let i = 0; i < sizes.length; i++) await expect(page.locator('.teams .team').nth(i).locator('.player-pill')).toHaveCount(sizes[i]);
    await page.getByRole('button', { name: `${winner}팀 승리 · 결과 기록` }).click();
    await expect(page.locator('.match-card').last().locator('.win').locator('..')).toContainText(`${winner}팀`);
    await page.reload();
    await page.locator('.day-card').click();
    await expect(page.locator('.match-card').last().locator('.match-team')).toHaveCount(sizes.length);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
