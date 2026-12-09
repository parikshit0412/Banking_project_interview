import { env, hasValidGroqKey } from './config/env.js';
import { prisma } from './db/prisma.js';
import { createApp } from './app.js';

const app = createApp(prisma);

app.listen(env.PORT, '0.0.0.0', () => {
  console.log(
    `[backend] Multi-Agent Onboarding Reviewer listening on http://0.0.0.0:${env.PORT}`
  );
  console.log(
    `[backend] AI_PROVIDER=${env.AI_PROVIDER} | GROQ_MODEL=${env.GROQ_MODEL} | GROQ_KEY_CONFIGURED=${hasValidGroqKey()}`
  );
});
