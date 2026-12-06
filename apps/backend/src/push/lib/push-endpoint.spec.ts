import { parse as legacyParse } from 'url';
import {
  endpointHost,
  isAllowedPushEndpoint,
  normalizePushEndpoint,
} from './push-endpoint';

const ADMITTED: Array<[string, string]> = [
  [
    'https://fcm.googleapis.com/fcm/send/x',
    'https://fcm.googleapis.com/fcm/send/x',
  ],
  ['https://web.push.apple.com/x', 'https://web.push.apple.com/x'],
  [
    'https://wns2-par02p.notify.windows.com/w/?token=x',
    'https://wns2-par02p.notify.windows.com/w/?token=x',
  ],
  [
    'https://updates.push.services.mozilla.com/wpush/v2/x',
    'https://updates.push.services.mozilla.com/wpush/v2/x',
  ],
  // Variantes de escritura: se admiten, pero se guardan y se envían en forma canónica.
  ['https://fcm.googleapis.com:443/x', 'https://fcm.googleapis.com/x'],
  ['https://FCM.GOOGLEAPIS.COM/x', 'https://fcm.googleapis.com/x'],
];

const REJECTED = [
  'http://fcm.googleapis.com/x',
  'https://fcm.googleapis.com.evil.com/x',
  'https://evilfcm.googleapis.com.attacker.io/x',
  'https://evilfcm.googleapis.com/x',
  'https://127.0.0.1/x',
  'https://2130706433/x',
  'https://[::1]/x',
  'https://fcm.googleapis.com:8443/x',
  'https://user@fcm.googleapis.com/x',
  'https://user:pass@fcm.googleapis.com/x',
  'https://xn--fcm-xxx.googleapis.com/x',
  'https://fcm.googleapis.com./x',
  'https://googleapis.com/x',
  'https://example.com/x',
  'ftp://fcm.googleapis.com/x',
  'javascript:alert(1)',
  'no es una url',
  '',
  // Diferencial de parser (revisión de security de T-0037): WHATWG `URL` valida un host y
  // `url.parse()` (el que usa `web-push`) conectaría a otro.
  'https:fcm.googleapis.com/x', // url.parse → hostname null → localhost
  'https:/fcm.googleapis.com/x',
  'https:\\\\fcm.googleapis.com/x',
  'https://a.com%2Ex.fcm.googleapis.com/x', // url.parse → a.com
  'https://fcm.googleapis.com\\@a.com/x',
  'https://a。x.fcm.googleapis.com/x', // punto ideográfico
  'https://fc­m.googleapis.com/x', // guion blando
  'https://fcm.googleapis.com/x y',
  'https://fcm.googleapis.com/\tx',
  ' https://fcm.googleapis.com/x',
  'HTTPS://fcm.googleapis.com/x',
];

describe('normalizePushEndpoint (SEC-38, D-259)', () => {
  it.each(ADMITTED)('admite %s como %s', (url, canonical) => {
    expect(normalizePushEndpoint(url)).toBe(canonical);
  });

  it.each(REJECTED)('rechaza %s', (url) => {
    expect(normalizePushEndpoint(url)).toBeNull();
  });

  it.each(ADMITTED.map(([, c]) => c))(
    'en la forma canónica %s los dos parsers leen el mismo host',
    (canonical) => {
      expect(legacyParse(canonical).hostname).toBe(new URL(canonical).hostname);
    },
  );

  it('rechaza lo que no es texto y lo que pasa de 1024 caracteres', () => {
    expect(normalizePushEndpoint(undefined)).toBeNull();
    expect(normalizePushEndpoint(null)).toBeNull();
    expect(normalizePushEndpoint(42)).toBeNull();
    const long = `https://fcm.googleapis.com/${'a'.repeat(1024)}`;
    expect(normalizePushEndpoint(long)).toBeNull();
    const ok = `https://fcm.googleapis.com/${'a'.repeat(1024 - 27)}`;
    expect(ok.length).toBe(1024);
    expect(normalizePushEndpoint(ok)).toBe(ok);
  });
});

describe('isAllowedPushEndpoint (antes de cada envío)', () => {
  it('solo admite la forma canónica tal cual', () => {
    expect(isAllowedPushEndpoint('https://fcm.googleapis.com/x')).toBe(true);
    expect(isAllowedPushEndpoint('https://fcm.googleapis.com:443/x')).toBe(
      false,
    );
    expect(isAllowedPushEndpoint('https://FCM.GOOGLEAPIS.COM/x')).toBe(false);
  });

  it.each(REJECTED)('rechaza %s', (url) => {
    expect(isAllowedPushEndpoint(url)).toBe(false);
  });
});

describe('endpointHost', () => {
  it('devuelve solo el host', () => {
    expect(endpointHost('https://fcm.googleapis.com/fcm/send/secreto')).toBe(
      'fcm.googleapis.com',
    );
    expect(endpointHost('basura')).toBe('');
  });
});
