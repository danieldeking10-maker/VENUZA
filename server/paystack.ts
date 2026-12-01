import { createHmac, timingSafeEqual } from 'crypto';

interface PaystackApiResponse<T> {
  status: boolean;
  message: string;
  data: T;
}

export interface PaystackInitializeResult {
  authorization_url: string;
  access_code: string;
  reference: string;
}

export interface PaystackVerifiedTransaction {
  id: number;
  status: string;
  reference: string;
  amount: number;
  currency: string;
  gateway_response: string;
}

function getSecretKey(): string {
  const key = process.env.PAYSTACK_SECRET_KEY;
  if (!key) throw new Error('Paystack is not configured. Add PAYSTACK_SECRET_KEY to the server environment.');
  return key;
}

async function paystackRequest<T>(path: string, init: RequestInit): Promise<T> {
  const response = await fetch(`https://api.paystack.co${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${getSecretKey()}`,
      'Content-Type': 'application/json',
      ...init.headers,
    },
  });
  const payload = (await response.json()) as PaystackApiResponse<T>;
  if (!response.ok || !payload.status) {
    throw new Error(`Paystack request failed: ${payload.message || response.statusText}`);
  }
  return payload.data;
}

export function initializePaystackTransaction(input: {
  email: string;
  reference: string;
  amountMinor: number;
  currency: string;
  callbackUrl: string;
  metadata: Record<string, string>;
}): Promise<PaystackInitializeResult> {
  return paystackRequest('/transaction/initialize', {
    method: 'POST',
    body: JSON.stringify({
      email: input.email,
      reference: input.reference,
      amount: input.amountMinor,
      currency: input.currency,
      callback_url: input.callbackUrl,
      metadata: input.metadata,
    }),
  });
}

export function verifyPaystackTransaction(reference: string): Promise<PaystackVerifiedTransaction> {
  return paystackRequest(`/transaction/verify/${encodeURIComponent(reference)}`, { method: 'GET' });
}

export function isValidPaystackSignature(rawBody: Buffer, signature: string): boolean {
  const expected = createHmac('sha512', getSecretKey()).update(rawBody).digest();
  let actual: Buffer;
  try {
    actual = Buffer.from(signature, 'hex');
  } catch {
    return false;
  }
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
