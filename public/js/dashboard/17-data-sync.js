(function () {
  'use strict';

  const token = () => localStorage.getItem('token') || '';
  let user = {};
  try {
    user = JSON.parse(localStorage.getItem('user') || '{}');
  } catch {
    return;
  }
  const schoolId = user.school_id || new URLSearchParams(location.search).get('school_id');
  if (!schoolId || !token()) return;

  const originalFetch = window.fetch.bind(window);
  const tabId = crypto.randomUUID();
  const channel = 'BroadcastChannel' in window
    ? new BroadcastChannel(`zelimu-school-sync:${schoolId}`)
    : null;
  let currentSubmission = null;
  let currentActionButton = null;
  let lastVersion = null;
  let checkingVersion = false;
  let lastSyncError = null;

  function domainFor(path) {
    if (/\/api\/people\//.test(path) || /\/api\/documents\/[^/]+\/learner\//.test(path)) return 'people';
    if (/\/api\/school\/[^/]+\/(academic-years|terms|structure)/.test(path)) return 'academic';
    if (/\/api\/assessments\/[^/]+\/marks/.test(path) || /\/api\/operations\/[^/]+\/marks/.test(path)) return 'marks';
    if (/\/api\/(communications)\/[^/]+\/result-publications/.test(path)) return 'results';
    if (/\/api\/(assessments|grading|merit-weight-profiles)\//.test(path)) return 'assessment';
    if (/\/api\/(merit|merit-v6-term|results-centre|reports)\//.test(path)) return 'results';
    if (/\/api\/(communications)\//.test(path)) return 'guardians';
    if (/\/api\/(finance)\//.test(path)) return 'finance';
    if (/\/api\/(resources)\//.test(path)) return 'resources';
    if (/\/api\/(settings)\//.test(path)) return 'identity';
    if (/\/api\/(auth|platform)\//.test(path)) return 'accounts';
    if (/\/api\/(school-certificates|school-documents|documents)\//.test(path)) return 'documents';
    if (/\/api\/(timetable-config|timetable-generator)\//.test(path)) return 'timetable';
    if (/\/api\/extended\//.test(path)) return 'operations';
    if (/\/api\/operations\/[^/]+\/attendance/.test(path) || /\/api\/biometrics\//.test(path)) return 'attendance';
    if (/\/api\/operations\/[^/]+\/discipline/.test(path)) return 'discipline';
    if (/\/api\/operations\/[^/]+\/timetable/.test(path)) return 'timetable';
    if (/\/api\/operations\/[^/]+\/marks/.test(path)) return 'marks';
    if (path.startsWith('/api/')) return 'all';
    return null;
  }

  function notify(detail) {
    window.dispatchEvent(new CustomEvent('zelimu:portal-change', { detail }));
  }

  function releaseSubmission(form) {
    if (!form || Number(form.dataset.zelimuPendingRequests || 0) > 0) return;
    form.dataset.zelimuSubmitting = 'false';
    const button = form._zelimuSubmitButton;
    if (button?.isConnected && form._zelimuButtonWasDisabled === false) button.disabled = false;
    delete form._zelimuSubmitButton;
    delete form._zelimuButtonWasDisabled;
  }

  document.addEventListener('submit', event => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    if (form.dataset.zelimuSubmitting === 'true') {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    form.dataset.zelimuSubmitting = 'true';
    form.dataset.zelimuPendingRequests = '0';
    form._zelimuSubmitButton = event.submitter || form.querySelector('button[type="submit"],input[type="submit"]');
    form._zelimuButtonWasDisabled = form._zelimuSubmitButton?.disabled ?? false;
    currentSubmission = form;
    setTimeout(() => {
      if (currentSubmission === form) currentSubmission = null;
      releaseSubmission(form);
    }, 0);
  }, true);
  document.addEventListener('click', event => {
    const button = event.target.closest?.('button:not([disabled]),input[type="button"]:not([disabled]),input[type="submit"]:not([disabled])');
    if (!button) return;
    currentActionButton = button;
    setTimeout(() => {
      if (currentActionButton === button) currentActionButton = null;
    }, 0);
  }, true);
  function markUnsavedInput(event) {
    const target = event.target;
    target.closest('form')?.setAttribute('data-zelimu-dirty', 'true');
    if (target.matches?.('.attStatus,.attReason,.class-teacher-replacement,.publication-learner-select,.publication-allow-incomplete') ||
        target.closest('#bulkMarkRows,#attRows,#classOverview,#publicationReview')) {
      target.closest('.nav-managed-section, #pm24_workspace')?.setAttribute('data-zelimu-dirty', 'true');
    }
  }
  document.addEventListener('input', markUnsavedInput, true);
  document.addEventListener('change', markUnsavedInput, true);

  window.fetch = async function (input, options = {}) {
    options = options || {};
    const url = new URL(typeof input === 'string' ? input : input.url, location.href);
    const method = String(options.method || (typeof input === 'string' ? 'GET' : input.method) || 'GET').toUpperCase();
    const isMutation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);
    const fetchOptions = method === 'GET' && url.origin === location.origin && url.pathname.startsWith('/api/')
      ? { ...options, cache: 'no-store' }
      : options;
    const form = isMutation ? currentSubmission : null;
    const actionButton = isMutation ? (form?._zelimuSubmitButton || currentActionButton) : null;
    const buttonWasDisabled = actionButton?.disabled ?? false;
    if (form) {
      form.dataset.zelimuPendingRequests = String(Number(form.dataset.zelimuPendingRequests || 0) + 1);
    }
    if (actionButton) actionButton.disabled = true;
    try {
      const response = await originalFetch(input, fetchOptions);
      const domain = url.origin === location.origin && domainFor(url.pathname);
      if (domain && response.ok && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
        if (form) form.setAttribute('data-zelimu-dirty', 'false');
        document.querySelector('.nav-active, #pm24_workspace')?.setAttribute('data-zelimu-dirty', 'false');
        const detail = { domain, source: 'local', path: url.pathname, tabId };
        notify(detail);
        channel?.postMessage(detail);
        setTimeout(checkVersion, 100);
        if (!channel) {
          try {
            localStorage.setItem(`zelimu-school-sync:${schoolId}`, JSON.stringify({ ...detail, sentAt: Date.now() }));
          } catch {}
        }
      }
      return response;
    } finally {
      if (form) {
        form.dataset.zelimuPendingRequests = String(Math.max(0, Number(form.dataset.zelimuPendingRequests || 1) - 1));
        setTimeout(() => releaseSubmission(form), 0);
      }
      if (actionButton && !form && !buttonWasDisabled) {
        setTimeout(() => {
          if (actionButton.isConnected) actionButton.disabled = false;
        }, 0);
      }
    }
  };

  function receive(detail) {
    if (!detail || detail.tabId === tabId) return;
    notify({ ...detail, source: 'remote' });
    setTimeout(checkVersion, 100);
  }

  channel?.addEventListener('message', event => receive(event.data));
  window.addEventListener('storage', event => {
    if (event.key !== `zelimu-school-sync:${schoolId}` || !event.newValue) return;
    try {
      receive(JSON.parse(event.newValue));
    } catch {}
  });
  window.addEventListener('message', event => {
    const frame = document.getElementById('operationsFrame');
    const message = event.data;
    if (event.origin !== location.origin || event.source !== frame?.contentWindow ||
        message?.type !== 'zelimu:portal-mutation' || String(message.schoolId) !== String(schoolId)) return;
    const detail = { domain: 'operations', source: 'iframe-local', path: '/api/extended', tabId };
    notify(detail);
    channel?.postMessage(detail);
    setTimeout(checkVersion, 100);
  });

  async function checkVersion() {
    if (checkingVersion || document.visibilityState === 'hidden' || !token()) return;
    checkingVersion = true;
    try {
      const response = await originalFetch(`/api/sync/${encodeURIComponent(schoolId)}/version`, {
        headers: { Authorization: `Bearer ${token()}` },
        cache: 'no-store'
      });
      if (!response.ok) {
        const message = `HTTP ${response.status}`;
        if (lastSyncError !== message) console.warn(`Portal change check is unavailable (${message}).`);
        lastSyncError = message;
        return;
      }
      const body = await response.json();
      lastSyncError = null;
      if (lastVersion === null) {
        lastVersion = body.version;
      } else if (body.version !== lastVersion) {
        lastVersion = body.version;
        notify({ domain: 'all', source: 'remote', path: '/api/sync/version' });
      }
    } catch (error) {
      if (lastSyncError !== error.message) console.warn('Portal change check failed:', error.message);
      lastSyncError = error.message;
    } finally {
      checkingVersion = false;
    }
  }

  window.addEventListener('focus', checkVersion);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkVersion();
  });
  checkVersion();
  setInterval(checkVersion, 30000);
})();
