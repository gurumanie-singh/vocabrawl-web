// What gets published: a page for every address, and none of the safety rules loosened.

import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { beforeAll, describe, expect, test } from 'vitest';
import { SERVERS } from '../src/online/servers.ts';
import { PRIVACY, SUMMARY } from '../src/privacy.ts';
import { APP_STORE_ID, CONTACT, PRIVATE, ROUTES, SITE } from '../src/site.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (name: string) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const files = new Map<string, string>();

beforeAll(async () => {
  const result = await build({ root, logLevel: 'silent', build: { write: false } });
  for (const { output } of [result].flat() as { output: { fileName: string; source?: string | Uint8Array; code?: string }[] }[]) {
    for (const file of output) files.set(file.fileName, file.code ?? String(file.source));
  }
});

const pages = () => ROUTES.map((route) => [route, files.get(route === 'home' ? 'index.html' : `${route}/index.html`)!] as const);

describe('every page', () => {
  test('exists, with a title, description and address of its own', () => {
    const seen = new Set<string>();
    for (const [route, page] of pages()) {
      expect(page, route).toContain('<div id="app">');
      for (const part of [/<title>(.+)<\/title>/, /<meta name="description" content="(.+)" \/>/, /<link rel="canonical" href="(.+)" \/>/]) {
        const text = part.exec(page)?.[1] ?? '';
        expect(text, route).not.toBe('');
        expect(seen.has(text), text).toBe(false);
        seen.add(text);
      }
      expect(page).toContain(`<link rel="canonical" href="${SITE}${route === 'home' ? '' : `${route}/`}" />`);
      expect(page).not.toMatch(/<!--(page|about)-->/);
    }
  });

  test('finds its files from the folder it’s in', () => {
    const published = new Set([...files.keys(), ...readdirSync(new URL('../public', import.meta.url))]);
    for (const [route, page] of pages()) {
      const up = route === 'home' ? './' : '../';
      expect(page).toContain(`data-root="${up}"`);
      const links = [...page.matchAll(/(?:href|src)="(?!https:|mailto:)([^"]+)"/g)].map(([, link]) => link!);
      expect(links.length).toBeGreaterThan(6);
      for (const link of links) {
        expect(link.startsWith(up), `${route}: ${link}`).toBe(true);
        expect(published.has(link.slice(up.length)), `${route}: ${link}`).toBe(true);
      }
    }
  });

  test('offers the iPhone app, except in a room that the app can’t join', () => {
    expect(APP_STORE_ID).toMatch(/^\d{9,}$/);
    for (const [route, page] of pages()) expect(page.includes(`<meta name="apple-itunes-app" content="app-id=${APP_STORE_ID}" />`), route).toBe(!PRIVATE.includes(route));
  });

  test('may only use its own files, and only talk to the online rooms', () => {
    expect(SERVERS).toHaveLength(3);
    for (const server of SERVERS) expect(server).toMatch(/^https:\/\/(\*\.asia-southeast1\.firebasedatabase\.app|(identitytoolkit|securetoken)\.googleapis\.com)$/);
    for (const [route, page] of [...pages(), ['404', files.get('404.html')!] as const]) {
      const policy = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(page)?.[1] ?? '';
      expect(policy, route).toContain("default-src 'none'");
      expect(policy).toContain("trusted-types 'none'");
      expect(policy).toContain(`connect-src 'self' ${SERVERS.join(' ')};`);
      expect(policy.replace(SERVERS.join(' '), '')).not.toMatch(/unsafe|\*|https?:|data:|blob:/);
      // The policy has to come before anything it's meant to stop.
      expect(page.indexOf('Content-Security-Policy')).toBeLessThan(page.search(/<(script|link|style)/));
      expect(page).not.toMatch(/<style|\sstyle="|\son\w+="|<script(?![^>]*\ssrc=)/);
    }
  });
});

test('the privacy policy can be read without running any code', () => {
  const page = files.get('privacy/index.html')!.replaceAll('&amp;', '&');
  expect(page).toContain(SUMMARY);
  for (const { title, text } of PRIVACY) {
    expect(page).toContain(`<h2>${title}</h2>`);
    for (const piece of text.flat()) {
      if (typeof piece === 'string') expect(page).toContain(piece);
      else expect(page).toContain(`<a href="${piece[1]}">${piece[0]}</a>`);
    }
  }
  const said = JSON.stringify(PRIVACY);
  for (const word of ['Firebase', 'GitHub', 'local network', CONTACT]) expect(said).toContain(word);
});

test('the page for a wrong address finds its files from anywhere', () => {
  const page = files.get('404.html')!;
  const links = [...page.matchAll(/(?:href|src)="([^"]+)"/g)].map(([, link]) => link!);
  expect(links.length).toBeGreaterThan(3);
  for (const link of links) expect(link).toMatch(/^\//);
  expect(page).toContain('Not in the word list');
});

test('the code never turns text into HTML', () => {
  const walk = (folder: string): string[] => readdirSync(new URL(`../${folder}`, import.meta.url), { withFileTypes: true })
    .flatMap((entry) => (entry.isDirectory() ? walk(`${folder}/${entry.name}`) : [`${folder}/${entry.name}`]));
  for (const name of walk('src').filter((file) => file.endsWith('.ts'))) {
    expect(read(name), name).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function|DOMParser/);
  }
});

test('the address is the same everywhere', () => {
  const { hostname } = new URL(SITE);
  expect(read('public/CNAME').trim()).toBe(hostname);
  expect(read('public/robots.txt')).toContain(`Sitemap: ${SITE}sitemap.xml`);
  const listed = [...files.get('sitemap.xml')!.matchAll(/<loc>(.+)<\/loc>/g)].map(([, address]) => address);
  expect(listed).toEqual(ROUTES.filter((route) => !PRIVATE.includes(route)).map((route) => (route === 'home' ? SITE : `${SITE}${route}/`)));
});

test('publishing only runs steps that can’t change underneath it', () => {
  const workflow = read('.github/workflows/deploy.yml');
  const actions = [...workflow.matchAll(/uses: (\S+)/g)].map(([, action]) => action!);
  expect(actions.length).toBeGreaterThan(3);
  for (const action of actions) expect(action).toMatch(/^actions\/[\w-]+@[0-9a-f]{40}$/);
  expect(workflow).toMatch(/^permissions: \{\}$/m);
  expect(workflow).toContain('persist-credentials: false');
  expect(workflow).toContain('npm ci --ignore-scripts');
  expect(workflow).not.toMatch(/secrets\.|pull_request_target/);
});
