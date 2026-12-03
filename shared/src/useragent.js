// Parser mínimo de user-agent (suficiente para estadísticas generales).
const BOT_RE =
  /bot|crawl|spider|slurp|facebookexternalhit|preview|headless|lighthouse|curl|wget|python-requests/i;

export function isBot(ua = '') {
  return !ua || BOT_RE.test(ua);
}

export function parseUA(ua = '') {
  let browser = 'otro';
  if (/Edg\//.test(ua)) browser = 'Edge';
  else if (/OPR\/|Opera/.test(ua)) browser = 'Opera';
  else if (/Firefox\//.test(ua)) browser = 'Firefox';
  else if (/Chrome\//.test(ua)) browser = 'Chrome';
  else if (/Safari\//.test(ua)) browser = 'Safari';

  let os = 'otro';
  if (/Windows/.test(ua)) os = 'Windows';
  else if (/Android/.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iOS/.test(ua)) os = 'iOS';
  else if (/Mac OS X/.test(ua)) os = 'macOS';
  else if (/Linux/.test(ua)) os = 'Linux';

  let device = 'desktop';
  if (/iPad|Tablet/.test(ua)) device = 'tablet';
  else if (/Mobi|iPhone|Android/.test(ua)) device = 'mobile';

  return { browser, os, device };
}
