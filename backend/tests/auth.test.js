import './helpers.js';
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';

import app from '../app.js';
import { prisma } from '../lib/prisma.js';
import {
    createTestUser,
    getTestIp
} from './helpers.js';

const createdUsernames = [];

after(async () => {
    await prisma.user.deleteMany({
        where: {
            username: {
                in: createdUsernames
            }
        }
    });

    await prisma.$disconnect();
});

test('register succeeds', async () => {
    const user = createTestUser();
    const ip = getTestIp();

    createdUsernames.push(user.username);

    const response = await request(app)
        .post('/api/auth/register')
        .set('X-Forwarded-For', ip)
        .send(user);

    assert.equal(response.status, 201);

    const setCookie = response.headers['set-cookie']?.join('; ') || '';

    assert.match(setCookie, /token=/);
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /SameSite=Lax/i);

    assert.equal(response.body.user.username, user.username);
    assert.equal(response.body.user.email, user.email);
    assert.ok(response.body.user.id);

    assert.equal(response.body.user.password_hash, undefined);
});

test('duplicate register returns 409', async () => {
    const user = createTestUser();
    const ip = getTestIp();

    createdUsernames.push(user.username);

    const firstResponse = await request(app)
        .post('/api/auth/register')
        .set('X-Forwarded-For', ip)
        .send(user);

    assert.equal(firstResponse.status, 201);

    const secondResponse = await request(app)
        .post('/api/auth/register')
        .set('X-Forwarded-For', ip)
        .send(user);

    assert.equal(secondResponse.status, 409);
});

test('login rejects non-string username', async () => {
    const response = await request(app)
        .post('/api/auth/login')
        .set('X-Forwarded-For', getTestIp())
        .send({
            username: { a: 1 },
            password: 'x'
        });

    assert.equal(response.status, 400);
    assert.ok(response.body.error || response.body.errors);
});

test('weak password returns 400', async () => {
    const user = createTestUser();
    const ip = getTestIp();

    user.password = 'testpass1!';

    createdUsernames.push(user.username);

    const response = await request(app)
        .post('/api/auth/register')
        .set('X-Forwarded-For', ip)
        .send(user);

    assert.equal(response.status, 400);
    assert.ok(Array.isArray(response.body.errors));

    assert.doesNotMatch(
        JSON.stringify(response.body),
        /testpass1!/
    );
});

test('wrong password returns 401', async () => {
    const user = createTestUser();
    const ip = getTestIp();

    createdUsernames.push(user.username);

    const registerResponse = await request(app)
        .post('/api/auth/register')
        .set('X-Forwarded-For', ip)
        .send(user);

    assert.equal(registerResponse.status, 201);

    const loginResponse = await request(app)
        .post('/api/auth/login')
        .set('X-Forwarded-For', ip)
        .send({
            username: user.username,
            password: 'WrongPass1!'
        });

    assert.equal(loginResponse.status, 401);
});

test('missing login fields return 400', async () => {
    const user = createTestUser();

    const usernameOnlyResponse = await request(app)
        .post('/api/auth/login')
        .set('X-Forwarded-For', getTestIp())
        .send({
            username: user.username
        });

    assert.equal(usernameOnlyResponse.status, 400);

    const noBodyResponse = await request(app)
        .post('/api/auth/login')
        .set('X-Forwarded-For', getTestIp());

    assert.equal(noBodyResponse.status, 400);
});

test('register rejects no body', async () => {
    const response = await request(app)
        .post('/api/auth/register')
        .set('X-Forwarded-For', getTestIp());

    assert.equal(response.status, 400);
    assert.ok(response.body.error || response.body.errors);
});

test('session requires authentication and works after login', async () => {
    const user = createTestUser();
    const ip = getTestIp();

    createdUsernames.push(user.username);

    const noCookieResponse = await request(app)
        .get('/api/auth/me')
        .set('X-Forwarded-For', ip);

    assert.equal(noCookieResponse.status, 401);

    const registerResponse = await request(app)
        .post('/api/auth/register')
        .set('X-Forwarded-For', ip)
        .send(user);

    assert.equal(registerResponse.status, 201);

    const agent = request.agent(app);

    const loginResponse = await agent
        .post('/api/auth/login')
        .set('X-Forwarded-For', ip)
        .send({
            username: user.username,
            password: user.password
        });

    assert.equal(loginResponse.status, 200);

    const meResponse = await agent
        .get('/api/auth/me')
        .set('X-Forwarded-For', ip);

    assert.equal(meResponse.status, 200);
    assert.equal(meResponse.body.user.username, user.username);
});

test('login rate limits repeated requests from one IP', async () => {
    const ip = getTestIp();

    for (let i = 0; i < 10; i++) {
        await request(app)
            .post('/api/auth/login')
            .set('X-Forwarded-For', ip)
            .send({
                username: 'does-not-exist',
                password: 'WrongPass1!'
            });
    }

    const response = await request(app)
        .post('/api/auth/login')
        .set('X-Forwarded-For', ip)
        .send({
            username: 'does-not-exist',
            password: 'WrongPass1!'
        });

    assert.equal(response.status, 429);
});

test('logout clears the session', async () => {
    const user = createTestUser();
    const ip = getTestIp();

    createdUsernames.push(user.username);

    const agent = request.agent(app);

    const registerResponse = await agent
        .post('/api/auth/register')
        .set('X-Forwarded-For', ip)
        .send(user);

    assert.equal(registerResponse.status, 201);

    const loginResponse = await agent
        .post('/api/auth/login')
        .set('X-Forwarded-For', ip)
        .send({
            username: user.username,
            password: user.password
        });

    assert.equal(loginResponse.status, 200);

    const beforeLogout = await agent
        .get('/api/auth/me')
        .set('X-Forwarded-For', ip);

    assert.equal(beforeLogout.status, 200);

    const logoutResponse = await agent
        .post('/api/auth/logout')
        .set('X-Forwarded-For', ip);

    assert.equal(logoutResponse.status, 200);

    const afterLogout = await agent
        .get('/api/auth/me')
        .set('X-Forwarded-For', ip);

    assert.equal(afterLogout.status, 401);
});