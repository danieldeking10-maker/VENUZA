import { createApiApp } from '../server/app';

export const config = {
  api: {
    bodyParser: false,
  },
};

const app = createApiApp();

export default app;
