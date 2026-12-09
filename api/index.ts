import express from 'express';
import type { Request, Response } from 'express';
import { createApiApp } from '../server/app';

const app = express();

app.use((req: Request, res: Response, next) => {
  const url = new URL(req.url || '/', 'http://localhost');
  const originalPath = url.searchParams.get('__vercel_path');

  if (!originalPath?.startsWith('/api/')) {
    res.status(400).json({ error: 'The original API route is missing.' });
    return;
  }

  url.searchParams.delete('__vercel_path');
  req.url = `${originalPath}${url.search}`;
  next();
});

app.use(createApiApp());

export const config = {
  api: {
    bodyParser: false,
  },
};

export default app;
