import { createTestUser, getTestIp } from './helpers.js';

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../app.js';
import { prisma } from '../lib/prisma.js';

const routes = {                                              
  library:      (gameId) => `/api/games/${gameId}/library`,   
  trophy:       (trophyId) => `/api/trophies/${trophyId}/progress`, 
  platinum:     (gameId) => `/api/games/${gameId}/platinum`,  
  game:         (gameId) => `/api/games/${gameId}`,           
};
const LOW_GRADE = 'BRONZE';    
const TOP_GRADE = 'PLATINUM';

const createdUsernames = [];
let gameId, lowTrophyId, platTrophyId;

before(async () => {
  const game = await prisma.game.create({
    data: {
      title: `t_fixture_${Date.now()}`,   // CHECK required Game fields (cover_url? etc.)
      game_description: 'x',
      cover_url: 'x',
      platforms: ['x'],
      release_date: new Date('2000-01-02'),
      trophies: {
        create: [
          { name: 'Low', description: 'x', grade: LOW_GRADE, rarity: 'COMMON', missable: false, sort_order: 0 },   // CHECK Trophy fields
          { name: 'Plat', description: 'x', grade: TOP_GRADE, rarity: 'COMMON', missable: false, sort_order: 1 },
        ],
      },
    },
    include: { trophies: true },
  });
  gameId = game.id;
  lowTrophyId = game.trophies.find((t) => t.grade === LOW_GRADE).id;
  platTrophyId = game.trophies.find((t) => t.grade === TOP_GRADE).id;
});

after(async () => {
  const users = await prisma.user.findMany({
    where: { username: { in: createdUsernames } },
    select: { id: true },
  });
  const ids = users.map((u) => u.id);
  // Children first, so this works even without onDelete: Cascade
  await prisma.userTrophy.deleteMany({ where: { user_id: { in: ids } } });
  await prisma.platinumRecord.deleteMany({ where: { user_id: { in: ids } } });
  await prisma.userGame.deleteMany({ where: { user_id: { in: ids } } });
  if(gameId) {
    await prisma.trophy.deleteMany({ where: { game_id: gameId } });
    await prisma.game.deleteMany({ where: { id: gameId } });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
    await prisma.$disconnect();
  }
});

// Registers a fresh user on a fresh IP, returns an agent that sends that IP on every request
async function freshUser() {
  const user = createTestUser();         // CHECK: assumed to return { username, email, password }
  const ip = getTestIp();
  createdUsernames.push(user.username);  // track BEFORE registering, so a failed run still cleans up
  const agent = request.agent(app);
  const res = await agent
    .post('/api/auth/register')
    .set('X-Forwarded-For', ip)
    .send(user);
  assert.equal(res.status, 201, 'setup: register failed');
  return { agent, ip, user };
}

// Fresh user who has the fixture game in their library
async function userWithGame() {
  const u = await freshUser();
  const res = await u.agent
    .post(routes.library(gameId))
    .set('X-Forwarded-For', u.ip)
    .send({ status: 'PLAYING' });
  assert.ok(res.status < 300, `setup: add to library returned ${res.status}`);
  return u;
}

const tick = (u, trophyId, earned = true) =>
  u.agent.patch(routes.trophy(trophyId)).set('X-Forwarded-For', u.ip).send({ earned });

const recordPlat = (u) =>
  u.agent.post(routes.platinum(gameId)).set('X-Forwarded-For', u.ip).send({});

test('platinum is blocked while a trophy is unticked', async () => {
  const u = await userWithGame();
  await tick(u, platTrophyId);                 // only the platinum trophy ticked
  const res = await recordPlat(u);
  assert.equal(res.status, 409);
});

test('platinum succeeds when all trophies are ticked', async () => {
  const u = await userWithGame();
  await tick(u, lowTrophyId);
  await tick(u, platTrophyId);
  const res = await recordPlat(u);
  assert.equal(res.status, 201);
  const game = await u.agent.get(routes.game(gameId)).set('X-Forwarded-For', u.ip);
  assert.equal(game.body.userStatus, 'PLATINUM');   // CHECK the field name your API returns
});

test("user B cannot touch user A's data", async () => {
  const a = await userWithGame();
  await tick(a, lowTrophyId);
  await tick(a, platTrophyId);
  await recordPlat(a);
  const b = await userWithGame();

  const patchPlat = await b.agent.patch(routes.platinum(gameId)).set('X-Forwarded-For', b.ip).send({ notes: 'hax' });
  const delPlat = await b.agent.delete(routes.platinum(gameId)).set('X-Forwarded-For', b.ip);
  assert.equal(delPlat.status, 404);
  assert.equal(patchPlat.status, 404);

  const dbUser = await prisma.user.findUnique({ where: { username: a.user.username } });
  const record = await prisma.platinumRecord.findFirst({ where: { user_id: dbUser.id, game_id: gameId } });
  assert.ok(record, "A's platinum record must still exist");
});

test('removing a platinum unticks only the PLATINUM trophy', async () => {
  const u = await userWithGame();
  await tick(u, lowTrophyId);
  await tick(u, platTrophyId);
  await recordPlat(u);
  const del = await u.agent.delete(routes.platinum(gameId)).set('X-Forwarded-For', u.ip);
  assert.equal(del.status, 200);

  const dbUser = await prisma.user.findUnique({ where: { username: u.user.username } });
  const rows = await prisma.userTrophy.findMany({ where: { user_id: dbUser.id } });
  assert.equal(rows.find((r) => r.trophy_id === platTrophyId).earned, false);
  assert.equal(rows.find((r) => r.trophy_id === lowTrophyId).earned, true);
  const ug = await prisma.userGame.findFirst({ where: { user_id: dbUser.id, game_id: gameId } });
  assert.equal(ug.status, 'COMPLETED');
});

/*// INTENTIONAL RED (Bug 1): commit everything above first, then fix the route
test('a PLATINUM game cannot change status via the library route', async () => {
  const u = await userWithGame();
  await tick(u, lowTrophyId);
  await tick(u, platTrophyId);
  await recordPlat(u);
  const res = await u.agent.post(routes.library(gameId)).set('X-Forwarded-For', u.ip).send({ status: 'PLAYING' });
  assert.equal(res.status, 409);
});*/