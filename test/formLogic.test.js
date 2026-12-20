import { describe, it, expect, vi } from 'vitest';
import { formLogicFn } from '../src/components/formLogic.js';

describe('formLogic toString fix', () => {
  it('includes parseSurgeConfigInput definition in toString output', () => {
    const fnString = formLogicFn.toString();

    expect(fnString).toContain('parseSurgeConfigInput');
    expect(fnString).toMatch(/(?:const|var|let)\s+parseSurgeConfigInput\s*=/);
    expect(fnString).toMatch(/(?:const|var|let)\s+parseSurgeValue\s*=/);
    expect(fnString).toMatch(/(?:const|var|let)\s+convertSurgeIniToJson\s*=/);
  });

  it('does not contain __name calls that break in browser runtime', () => {
    const fnString = formLogicFn.toString();
    expect(fnString).not.toMatch(/^\s*function\s+[A-Za-z0-9_]+\b/m);
  });

  it('formData() returns a valid Alpine data object without dead accordion state', () => {
    const fakeWindow = { APP_TRANSLATIONS: {}, PREDEFINED_RULE_SETS: {} };
    const fn = new Function('window', '(' + formLogicFn.toString() + ')(); return window;');
    const result = fn(fakeWindow);
    const data = result.formData();
    expect(typeof data.submitForm).toBe('function');
    expect(typeof data.previewNodes).toBe('function');
    expect(typeof data.generateRandomShortCode).toBe('function');
    expect(data.accordionSections).toBeUndefined();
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

  it('distinguishes same-origin SubSinker short links from external airport /s/<token> URLs and protects private-mode client imports', async () => {
    const sep = ':' + '//';
    const hostOrig = 'https' + sep + 'sub.example.com';
    const airportSub = 'https' + sep + 'airport.other.com/s/secretToken123';
    const fetchMock = vi.fn(async () => new Response('自定义订阅路径须为 24–128 位', { status: 400 }));
    const storage = { setItem: vi.fn() };
    const fakeWindow = { APP_TRANSLATIONS: {}, location: { origin: hostOrig, href: hostOrig } };
    const run = new Function('window', 'fetch', 'localStorage', 'alert', '(' + formLogicFn.toString() + ')(); return window.formData();');
    const data = run(fakeWindow, fetchMock, storage, vi.fn());

    // Foreign airport /s/<token> must NOT be mistaken for a SubSinker short link
    expect(data.isSubscriptionUrl(airportSub)).toBe(false);
    expect(data.isSubscriptionUrl(`${hostOrig}/c/0123456789abcdef0123456789abcdef`)).toBe(true);

    // Random 32-char token uses human-friendly 'SubSinker' profile name instead of hex hash
    const generatedToken = data.generateRandomShortCode();
    expect(generatedToken).toMatch(/^[a-f0-9]{32}$/);
    expect(data.getReadableProfileName()).toBe('SubSinker');

    // In privateMode, HTTP 400 on invalid shortCode must abort importToClient rather than launching Basic-Auth raw URL
    data.customShortCode = 'too-short';
    data.generatedLinks = { clash: `${hostOrig}/clash?config=protected` };
    await data.importToClient('clash');
    expect(fakeWindow.location.href).toBe(hostOrig);
    expect(data.validationMessage).toContain('24–128 位');
  });

  it('auto-shortens before client deep-link import, generates offline multi-mode QR SVG, and probes/removes dead nodes via local Clash API', async () => {
    const sep = ':' + '//';
    const hostOrig = 'https' + sep + 'example.com';
    const localApi = 'http' + sep + '127.0.0.1:9090';
    const code = '0123456789abcdef0123456789abcdef';

    const fetchMock = vi.fn(async (url, opts) => {
      const u = String(url);
      if (u.endsWith('/shorten-v2')) return new Response(code);
      if (u === `${localApi}/version`) return Response.json({ meta: true, version: 'v1.19.32' });
      if (u === `${localApi}/configs` && (!opts || !opts.method)) return Response.json({ mode: 'rule', 'mixed-port': 7890 });
      if (u === `${localApi}/configs?force=true` && opts?.method === 'PUT') return new Response(null, { status: 204 });
      if (u === `${localApi}/proxies`) {
        return Response.json({
          proxies: {
            'JP-Alive': { name: 'JP-Alive', type: 'Hysteria2' },
            'US-Dead': { name: 'US-Dead', type: 'Shadowsocks' }
          }
        });
      }
      if (u.includes('/proxies/JP-Alive/delay')) return Response.json({ delay: 88 });
      if (u.includes('/proxies/US-Dead/delay')) return new Response('timeout', { status: 504 });
      if (u.startsWith(`${hostOrig}/clash?`)) return new Response('proxies: []');
      return new Response('not found', { status: 404 });
    });

    const storage = { setItem: vi.fn(), getItem: vi.fn(() => '') };
    const fakeWindow = { APP_TRANSLATIONS: {}, location: { origin: hostOrig, href: hostOrig } };
    const run = new Function('window', 'fetch', 'localStorage', 'alert', '(' + formLogicFn.toString() + ')(); return window.formData();');
    const data = run(fakeWindow, fetchMock, storage, vi.fn());

    data.customShortCode = code;
    data.generatedLinks = { clash: `${hostOrig}/clash?config=long-payload` };

    await data.importToClient('clash');
    expect(data.shortenedLinks.clash).toBe(`${hostOrig}/c/${code}`);
    expect(fakeWindow.location.href).toContain(encodeURIComponent(`${hostOrig}/c/${code}`));
    expect(fakeWindow.location.href).toContain('&name=SubSinker');
    expect(fakeWindow.location.href.startsWith('clash' + sep + 'install-config?url=')).toBe(true);

    await data.importToClient('clash', 'flclash');
    expect(fakeWindow.location.href.startsWith('flclash' + sep + 'install-config?url=')).toBe(true);

    await data.openQrModal('Clash 订阅', 'clash');
    expect(data.qrModalOpen).toBe(true);
    expect(data.qrModalUrl).toBe(`${hostOrig}/c/${code}`);
    expect(data.qrSvgHtml).toContain('<svg');
    data.updateQrModalMode('flclash');
    expect(data.qrModalUrl.startsWith('flclash' + sep + 'install-config?url=')).toBe(true);
    expect(data.qrModalUrl).toContain('&name=SubSinker');
    expect(data.qrSvgHtml).toContain('<svg');

    data.localClashApiUrl = localApi;
    data.input = ['hy2' + sep + 'a@node.example.com:443#JP-Alive', 'ss' + sep + 'b@node.example.com:443#US-Dead'].join('\n');
    await data.pushConfigToLocalClash();
    expect(data.localClashConnected).toBe(true);

    data.previewData = {
      nodeCount: 2,
      nodes: [
        { name: 'JP-Alive', removableSingle: true, startLine: 1, endLine: 1, isInfoHint: false },
        { name: 'US-Dead', removableSingle: true, startLine: 2, endLine: 2, isInfoHint: false }
      ]
    };
    await data.probeNodesViaLocalClash();
    expect(data.nodeDelayMap['JP-Alive']).toBe(88);
    expect(data.nodeDelayMap['US-Dead']).toBe(-1);
    expect(data.getDeadRemovableNodes()).toHaveLength(1);

    data.removeDeadProbedNodes();
    expect(data.input).toBe('hy2' + sep + 'a@node.example.com:443#JP-Alive');
  });
});
