const crypto = require('crypto');

let tokenCache = { accessToken: null, expiresAt: 0 };

function envTruthy(name) {
  const v = String(process.env[name] || '').trim().toLowerCase();
  return v === '1' || v === 'true' || v === 'yes';
}

function getVippsEnv() {
  return {
    clientId: String(process.env.VIPPS_CLIENT_ID || '').trim(),
    clientSecret: String(process.env.VIPPS_CLIENT_SECRET || '').trim(),
    subscriptionKey: String(process.env.VIPPS_SUBSCRIPTION_KEY || '').trim(),
    msn: String(process.env.VIPPS_MSN || '').trim(),
    webhookSecret: String(process.env.VIPPS_WEBHOOK_SECRET || '').trim(),
    useTestMode: envTruthy('VIPPS_USE_TEST_MODE') || process.env.NODE_ENV !== 'production',
  };
}

function isVippsConfigured() {
  const e = getVippsEnv();
  return Boolean(e.clientId && e.clientSecret && e.subscriptionKey && e.msn);
}

function apiBaseUrl() {
  const { useTestMode } = getVippsEnv();
  return useTestMode ? 'https://apitest.vipps.no' : 'https://api.vipps.no';
}

function systemHeaders() {
  return {
    'Vipps-System-Name': 'snedkerguiden',
    'Vipps-System-Version': '1.0.0',
    'Vipps-System-Plugin-Name': 'snedkerguiden-cms',
    'Vipps-System-Plugin-Version': '1.0.0',
  };
}

async function getAccessToken() {
  if (!isVippsConfigured()) {
    throw new Error('Vipps/MobilePay API er ikke konfigureret (manglende miljøvariabler).');
  }
  const now = Date.now();
  if (tokenCache.accessToken && tokenCache.expiresAt > now + 30_000) {
    return tokenCache.accessToken;
  }
  const e = getVippsEnv();
  const res = await fetch(`${apiBaseUrl()}/accesstoken/get`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      client_id: e.clientId,
      client_secret: e.clientSecret,
      'Ocp-Apim-Subscription-Key': e.subscriptionKey,
      'Merchant-Serial-Number': e.msn,
    },
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`Vipps token: ugyldigt svar (${res.status})`);
  }
  if (!res.ok || !data.access_token) {
    throw new Error(data.error || data.error_description || `Vipps token fejlede (${res.status})`);
  }
  const expiresIn = Number(data.expires_in) || 3600;
  tokenCache = {
    accessToken: data.access_token,
    expiresAt: now + expiresIn * 1000,
  };
  return tokenCache.accessToken;
}

function normalizePhoneMsisdn(phone) {
  let digits = String(phone || '').replace(/\D/g, '');
  if (digits.startsWith('45') && digits.length === 10) return digits;
  if (digits.length === 8) return `45${digits}`;
  if (digits.length >= 10) return digits;
  return null;
}

/**
 * @param {{ orderId: string, amountOre: number, returnUrl: string, description: string, phone?: string }} params
 */
async function createEpayment({ orderId, amountOre, returnUrl, description, phone }) {
  const token = await getAccessToken();
  const e = getVippsEnv();
  const body = {
    amount: {
      currency: 'DKK',
      value: amountOre,
    },
    paymentMethod: {
      type: 'WALLET',
    },
    reference: orderId,
    paymentDescription: description,
    returnUrl,
    userFlow: 'WEB_REDIRECT',
  };
  const msisdn = normalizePhoneMsisdn(phone);
  if (msisdn) {
    body.customer = { phoneNumber: msisdn };
  }

  const res = await fetch(`${apiBaseUrl()}/epayment/v1/payments`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      'Ocp-Apim-Subscription-Key': e.subscriptionKey,
      'Merchant-Serial-Number': e.msn,
      'Idempotency-Key': orderId,
      ...systemHeaders(),
    },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`Vipps create payment: ugyldigt svar (${res.status})`);
  }
  if (!res.ok) {
    const msg = data.detail || data.title || data.errorMessage || text.slice(0, 200);
    throw new Error(`Vipps create payment fejlede (${res.status}): ${msg}`);
  }
  const redirectUrl = data.redirectUrl || data.redirect_url;
  if (!redirectUrl) {
    throw new Error('Vipps returnerede ingen redirectUrl.');
  }
  return { redirectUrl, reference: data.reference || orderId };
}

function mobilePayDeepLink({ mobilePayNumber, amountDkk, reference }) {
  const digits = String(mobilePayNumber || '').replace(/\D/g, '');
  if (!digits) return null;
  const amount = Number(amountDkk).toFixed(2);
  const comment = encodeURIComponent(String(reference || ''));
  return `mobilepay://send?phone=${digits}&amount=${amount}&comment=${comment}`;
}

function sha256Base64(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('base64');
}

function parseAuthorizationSignature(authHeader) {
  if (!authHeader || !authHeader.startsWith('HMAC-SHA256 ')) return null;
  const match = authHeader.match(/Signature=([^&\s]+)/);
  return match ? match[1] : null;
}

/**
 * Verify Vipps Webhooks API HMAC per official docs.
 * @param {import('http').IncomingMessage} req
 * @param {Buffer|string} rawBody
 * @param {string} [secretOverride]
 */
function verifyWebhookRequest(req, rawBody, secretOverride) {
  const secret = secretOverride || getVippsEnv().webhookSecret;
  if (!secret) return { ok: false, error: 'VIPPS_WEBHOOK_SECRET not configured' };

  const date = req.headers['x-ms-date'];
  const contentHashHeader = req.headers['x-ms-content-sha256'];
  const authHeader = req.headers.authorization || '';
  const host = req.headers.host || '';
  if (!date || !contentHashHeader || !authHeader) {
    return { ok: false, error: 'Missing webhook authentication headers' };
  }

  const bodyBuf = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody || ''), 'utf8');
  const computedHash = sha256Base64(bodyBuf);
  if (computedHash !== contentHashHeader) {
    return { ok: false, error: 'Content hash mismatch' };
  }

  const pathAndQuery = req.originalUrl || req.url || '';
  const signedString = `POST\n${pathAndQuery}\n${date};${host};${contentHashHeader}`;
  const expectedSig = crypto.createHmac('sha256', secret).update(signedString, 'utf8').digest('base64');
  const receivedSig = parseAuthorizationSignature(authHeader);
  if (!receivedSig || receivedSig !== expectedSig) {
    return { ok: false, error: 'Invalid signature' };
  }
  return { ok: true };
}

function isPaidWebhookEvent(payload) {
  if (!payload || payload.success !== true) return false;
  const name = String(payload.name || '').toUpperCase();
  return name === 'AUTHORIZED' || name === 'CAPTURED';
}

/** Reset token cache (tests). */
function _resetTokenCacheForTests() {
  tokenCache = { accessToken: null, expiresAt: 0 };
}

module.exports = {
  getVippsEnv,
  isVippsConfigured,
  apiBaseUrl,
  getAccessToken,
  createEpayment,
  mobilePayDeepLink,
  verifyWebhookRequest,
  isPaidWebhookEvent,
  normalizePhoneMsisdn,
  _resetTokenCacheForTests,
};