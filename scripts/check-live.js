const { spawnSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const assert = require('node:assert/strict');

const email = process.argv[2];
if (!email || !email.includes('@')) {
  console.error('Usage: node scripts/check-live.js <fresh-test-email>');
  process.exit(2);
}
const base = 'http://localhost:3000';
const password = process.argv[3] === '--password-stdin'
  ? require('node:fs').readFileSync(0, 'utf8').trim()
  : randomBytes(24).toString('hex');
const credentials = { email, password };
function request(method, path, expected, { body, token } = {}) {
  const args = ['--silent', '--show-error', '--include', '--max-time', '30',
    '--request', method, base + path];
  // Read credentials and bearer headers from stdin so they stay out of process arguments.
  const config = [];
  if (body) {
    config.push('header = "Content-Type: application/json"');
    config.push('data-binary = ' + JSON.stringify(JSON.stringify(body)));
  }
  if (token) config.push('header = ' + JSON.stringify('Authorization: Bearer ' + token));
  const result = spawnSync('curl', [...args, '--config', '-'], {
    input: config.join('\n') + '\n', encoding: 'utf8'
  });
  if (result.error || result.status !== 0) throw new Error('curl could not reach ' + base + path);
  const separator = /\r?\n\r?\n/.exec(result.stdout);
  assert.ok(separator, 'Missing HTTP response headers');
  const status = Number(result.stdout.split(' ')[1]);
  assert.equal(status, expected, method + ' ' + path + ' returned ' + status + ', expected ' + expected);
  console.log(method, path, status);
  const payload = result.stdout.slice(separator.index + separator[0].length);
  return payload ? JSON.parse(payload) : null;
}

try {
  request('GET', '/public/info', 200);
  request('GET', '/protected/profile', 401);
  request('POST', '/auth/signup', 201, { body: credentials });
  const login = request('POST', '/auth/login', 200, { body: credentials });
  assert.ok(login.access_token && login.refresh_token, 'Missing access or refresh token');
  const token = login.access_token;
  const profile = request('GET', '/protected/profile', 200, { token });
  assert.equal(profile.email, email);
  request('GET', '/protected/dashboard', 200, { token });
  request('GET', '/protected/profile', 401, { token: token + 'invalid' });
  request('POST', '/auth/logout', 204, { token });
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
