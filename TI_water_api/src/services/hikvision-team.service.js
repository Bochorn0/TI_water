const DEFAULT_BASE = 'https://ius.hikcentralconnect.com';
const PAGE_SIZE = 200;

let session = null;

function baseUrl() {
  return (process.env.HIKVISION_API_BASE || DEFAULT_BASE).replace(/\/$/, '');
}

function hermosilloToday() {
  const local = new Date(Date.now() - 7 * 60 * 60 * 1000);
  return local.toISOString().slice(0, 10);
}

function assertDay(value, label) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const error = new Error(`${label} debe tener formato YYYY-MM-DD`);
    error.status = 400;
    throw error;
  }
}

function rangeWindow({ date, from, to } = {}) {
  let start = from || date || hermosilloToday();
  let end = to || from || date || start;
  assertDay(start, 'La fecha inicial');
  assertDay(end, 'La fecha final');
  if (start > end) {
    const swap = start;
    start = end;
    end = swap;
  }
  const span = Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86400000);
  if (span > 61) {
    const error = new Error('El periodo no puede ser mayor a 62 días');
    error.status = 400;
    throw error;
  }
  return {
    from: start,
    to: end,
    beginTime: `${start}T00:00:00-07:00`,
    endTime: `${end}T23:59:59-07:00`,
  };
}

async function hikvisionPost(url, body, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Token = token;
  const response = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || (payload.errorCode && payload.errorCode !== '0')) {
    const error = new Error(payload.message || payload.errorMsg || 'Hik-Connect rechazó la consulta');
    error.status = response.ok ? 502 : response.status;
    throw error;
  }
  return payload;
}

async function getSession() {
  if (session && session.expiresAtMs > Date.now() + 60_000) return session;

  const appKey = process.env.HIKVISION_API_KEY;
  const secretKey = process.env.HIKVISION_API_SECRET;
  if (!appKey || !secretKey) {
    const error = new Error('Hik-Connect Team no está configurado en el servidor');
    error.status = 503;
    throw error;
  }

  const payload = await hikvisionPost(`${baseUrl()}/api/hccgw/platform/v1/token/get`, { appKey, secretKey });
  const data = payload.data || {};
  const expiresAtMs = Number(data.expireTime) > 10_000_000_000
    ? Number(data.expireTime)
    : Number(data.expireTime) * 1000;

  session = {
    token: data.accessToken,
    areaDomain: String(data.areaDomain || baseUrl()).replace(/\/$/, ''),
    expiresAtMs: Number.isFinite(expiresAtMs) ? expiresAtMs : Date.now() + 60 * 60 * 1000,
  };
  return session;
}

async function teamPost(path, body) {
  const current = await getSession();
  return hikvisionPost(`${current.areaDomain}${path}`, body, current.token);
}

function personName(baseInfo = {}) {
  return [baseInfo.firstName, baseInfo.lastName].filter(Boolean).join(' ') || baseInfo.fullName || '';
}

function mapPunch(record) {
  const baseInfo = record.personInfo?.baseInfo || {};
  return {
    id: record.recordGuid || `${record.deviceTime || ''}-${baseInfo.personCode || ''}`,
    time: record.deviceTime || record.occurTime || '',
    name: personName(baseInfo),
    personCode: baseInfo.personCode || baseInfo.employeeNo || '',
    deviceName: record.deviceName || '',
    accepted: record.swipeAuthResult === 1,
  };
}

export async function listPunches({ date, from, to } = {}) {
  const window = rangeWindow({ date, from, to });
  const punches = [];
  let pageIndex = 1;
  let total = 0;

  do {
    const payload = await teamPost('/api/hccgw/acs/v1/event/certificaterecords/search', {
      pageIndex,
      pageSize: PAGE_SIZE,
      searchCriteria: {
        beginTime: window.beginTime,
        endTime: window.endTime,
        type: 0,
        swipeAuthResult: 0,
        searchType: 0,
      },
    });
    const data = payload.data || {};
    total = Number(data.totalNum) || 0;
    const page = data.recordList || [];
    punches.push(...page.map(mapPunch));
    pageIndex += 1;
    if (page.length < PAGE_SIZE) break;
  } while (punches.length < total && pageIndex <= 20);

  return { from: window.from, to: window.to, total, punches };
}

export async function listPeople() {
  const payload = await teamPost('/api/hccgw/person/v1/persons/list', { pageIndex: 1, pageSize: 100 });
  const people = [];
  for (const row of payload.data?.personList || []) {
    const personId = row.personInfo?.personId;
    const detail = personId
      ? await teamPost('/api/hccgw/person/v1/persons/get', { personId })
      : { data: row };
    const info = detail.data?.personInfo || {};
    people.push({
      name: personName(info),
      personCode: info.personCode || '',
      fingers: Array.isArray(detail.data?.fingerList) ? detail.data.fingerList.length : 0,
      hasFace: Boolean(info.headPicUrl),
    });
  }
  return { people };
}
