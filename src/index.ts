import 'dotenv/config';
import { createApp } from './app.js';

const app = createApp();

if (!process.env.VERCEL) {
  const PORT = Number(process.env.PORT || 3002);
  app.listen(PORT, () => {
    console.log(`SolCheck listening on http://localhost:${PORT}`);
  });
}

export default app;
