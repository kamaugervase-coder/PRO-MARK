const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const syncSource = fs.readFileSync(path.join(__dirname, '../public/js/dashboard/17-data-sync.js'), 'utf8');
let serverRevision = 0;

class EventTargetStub {
  constructor() { this.listeners = new Map(); }
  addEventListener(type, listener) {
    const listeners = this.listeners.get(type) || [];
    listeners.push(listener);
    this.listeners.set(type, listeners);
  }
  dispatchEvent(event) {
    for (const listener of this.listeners.get(event.type) || []) listener(event);
    return true;
  }
}

class CustomEventStub {
  constructor(type, options = {}) { this.type = type; this.detail = options.detail; }
}

const channels = new Map();
class BroadcastChannelStub extends EventTargetStub {
  constructor(name) {
    super();
    this.name = name;
    const peers = channels.get(name) || new Set();
    peers.add(this);
    channels.set(name, peers);
  }
  postMessage(data) {
    for (const peer of channels.get(this.name) || []) {
      if (peer !== this) queueMicrotask(() => peer.dispatchEvent({ type: 'message', data }));
    }
  }
}

function createTab() {
  const window = new EventTargetStub();
  window.BroadcastChannel = BroadcastChannelStub;
  window.fetch = async (input, options = {}) => {
    window.lastFetchOptions = options;
    const url = new URL(typeof input === 'string' ? input : input.url, 'https://school.test');
    const method = String(options.method || 'GET').toUpperCase();
    if (url.pathname.endsWith('/version')) {
      return { ok: true, json: async () => ({ version: `test:${serverRevision}` }) };
    }
    if (method !== 'GET' && options.fail) return { ok: false, status: 409 };
    if (method !== 'GET') serverRevision += 1;
    return { ok: true, status: 200 };
  };
  const document = new EventTargetStub();
  document.visibilityState = 'visible';
  document.querySelector = () => null;
  window.testDocument = document;
  const localStorage = {
    getItem(key) {
      return key === 'token' ? 'test-token'
        : key === 'user' ? JSON.stringify({ school_id: 'school-1' })
          : null;
    },
    setItem() {}
  };
  const context = {
    window, document, localStorage,
    location: { href: 'https://school.test/dashboard.html', origin: 'https://school.test', search: '' },
    crypto: require('node:crypto').webcrypto,
    URL, URLSearchParams, CustomEvent: CustomEventStub,
    setTimeout, setInterval: () => 1,
    console, BroadcastChannel: BroadcastChannelStub
  };
  vm.runInNewContext(syncSource, context);
  return window;
}

function waitForEvents() {
  return new Promise(resolve => setImmediate(resolve));
}

test('successful mutations notify other tabs and server-version polling discovers remote changes', async () => {
  serverRevision = 0;
  channels.clear();
  const firstTab = createTab();
  const secondTab = createTab();
  const received = [];
  secondTab.addEventListener('zelimu:portal-change', event => received.push(event.detail));
  await waitForEvents();

  await firstTab.fetch('/api/people/school-1/learners', { method: 'POST' });
  await waitForEvents();
  assert.ok(received.some(change => change.domain === 'people' && change.source === 'remote'));

  const currentCount = received.length;
  serverRevision += 1;
  secondTab.dispatchEvent({ type: 'focus' });
  await waitForEvents();
  assert.ok(received.slice(currentCount).some(change => change.domain === 'all' && change.source === 'remote'));
});

test('failed mutations do not publish a change notification', async () => {
  serverRevision = 0;
  channels.clear();
  const firstTab = createTab();
  const received = [];
  firstTab.addEventListener('zelimu:portal-change', event => received.push(event.detail));
  const response = await firstTab.fetch('/api/people/school-1/learners', { method: 'POST', fail: true });

  assert.equal(response.ok, false);
  assert.equal(received.length, 0);
});

test('mutation buttons remain disabled while their request is pending', async () => {
  serverRevision = 0;
  channels.clear();
  const tab = createTab();
  const button = { disabled: false, isConnected: true };
  tab.testDocument.dispatchEvent({ type: 'click', target: { closest: () => button } });
  const request = tab.fetch('/api/finance/school-1/payments', { method: 'POST' });
  assert.equal(button.disabled, true);
  await request;
  await waitForEvents();
  assert.equal(button.disabled, false);
});

test('dashboard API reads are forced to use no-store caching', async () => {
  const tab = createTab();
  await tab.fetch('/api/people/school-1/classes');
  assert.equal(tab.lastFetchOptions.cache, 'no-store');
});
