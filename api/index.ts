import type { Request, Response } from 'express';
import { createApiApp } from '../server/app';

const app = createApiApp();

export const config = {
  api: {
    bodyParser: false,
  },
};

export default function handler(req: Request, res: Response): void {
  const url = new URL(req.url || '/', 'http://localhost');
  const originalPath = url.searchParams.get('__vercel_path');

  if (!originalPath?.startsWith('/api/')) {
    res.status(400).json({ error: 'The original API route is missing.' });
    return;
  }

  url.searchParams.delete('__vercel_path');
  req.url = `${originalPath}${url.search}`;
  app(req, res);
}
