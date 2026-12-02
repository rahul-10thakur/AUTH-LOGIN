const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');

process.env.SUPABASE_URL = 'http://127.0.0.1:1';
process.env.SUPABASE_KEY = 'local-test-placeholder';
const { app, supabase } = require('../index');
const user = { id: 'user-1', email: 'fixture@example.test', created_at: '2026-01-01' };
const session = { access_token: 'fixture-access', refresh_token: 'fixture-refresh' };
let server;
let base;

before(async () => {
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = 'http://127.0.0.1:' + server.address().port;
});
after(() => new Promise(resolve => server.close(resolve)));

function request(path, { method = 'GET', body, token } = {}) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = 'Bearer ' + token;
  return fetch(base + path, { method, headers, body: body && JSON.stringify(body) });
}

function verifyUser(t) {
  return t.mock.method(supabase.auth, 'getUser', async token =>
    token === session.access_token
      ? { data: { user }, error: null }
      : { data: { user: null }, error: { status: 401 } });
}

test('public info is available without signing in', async () => {
  const res = await request('/public/info');
  assert.equal(res.status, 200);
  assert.equal((await res.json()).message, 'Welcome stranger! This info is public.');
});

test('signup and login reject missing fields before contacting Supabase', async t => {
  for (const [path, sdkMethod] of [['signup', 'signUp'], ['login', 'signInWithPassword']]) {
    const spy = t.mock.method(supabase.auth, sdkMethod, () => assert.fail('Unexpected auth call'));
    for (const body of [{}, { email: user.email }, { password: 'example' }]) {
      const res = await request('/auth/' + path, { method: 'POST', body });
      assert.equal(res.status, 400);
      assert.ok((await res.json()).error);
    }
    assert.equal(spy.mock.callCount(), 0);
  }
});

test('signup returns the created user and login returns both tokens', async t => {
  const body = { email: user.email, password: 'fixture-password' };
  t.mock.method(supabase.auth, 'signUp', async input => {
    assert.deepEqual(input, body);
    return { data: { user }, error: null };
  });
  t.mock.method(supabase.auth, 'signInWithPassword', async input => {
    assert.deepEqual(input, body);
    return { data: { user, session }, error: null };
  });
  let res = await request('/auth/signup', { method: 'POST', body });
  assert.equal(res.status, 201);
  assert.deepEqual((await res.json()).user, user);
  res = await request('/auth/login', { method: 'POST', body });
  assert.equal(res.status, 200);
  const result = await res.json();
  assert.equal(result.access_token, session.access_token);
  assert.equal(result.refresh_token, session.refresh_token);
});

test('rejected credentials return 401', async t => {
  t.mock.method(supabase.auth, 'signInWithPassword', async () => ({ data: {}, error: {} }));
  const res = await request('/auth/login', { method: 'POST', body: { email: user.email, password: 'wrong' } });
  assert.equal(res.status, 401);
  assert.equal((await res.json()).error, 'Invalid login credentials');
});

test('protected routes require a properly formed, verified bearer token', async t => {
  const spy = verifyUser(t);
  for (const path of ['/protected/profile', '/protected/dashboard', '/auth/logout']) {
    const method = path === '/auth/logout' ? 'POST' : 'GET';
    for (const auth of ['', 'Bearer', 'Basic demo']) {
      const res = await fetch(base + path, { method, headers: { Authorization: auth } });
      assert.equal(res.status, 401);
      assert.equal((await res.json()).error, 'Access token required');
    }
    const denied = await request(path, { method, token: 'invalid' });
    assert.equal(denied.status, 401);
    assert.equal((await denied.json()).error, 'Invalid or expired token');
  }
  assert.equal(spy.mock.callCount(), 3);
});

test('profile and dashboard return the verified identity', async t => {
  verifyUser(t);
  for (const path of ['/protected/profile', '/protected/dashboard']) {
    const res = await request(path, { token: session.access_token });
    assert.equal(res.status, 200);
    const body = await res.json();
    if (path.endsWith('profile')) assert.deepEqual(body, user);
    else assert.equal(body.user.id, user.id);
  }
});

test('logout sends the verified caller token with local scope and returns an empty 204', async t => {
  verifyUser(t);
  const signOut = t.mock.method(supabase.auth.admin, 'signOut', async () => ({ error: null }));
  const res = await request('/auth/logout', { method: 'POST', token: session.access_token });
  assert.equal(res.status, 204);
  assert.equal(await res.text(), '');
  assert.deepEqual(signOut.mock.calls.map(call => call.arguments), [[session.access_token, 'local']]);
});

test('logout reports Supabase errors instead of acknowledging a failed logout', async t => {
  verifyUser(t);
  let status = 401;
  t.mock.method(supabase.auth.admin, 'signOut', async () => ({ error: { status } }));
  for (const upstream of [401, 500]) {
    status = upstream;
    const res = await request('/auth/logout', { method: 'POST', token: session.access_token });
    assert.equal(res.status, upstream === 401 ? 401 : 502);
    assert.ok((await res.json()).error);
  }
});
