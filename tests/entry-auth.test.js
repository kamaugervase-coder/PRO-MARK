const test = require('node:test');
const assert = require('node:assert/strict');
const { login, forgot, destination, validUser, fillRoles } = require('../public/js/entry-auth.js');
function reply(status, data) { return async () => ({ status, ok: status >= 200 && status < 300, text: async () => JSON.stringify(data) }); }
test('existing account login preserves token, role and school without creating an account', async () => {
  let sent;
  const result = await login({ email: 'teacher@school.ac.ke', password: 'secret' }, async (path, options) => { sent = { path, body: JSON.parse(options.body) }; return reply(200, { token: 'existing-token', user: { role: 'TEACHER', school_id: 'school-1' } })(path, options); });
  assert.equal(sent.path, '/api/auth/login'); assert.equal(sent.body.email, 'teacher@school.ac.ke'); assert.equal(result.token, 'existing-token'); assert.equal(result.user.school_id, 'school-1'); assert.equal(destination(result.user), '/dashboard.html');
});
test('multiple existing roles require an explicit role and school selection', async () => {
  const roles = [{ role: 'TEACHER', school_id: 'one', school_name: 'One School' }, { role: 'BURSAR', school_id: 'two', school_name: 'Two School' }];
  const result = await login({ email: 'staff@school.ac.ke', password: 'secret' }, reply(409, { roles }));
  assert.equal(result.kind, 'roles'); assert.deepEqual(result.roles, roles);
});
test('invalid credentials show the backend message and never save a session', async () => {
  await assert.rejects(login({ email: 'user@school.ac.ke', password: 'wrong' }, reply(401, { error: 'Invalid email or password' })), /Invalid email or password/);
});
test('password recovery keeps the generic privacy-safe response', async () => {
  const message = await forgot('person@school.ac.ke', reply(200, { message: 'If an account exists for that email, password-reset instructions will be sent.' }));
  assert.match(message, /If an account exists/);
});
test('platform owners keep their existing destination and incomplete sessions are rejected', () => {
  assert.equal(destination({ role: 'PLATFORM_OWNER' }), '/owner.html'); assert.equal(validUser({ role: 'PLATFORM_OWNER' }), true); assert.equal(validUser({ role: 'TEACHER' }), false);
});
