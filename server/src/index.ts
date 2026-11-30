import { ConfigError, loadConfig } from './config/env';

async function main() {
  let config;
  try {
    config = loadConfig(process.env);
  } catch (error) {
    console.error(error instanceof ConfigError ? error.message : 'SkillBridge configuration failed');
    process.exitCode = 1;
    return;
  }

  const { prisma } = await import('./lib/prisma');
  const { createApp } = await import('./app');
  try {
    await Promise.all([
      prisma.user.findFirst({ select: { id: true } }),
      prisma.userSession.findFirst({ select: { refreshTokenHash: true } }),
      prisma.oAuthState.findFirst({ select: { stateHash: true } }),
      prisma.oAuthGrant.findFirst({ select: { grantHash: true } }),
    ]);
    const server = createApp(config).listen(config.port, config.host, () => {
      console.info('SkillBridge authenticated API listening');
    });
    server.once('error', () => {
      console.error('SkillBridge could not bind its HTTP listener');
      process.exitCode = 1;
      void prisma.$disconnect();
    });
    const stop = () => {
      server.close(() => { void prisma.$disconnect(); });
    };
    process.once('SIGTERM', stop);
    process.once('SIGINT', stop);
  } catch {
    console.error('SkillBridge database is unavailable or migrations are incomplete');
    process.exitCode = 1;
    await prisma.$disconnect();
  }
}

void main().catch(() => {
  console.error('SkillBridge startup failed');
  process.exitCode = 1;
});
