/* Public entry actions. Preserves ZELIMU's existing API, account and token contract. */
(function (root) {
  'use strict';
  function destination(user) { return user && user.role === 'PLATFORM_OWNER' ? '/owner.html' : '/dashboard.html'; }
  function validUser(user) { return Boolean(user && (user.school_id || user.role === 'PLATFORM_OWNER')); }
  async function request(path, body, fetcher) {
    let response;
    try { response = await fetcher(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) }); }
    catch (error) { throw new Error(error.name === 'TimeoutError' ? 'The request took too long. Please try again.' : 'Unable to connect. Check your connection and try again.'); }
    const text = await response.text();
    let data;
    try { data = JSON.parse(text); } catch { throw new Error('The service is temporarily unavailable. Please try again shortly.'); }
    return { response, data };
  }
  async function login(credentials, fetcher) {
    const result = await request('/api/auth/login', credentials, fetcher);
    if (result.response.status === 409 && Array.isArray(result.data.roles)) return { kind: 'roles', roles: result.data.roles };
    if (!result.response.ok) throw new Error(result.data.error || 'Sign-in failed. Please try again.');
    if (!result.data.token || !validUser(result.data.user)) throw new Error('Your account is not assigned to a school. Contact your administrator.');
    return { kind: 'signed-in', token: result.data.token, user: result.data.user };
  }
  async function forgot(email, fetcher) {
    const result = await request('/api/auth/forgot-password', { email: String(email || '').trim() }, fetcher);
    if (!result.response.ok) throw new Error(result.data.error || 'Unable to send reset instructions.');
    return result.data.message || 'If an account exists for that email, password-reset instructions will be sent.';
  }
  function setStatus(element, text, kind) { element.textContent = text || ''; element.dataset.kind = kind || ''; element.setAttribute('role', kind === 'error' ? 'alert' : 'status'); }
  function fillRoles(select, roles) {
    select.replaceChildren(new Option('Select role and school', ''));
    roles.forEach(function (item) { const option = new Option(item.role.replaceAll('_', ' ') + (item.school_name ? ' · ' + item.school_name : ''), item.role + '::' + (item.school_id || '')); select.add(option); });
  }
  function init(doc, storage, fetcher, location) {
    const form = doc.getElementById('loginForm');
    if (!form) return;
    const email = doc.getElementById('email'), password = doc.getElementById('password'), role = doc.getElementById('role');
    const roleWrap = doc.getElementById('roleWrap'), message = doc.getElementById('message'), button = doc.getElementById('loginButton');
    const forgotPanel = doc.getElementById('forgotPanel'), forgotMessage = doc.getElementById('forgotMessage'), forgotButton = doc.getElementById('forgotButton');
    try { const user = JSON.parse(storage.getItem('user') || 'null'); if (storage.getItem('token') && validUser(user)) { location.replace(destination(user)); return; } } catch (_) { storage.removeItem('user'); }
    doc.getElementById('showForgot').addEventListener('click', function (event) { event.preventDefault(); doc.getElementById('forgotEmail').value = email.value; forgotPanel.hidden = false; setStatus(message, '', ''); doc.getElementById('forgotEmail').focus(); });
    doc.getElementById('hideForgot').addEventListener('click', function () { forgotPanel.hidden = true; setStatus(forgotMessage, '', ''); password.focus(); });
    const toggle = doc.getElementById('togglePassword');
    toggle.addEventListener('click', function () { const show = password.type === 'password'; password.type = show ? 'text' : 'password'; toggle.setAttribute('aria-label', show ? 'Hide password' : 'Show password'); toggle.setAttribute('title', show ? 'Hide password' : 'Show password'); });
    form.addEventListener('submit', async function (event) {
      event.preventDefault(); if (button.disabled) return;
      button.disabled = true; button.dataset.label = button.textContent; button.textContent = 'Signing in…'; setStatus(message, 'Checking your account…', 'busy');
      try {
        const body = { email: email.value.trim(), password: password.value };
        if (role.value) { const parts = role.value.split('::'); body.role = parts[0]; if (parts[1]) body.school_id = parts[1]; }
        const result = await login(body, fetcher);
        if (result.kind === 'roles') { fillRoles(role, result.roles); roleWrap.hidden = false; setStatus(message, 'This email has multiple roles. Select the correct role and school, then sign in again.', 'error'); role.focus(); return; }
        storage.setItem('token', result.token); storage.setItem('user', JSON.stringify(result.user)); setStatus(message, 'Signed in. Opening your workspace…', 'success'); location.replace(destination(result.user));
      } catch (error) { setStatus(message, error.message || 'Sign-in failed. Please try again.', 'error'); }
      finally { button.disabled = false; button.textContent = button.dataset.label; }
    });
    doc.getElementById('forgotForm').addEventListener('submit', async function (event) {
      event.preventDefault(); if (forgotButton.disabled) return;
      forgotButton.disabled = true; setStatus(forgotMessage, 'Sending request…', 'busy');
      try { setStatus(forgotMessage, await forgot(doc.getElementById('forgotEmail').value, fetcher), 'success'); }
      catch (error) { setStatus(forgotMessage, error.message || 'Unable to send reset instructions.', 'error'); }
      finally { forgotButton.disabled = false; }
    });
  }
  function initPublic(doc, storage, location) {
    try { const user = JSON.parse(storage.getItem('user') || 'null'); if (storage.getItem('token') && validUser(user)) { doc.querySelectorAll('[data-entry-link]').forEach(function (link) { link.href = destination(user); const label = link.querySelector('[data-entry-label]'); if (label) label.textContent = 'Open dashboard'; }); } } catch (_) { storage.removeItem('user'); }
  }
  const api = { destination, validUser, request, login, forgot, fillRoles, init, initPublic };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root && root.document) { root.ZelimuEntry = api; root.document.addEventListener('DOMContentLoaded', function () { api.initPublic(root.document, root.localStorage, root.location); api.init(root.document, root.localStorage, root.fetch.bind(root), root.location); }); }
})(typeof window !== 'undefined' ? window : null);
