import { describe, it, expect, vi } from 'vitest';
import { formLogicFn } from '../src/components/formLogic.js';

describe('formLogic toString fix', () => {
  it('includes parseSurgeConfigInput definition in toString output', () => {
    const fnString = formLogicFn.toString();

    // Verify the function references parseSurgeConfigInput
    expect(fnString).toContain('parseSurgeConfigInput');

    // Verify the arrow function definitions ARE included
    expect(fnString).toMatch(/(?:const|var|let)\s+parseSurgeConfigInput\s*=/);
    expect(fnString).toMatch(/(?:const|var|let)\s+parseSurgeValue\s*=/);
    expect(fnString).toMatch(/(?:const|var|let)\s+convertSurgeIniToJson\s*=/);
  });

  it('does not contain __name calls that break in browser runtime', () => {
    const fnString = formLogicFn.toString();
    // Ensure no function declarations that esbuild would inject __name() for
    expect(fnString).not.toMatch(/^\s*function\s+parseSurgeValue\b/m);
    expect(fnString).not.toMatch(/^\s*function\s+convertSurgeIniToJson\b/m);
    expect(fnString).not.toMatch(/^\s*function\s+parseSurgeConfigInput\b/m);
  });

  it('formData() returns a valid Alpine data object', () => {
    // Simulate browser global environment using Function constructor
    const fakeWindow = { APP_TRANSLATIONS: {}, PREDEFINED_RULE_SETS: {} };
    const fn = new Function('window', '(' + formLogicFn.toString() + ')(); return window;');
    const result = fn(fakeWindow);
    const data = result.formData();
    expect(typeof data.submitForm).toBe('function');
    expect(typeof data.toggleAccordion).toBe('function');
    expect(data.showAdvanced).toBe(false);
  });

  it('writes once for all formats and reuses the saved subscription path', async () => {
    const code = '0123456789abcdef0123456789abcdef';
    const fetchMock = vi.fn(async () => new Response(code));
    const storage = { setItem: vi.fn() };
    const fakeWindow = { APP_TRANSLATIONS: {}, PREDEFINED_RULE_SETS: {}, location: { origin: 'https://example.com' } };
    const fn = new Function('window', 'fetch', 'localStorage', 'alert', '(' + formLogicFn.toString() + ')(); return window;');
    const data = fn(fakeWindow, fetchMock, storage, vi.fn()).formData();
    data.generatedLinks = Object.fromEntries(['xray', 'singbox', 'clash', 'surge'].map(type => [type, `https://example.com/${type}?config=test`]));
    await data.shortenLinks();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][1].method).toBe('POST');
    expect(data.shortenedLinks.clash).toBe(`https://example.com/c/${code}`);
    expect(data.shortenedLinks.singbox).toBe(`https://example.com/b/${code}`);
    expect(storage.setItem).toHaveBeenCalledWith('customShortCode', code);
    data.shortenedLinks = null;
    data.generatedLinks.clash = 'https://example.com/clash?config=updated';
    await data.shortenLinks();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ url: data.generatedLinks.clash, shortCode: code });
    expect(data.shortenedLinks.clash).toBe(`https://example.com/c/${code}`);
  });

  it('validates inline node-pool mode, normalizes legacy smart URLs, and publishes only the Clash format', async () => {
    const sep = ':' + '//';
    const hostOrig = 'https' + sep + 'example.com';
    const code = '0123456789abcdef0123456789abcdef';
    const fetchMock = vi.fn(async url => url === '/clash/validate'
      ? Response.json({ nodeCount: 2, warnings: ['已合并 2 个节点'] }) : new Response(code));
    const storage = { setItem: vi.fn() };
    const fakeWindow = { APP_TRANSLATIONS: {}, location: { origin: hostOrig } };
    const run = new Function('window', 'fetch', 'localStorage', 'alert', '(' + formLogicFn.toString() + ')(); return window.formData();');
    const data = run(fakeWindow, fetchMock, storage, vi.fn());
    data.clashMode = 'inline';
    data.input = 'hy2' + sep + 'synthetic@node.example.com:443#JP';
    await data.submitForm();
    expect(Object.keys(data.generatedLinks)).toEqual(['clash']);
    expect(new URL(data.generatedLinks.clash).searchParams.get('clash_mode')).toBe('inline');
    expect(data.validationMessage).toContain('已合并 2 个节点');
    await data.shortenLinks();
    expect(Object.keys(data.shortenedLinks)).toEqual(['clash']);
    data.populateFormFromUrl(new URL(hostOrig + '/clash?config=test&clash_mode=smart'));
    expect(data.clashMode).toBe('inline');
  });

  it('does not leave a publishable old result after a failed preflight', async () => {
    const fetchMock = vi.fn(async () => new Response('来源不可用', { status: 422 }));
    const fakeWindow = { APP_TRANSLATIONS: {}, location: { origin: 'https://example.com' } };
    const run = new Function('window', 'fetch', 'alert', '(' + formLogicFn.toString() + ')(); return window.formData();');
    const data = run(fakeWindow, fetchMock, vi.fn());
    data.clashMode = 'smart';
    data.generatedLinks = { clash: 'https://example.com/old' };
    await data.submitForm();
    expect(data.generatedLinks).toBeNull();
    expect(data.validationMessage).toBe('来源不可用');
    expect(data.loading).toBe(false);
  });

  it('discards a preflight result after the user edits its input', async () => {
    let resolve;
    const fetchMock = vi.fn(() => new Promise(done => { resolve = done; }));
    const fakeWindow = { APP_TRANSLATIONS: {}, location: { origin: 'https://example.com' } };
    const run = new Function('window', 'fetch', 'alert', '(' + formLogicFn.toString() + ')(); return window.formData();');
    const data = run(fakeWindow, fetchMock, vi.fn());
    data.clashMode = 'smart';
    data.input = 'original';
    const pending = data.submitForm();
    data.input = 'edited';
    resolve(Response.json({ nodeCount: 1, warnings: [] }));
    await pending;
    expect(data.generatedLinks).toBeNull();
  });
});
