import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}

export function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function redactPiiForLog(payload: unknown): string {
  const raw = JSON.stringify(payload);
  return raw
    .replace(/"documentNumber":"([^"]{3})[^"]*"/g, '"documentNumber":"$1***"')
    .replace(/"email":"([^"]{2})[^@]*(@[^"]*)"/g, '"email":"$1***$2"')
    .replace(/"phone":"([^"]{3})[^"]*"/g, '"phone":"$1***"');
}

