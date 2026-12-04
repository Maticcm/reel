function userAgentContains(key: string): boolean {
  if (typeof navigator === 'undefined') {
    return false;
  }

  return (navigator.userAgent || '').includes(key);
}

export function supportsMediaSource(): boolean {
  return typeof globalThis.MediaSource !== 'undefined';
}

export function isFirefox(): boolean {
  return userAgentContains('Firefox/');
}

export function isEdge(): boolean {
  return userAgentContains('Edg/') || userAgentContains('Edge/');
}

export function isChromiumBased(): boolean {
  return userAgentContains('Chrome');
}

export function isChrome(): boolean {
  return userAgentContains('Chrome') && !isEdge() && !isWebOS();
}

export function isApple(): boolean {
  if (typeof navigator === 'undefined') {
    return false;
  }

  return (navigator.vendor || '').includes('Apple') && !isTizen();
}

export function safariVersion(): number | undefined {
  if (!isApple() || typeof navigator === 'undefined') {
    return undefined;
  }

  const ua = navigator.userAgent || '';
  const versionMatch = /Version\/(\d+)/.exec(ua);

  if (versionMatch?.[1]) {
    return Number.parseInt(versionMatch[1], 10);
  }

  const osMatch = /OS (\d+)(?:_\d+)?/.exec(ua);

  if (osMatch?.[1]) {
    return Number.parseInt(osMatch[1], 10);
  }

  return undefined;
}

export function isTizen(): boolean {
  return userAgentContains('Tizen');
}

export function isTizen2(): boolean {
  return userAgentContains('Tizen 2');
}

export function isTizen3(): boolean {
  return userAgentContains('Tizen 3');
}

export function isTizen4(): boolean {
  return userAgentContains('Tizen 4');
}

export function isTizen5(): boolean {
  return userAgentContains('Tizen 5');
}

export function isTizen55(): boolean {
  return userAgentContains('Tizen 5.5');
}

export function isWebOS(): boolean {
  return userAgentContains('Web0S');
}

export function isWebOS1(): boolean {
  return isWebOS() && userAgentContains('AppleWebKit/537') && !userAgentContains('Chrome/');
}

export function isWebOS2(): boolean {
  return isWebOS() && userAgentContains('AppleWebKit/538') && !userAgentContains('Chrome/');
}

export function isWebOS3(): boolean {
  return isWebOS() && userAgentContains('Chrome/38');
}

export function isWebOS4(): boolean {
  return isWebOS() && userAgentContains('Chrome/53');
}

export function isWebOS5(): boolean {
  return isWebOS() && userAgentContains('Chrome/68');
}

export function isAndroid(): boolean {
  return userAgentContains('Android');
}

export function isMobile(): boolean {
  if (typeof navigator === 'undefined') {
    return false;
  }

  const ua = navigator.userAgent || '';

  if (/iPhone|iPad|iPod|Android/.test(ua)) {
    return true;
  }

  return isApple() && navigator.maxTouchPoints > 1;
}

export function isTv(): boolean {
  return isTizen() || isWebOS();
}

export function isPs4(): boolean {
  return userAgentContains('playstation 4');
}

export function isXbox(): boolean {
  return userAgentContains('xbox');
}
