/** Descripteur prudent d'un contexte de navigation, sans prétendre identifier le matériel. */
export type SessionDeviceDescription = {
  name: string;
  browser: string;
  operatingSystem: string;
  kind: 'browser' | 'pwa' | 'unknown';
};

function androidModel(userAgent: string): string | null {
  const match = userAgent.match(/Android[^;)]*;\s*([^;)]+?)(?:\s+Build[\/]?[^)]*)?[;)]/i);
  const model = match?.[1]?.trim();
  return model && model.length <= 40 ? model : null;
}

export function describeSessionDevice(userAgent: string, kind: SessionDeviceDescription['kind'] = 'browser'): SessionDeviceDescription {
  const ua = userAgent.trim();
  const browser = /Edg\//i.test(ua)
    ? 'Edge'
    : /SamsungBrowser/i.test(ua)
      ? 'Samsung Internet'
      : /Firefox\//i.test(ua)
        ? 'Firefox'
        : /CriOS\//i.test(ua) || /Chrome\//i.test(ua)
          ? 'Chrome'
          : /Safari\//i.test(ua)
            ? 'Safari'
            : 'Navigateur';

  let operatingSystem = 'système non détecté';
  if (/iPhone/i.test(ua)) operatingSystem = 'iOS, iPhone';
  else if (/iPad/i.test(ua)) operatingSystem = 'iPadOS, iPad';
  else if (/Android/i.test(ua)) operatingSystem = androidModel(ua) ?? (/Tablet|SM-T|GT-P/i.test(ua) ? 'Android, tablette' : 'Android');
  else if (/Windows/i.test(ua)) operatingSystem = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(ua)) operatingSystem = 'macOS';
  else if (/Linux/i.test(ua)) operatingSystem = 'Linux';

  return {
    name: `${browser} sur ${operatingSystem}`,
    browser,
    operatingSystem,
    kind,
  };
}

/** Le cookie est aléatoire ; sa valeur ne doit jamais devenir une identité lisible. */
export function deviceCookieIsUsable(value: string | undefined): value is string {
  return Boolean(value && /^[A-Za-z0-9_-]{32,128}$/.test(value));
}
