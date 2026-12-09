import type { IncomingMessage, ServerResponse } from 'http';
import type express from 'express';
import { createApiApp } from '../server/app.js';

export const config = {
  api: {
    bodyParser: false,
  },
};

let cachedApp: express.Express | null = null;

function getApp(): express.Express {
  if (!cachedApp) {
    cachedApp = createApiApp();
  }
  return cachedApp;
}

export default function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    if (req.url) {
      const parsed = new URL(req.url, 'http://localhost');
      const vercelPath = parsed.searchParams.get('__vercel_path');
      const venuzaPath = parsed.searchParams.get('__venuza_api_path');

      if (vercelPath && vercelPath.startsWith('/api/')) {
        parsed.searchParams.delete('__vercel_path');
        const qs = parsed.searchParams.toString();
        req.url = `${vercelPath}${qs ? `?${qs}` : ''}`;
      } else if (venuzaPath !== null) {
        parsed.searchParams.delete('__venuza_api_path');
        const cleanPath = venuzaPath.replace(/^\/+/, '');
        const qs = parsed.searchParams.toString();
        req.url = `/api/${cleanPath}${qs ? `?${qs}` : ''}`;
      } else if (!parsed.pathname.startsWith('/api/')) {
        res.statusCode = 400;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: 'The original API route is missing.' }));
        return;
      }
    }

    const app = getApp();
    return app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
  } catch (error) {
    console.error('Venuza Vercel handler failed:', error);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(
      JSON.stringify({
        error:
          error instanceof Error
            ? error.message
            : 'Venuza serverless handler initialization failed.',
      }),
    );
  }
}
