(() => {
  'use strict';
  const TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'video/mp4']);
  const urls = new Set();
  const requests = new Set();
  let generation = 0;
  const bytes = value => Uint8Array.from(atob(value), character => character.charCodeAt(0));
  const hex = buffer => Array.from(new Uint8Array(buffer), byte => byte.toString(16).padStart(2, '0')).join('');
  const digest = async buffer => hex(await crypto.subtle.digest('SHA-256', buffer));

  function clear() {
    generation += 1;
    requests.forEach(controller => controller.abort());
    requests.clear();
    document.querySelectorAll('[data-nova-gallery] video').forEach(video => {
      video.pause();
      video.removeAttribute('src');
      video.load();
    });
    document.querySelectorAll('[data-nova-gallery] img').forEach(image => image.removeAttribute('src'));
    urls.forEach(url => URL.revokeObjectURL(url));
    urls.clear();
    document.querySelectorAll('[data-nova-gallery]').forEach(host => {
      host.querySelector('.private-media-items')?.replaceChildren();
      host.dataset.loaded = '';
    });
  }

  async function open(host, button) {
    if (button.disabled || host.dataset.loaded === 'true') return;
    const core = window.NovaMemoryCore;
    const key = core?.getKey?.();
    const entry = core?.getEntry?.(host.dataset.novaGallery);
    const collection = entry?.mediaCollection;
    const status = host.querySelector('[role="status"]');
    if (!key || !collection) return;
    const currentGeneration = generation;
    const controller = new AbortController();
    requests.add(controller);
    button.disabled = true;
    status.textContent = 'Opening your private collection…';
    const created = [];
    try {
      if (collection.version !== 1 || !Array.isArray(collection.parts) ||
          collection.parts.length < 1 || collection.parts.length > 40 ||
          !Number.isSafeInteger(collection.encryptedSize) || collection.encryptedSize > 80 * 1024 * 1024) {
        throw new Error('This collection format is unsupported.');
      }
      const parts = await Promise.all(collection.parts.map(async path => {
        if (typeof path !== 'string' || !/^\/memories\/media\/[a-z0-9.-]+\.enc$/.test(path)) {
          throw new Error('This collection has an invalid media location.');
        }
        const response = await fetch(path, { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error('A collection file could not be loaded. Please try again.');
        const buffer = await response.arrayBuffer();
        if (buffer.byteLength > 4 * 1024 * 1024) throw new Error('A collection file is too large.');
        return new Uint8Array(buffer);
      }));
      const total = parts.reduce((sum, part) => sum + part.length, 0);
      if (total !== collection.encryptedSize) throw new Error('This collection is incomplete.');
      const encrypted = new Uint8Array(total);
      let offset = 0;
      parts.forEach(part => { encrypted.set(part, offset); offset += part.length; });
      if (await digest(encrypted) !== collection.sha256) throw new Error('The collection integrity check failed.');
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(collection.iv) }, key, encrypted);
      const bundle = JSON.parse(new TextDecoder().decode(plain));
      if (bundle.version !== 1 || !Array.isArray(bundle.files) || bundle.files.length > 30) {
        throw new Error('This collection could not be read.');
      }
      const fragment = document.createDocumentFragment();
      for (const file of bundle.files) {
        if (!TYPES.has(file.type) || !Number.isSafeInteger(file.size) || file.size > 30 * 1024 * 1024) {
          throw new Error('A collection item is unsupported.');
        }
        const content = bytes(file.data);
        if (content.length !== file.size || await digest(content) !== file.sha256) {
          throw new Error('A collection item failed its integrity check.');
        }
        const url = URL.createObjectURL(new Blob([content], { type: file.type }));
        created.push(url);
        const figure = document.createElement('figure');
        const caption = String(file.caption || file.name || 'Family memory');
        const media = document.createElement(file.type.startsWith('video/') ? 'video' : 'img');
        media.src = url;
        if (file.type.startsWith('video/')) {
          media.controls = true;
          media.playsInline = true;
          media.preload = 'metadata';
        } else {
          media.alt = caption;
          media.loading = 'lazy';
        }
        const label = document.createElement('figcaption');
        label.textContent = caption;
        const download = document.createElement('a');
        download.href = url;
        download.download = String(file.name || 'family-memory');
        download.textContent = 'Save a copy';
        figure.append(media, label, download);
        if (file.originalLibraryId && /^libfile_[a-z0-9]+$/.test(file.originalLibraryId)) {
          const original = document.createElement('a');
          original.href = `https://chatgpt.com/library?file_id=${encodeURIComponent(file.originalLibraryId)}&account_id=personal`;
          original.target = '_blank';
          original.rel = 'noopener noreferrer';
          original.textContent = 'Open original video';
          figure.append(original);
        }
        fragment.append(figure);
      }
      if (currentGeneration !== generation || core.getKey() !== key || document.getElementById('vault')?.hidden) return;
      host.querySelector('.private-media-items').replaceChildren(fragment);
      created.forEach(url => urls.add(url));
      created.length = 0;
      host.dataset.loaded = 'true';
      button.hidden = true;
      status.textContent = `${bundle.files.length} memories opened`;
    } catch (error) {
      if (currentGeneration === generation && error.name !== 'AbortError') {
        status.textContent = error.message || 'The collection could not be opened.';
      }
    } finally {
      created.forEach(url => URL.revokeObjectURL(url));
      requests.delete(controller);
      button.disabled = false;
    }
  }

  document.addEventListener('click', event => {
    if (event.target.closest?.('#lockBtn')) clear();
    const button = event.target.closest?.('[data-nova-open-gallery]');
    const host = button?.closest('[data-nova-gallery]');
    if (host) open(host, button);
  }, true);
  window.addEventListener('pagehide', clear);
  const vault = document.getElementById('vault');
  if (vault) new MutationObserver(() => { if (vault.hidden) clear(); }).observe(vault, { attributes: true, attributeFilter: ['hidden'] });
})();
