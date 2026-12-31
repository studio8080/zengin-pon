'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { footer, ORG } = require('../tools/site-template');

const root = path.join(__dirname, '..');
const images = ['koko-mascot.webp', 'koko-wordmark.webp'];

test('all pages with the site footer use the homepage operator badge and local images', () => {
  const common = /<p class="made-by site-operator">[^\n]+<\/p>/;
  const badge = footer({ path: '/' }).match(common)[0];
  assert.ok(badge.includes(`href="${ORG.url}" target="_blank" rel="noopener"`));
  assert.ok(badge.includes('href="/about.html"'));
  assert.ok(badge.includes(`alt="${ORG.name}"`));
  for (const file of images) {
    const src = '/assets/brand/' + file;
    assert.ok(badge.includes(`src="${src}"`));
    assert.equal(fs.readFileSync(path.join(root, src)).toString('ascii', 8, 12), 'WEBP');
  }
  const dirs = ['', 'banks', 'free-tools'];
  for (const dir of dirs) {
    for (const file of fs.readdirSync(path.join(root, dir)).filter(f => f.endsWith('.html'))) {
      // The root Google ownership marker is not a content page.
      if (!dir && /^google[0-9a-f]+\.html$/.test(file)) continue;
      const name = path.join(dir, file);
      const html = fs.readFileSync(path.join(root, name), 'utf8');
      assert.equal(html.match(common)?.[0], badge, name);
      assert.equal((html.match(/class="koko-brand"/g) || []).length, 1, name);
    }
  }
});
