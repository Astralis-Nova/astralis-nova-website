const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');
const script = fs.readFileSync(process.env.GALLERY_SCRIPT || require('node:path').join(__dirname, '../memories/private-media-gallery.js'), 'utf8');
const digest = async data => Buffer.from(await webcrypto.subtle.digest('SHA-256', data)).toString('hex');

class Element {
  constructor(tag = 'div') { this.tagName = tag; this.children = []; this.dataset = {}; this.hidden = false; this.disabled = false; this.textContent = ''; }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
  removeAttribute(name) { delete this[name]; }
  pause() { this.paused = true; }
  load() {}
}

async function harness(options = {}) {
  const key = await webcrypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const photo = Buffer.from('uploaded photo');
  const video = Buffer.from('uploaded video');
  const files = [];
  for (const [type, content] of [['image/webp', photo], ['video/mp4', video]]) {
    files.push({ type, name: type.startsWith('image') ? 'photo.webp' : 'video.mp4', caption: '<private family memory>', size: content.length, sha256: await digest(content), data: content.toString('base64') });
  }
  files[1].originalLibraryId = 'libfile_123456';
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const encrypted = new Uint8Array(await webcrypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, Buffer.from(JSON.stringify({ version: 1, files }))));
  const descriptor = { version: 1, parts: ['/memories/media/collection-test-01.enc'], encryptedSize: encrypted.length, sha256: await digest(encrypted), iv: Buffer.from(iv).toString('base64') };
  if (options.tamper) encrypted[0] ^= 1;
  if (options.invalidPath) descriptor.parts[0] = 'https://example.com/media.enc';
  const host = new Element(); host.dataset.novaGallery = 'family';
  const button = new Element('button');
  const status = new Element('p');
  const items = new Element();
  const vault = new Element();
  host.querySelector = selector => selector === '[role="status"]' ? status : items;
  button.closest = selector => selector === '[data-nova-gallery]' ? host : selector === '[data-nova-open-gallery]' ? button : null;
  const events = {}, windowEvents = {}, revoked = [], created = [];
  let observer, fetchCount = 0, release;
  const delayed = options.delayFetch ? new Promise(resolve => { release = resolve; }) : null;
  const document = {
    createDocumentFragment: () => new Element('fragment'),
    createElement: tag => new Element(tag),
    getElementById: id => id === 'vault' ? vault : null,
    addEventListener: (event, handler) => { events[event] = handler; },
    querySelectorAll: selector => selector === '[data-nova-gallery]' ? [host] : []
  };
  const window = { NovaMemoryCore: { getKey: () => key, getEntry: () => ({ mediaCollection: descriptor }) }, addEventListener: (event, handler) => { windowEvents[event] = handler; } };
  vm.runInNewContext(script, {
    window, document, crypto: webcrypto, atob, Blob, TextDecoder, Uint8Array, AbortController,
    MutationObserver: class { constructor(callback) { observer = callback; } observe() {} },
    URL: { createObjectURL: () => { const url = `blob:test-${created.length}`; created.push(url); return url; }, revokeObjectURL: url => revoked.push(url) },
    fetch: async () => { fetchCount++; if (delayed) await delayed; return { ok: true, arrayBuffer: async () => encrypted.buffer }; }
  });
  const click = () => events.click({ target: button });
  const settle = async () => { for (let i = 0; i < 200 && button.disabled; i++) await new Promise(resolve => setTimeout(resolve, 2)); assert.equal(button.disabled, false, 'gallery request completed'); };
  return { host, button, status, items, vault, created, revoked, windowEvents, click, settle, release, lock: () => { vault.hidden = true; observer(); }, fetchCount: () => fetchCount };
}

test('opens verified uploaded photos and video without autoplay or caption HTML', async () => {
  const h = await harness(); h.click(); await h.settle();
  assert.equal(h.host.dataset.loaded, 'true');
  const figures = h.items.children[0].children;
  assert.equal(figures.length, 2);
  assert.equal(figures[0].children[0].tagName, 'img');
  assert.equal(figures[0].children[1].textContent, '<private family memory>');
  const video = figures[1].children[0];
  assert.equal(video.tagName, 'video'); assert.equal(video.controls, true); assert.equal(video.autoplay, undefined);
  assert.match(figures[1].children[3].href, /^https:\/\/chatgpt.com\/library\?/);
  h.windowEvents.pagehide();
  assert.equal(h.revoked.length, h.created.length);
  assert.equal(h.items.children.length, 0);
});

test('rejects damaged ciphertext before creating media URLs', async () => {
  const h = await harness({ tamper: true }); h.click(); await h.settle();
  assert.match(h.status.textContent, /integrity check failed/);
  assert.equal(h.created.length, 0); assert.equal(h.items.children.length, 0);
});

test('rejects external media paths without sending a request', async () => {
  const h = await harness({ invalidPath: true }); h.click(); await h.settle();
  assert.equal(h.fetchCount(), 0); assert.equal(h.created.length, 0);
});

test('a lock during loading prevents late plaintext rendering and revokes temporary URLs', async () => {
  const h = await harness({ delayFetch: true }); h.click(); h.lock(); h.release(); await h.settle();
  assert.equal(h.items.children.length, 0); assert.notEqual(h.host.dataset.loaded, 'true');
  assert.equal(h.revoked.length, h.created.length);
});
