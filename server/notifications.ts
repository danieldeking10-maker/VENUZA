interface ExternalNotification {
  email?: string;
  phone?: string;
  subject: string;
  message: string;
  idempotencyKey: string;
}

export async function dispatchExternalNotification(
  notification: ExternalNotification,
): Promise<void> {
  const tasks: Promise<void>[] = [];

  if (notification.email) {
    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.RESEND_FROM_EMAIL || 'Venuza <onboarding@resend.dev>';
    if (!apiKey || !from) {
      if (process.env.NODE_ENV !== 'production') {
        console.debug('Email notification skipped: Resend credentials are not configured.');
      }
    } else {
      tasks.push(
        (async () => {
          const response = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${apiKey}`,
              'Content-Type': 'application/json',
              'Idempotency-Key': notification.idempotencyKey,
            },
            body: JSON.stringify({
              from,
              to: [notification.email],
              subject: notification.subject,
              text: notification.message,
            }),
          });
          if (!response.ok) {
            const detail = await response.text();
            throw new Error(`Resend returned HTTP ${response.status}: ${detail || 'Unknown error'}`);
          }
        })(),
      );
    }
  }

  if (notification.phone) {
    const username = process.env.AFRICASTALKING_USERNAME;
    const apiKey = process.env.AFRICASTALKING_API_KEY;
    if (!username || !apiKey) {
      if (process.env.NODE_ENV !== 'production') {
        console.debug("SMS notification skipped: Africa's Talking credentials are not configured.");
      }
    } else {
      tasks.push(
        (async () => {
          let phone = notification.phone!.trim().replace(/[^\d+]/g, '');
          if (phone.startsWith('0')) phone = `+233${phone.slice(1)}`;
          if (!phone.startsWith('+')) phone = `+${phone}`;
          if (!/^\+\d{8,15}$/.test(phone)) {
            throw new Error(`Africa's Talking rejected an invalid phone number: ${notification.phone}`);
          }

          const body = new URLSearchParams({
            username,
            to: phone,
            message: notification.message,
          });
          const senderId = process.env.AFRICASTALKING_SENDER_ID?.trim();
          if (senderId) body.set('from', senderId);

          const endpoint =
            username === 'sandbox'
              ? 'https://api.sandbox.africastalking.com/version1/messaging'
              : 'https://api.africastalking.com/version1/messaging';

          const response = await fetch(endpoint, {
            method: 'POST',
            headers: {
              apiKey,
              Accept: 'application/json',
              'Content-Type': 'application/x-www-form-urlencoded',
            },
            body,
          });
          const detail = await response.text();
          if (!response.ok) {
            throw new Error(`Africa's Talking returned HTTP ${response.status}: ${detail || 'Unknown error'}`);
          }
          if (detail) {
            try {
              const payload = JSON.parse(detail) as {
                SMSMessageData?: { Recipients?: Array<{ status?: string; statusCode?: number }> };
              };
              const failed = payload.SMSMessageData?.Recipients?.filter(
                (recipient) => recipient.status !== 'Success',
              );
              if (failed?.length) {
                throw new Error(`Africa's Talking SMS delivery failed: ${JSON.stringify(failed)}`);
              }
            } catch (error) {
              if (error instanceof SyntaxError) {
                // Some valid gateway responses may be plain text.
              } else {
                throw error;
              }
            }
          }
        })(),
      );
    }
  }

  const results = await Promise.allSettled(tasks);
  for (const result of results) {
    if (result.status === 'rejected') {
      console.error('External notification delivery failed:', result.reason);
    }
  }
}
