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
    const from = process.env.RESEND_FROM_EMAIL;
    if (!apiKey || !from) {
      console.warn('Email notification skipped: Resend credentials are not configured.');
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
            throw new Error(`Resend returned HTTP ${response.status}.`);
          }
        })(),
      );
    }
  }

  if (notification.phone) {
    const username = process.env.AFRICASTALKING_USERNAME;
    const apiKey = process.env.AFRICASTALKING_API_KEY;
    if (!username || !apiKey) {
      console.warn('SMS notification skipped: Africa\'s Talking credentials are not configured.');
    } else {
      tasks.push(
        (async () => {
          const body = new URLSearchParams({
            username,
            to: notification.phone!,
            message: notification.message,
          });
          const response = await fetch('https://api.africastalking.com/version1/messaging', {
            method: 'POST',
            headers: {
              apiKey,
              Accept: 'application/json',
              'Content-Type': 'application/x-www-form-urlencoded',
            },
            body,
          });
          if (!response.ok) {
            throw new Error(`Africa's Talking returned HTTP ${response.status}.`);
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
