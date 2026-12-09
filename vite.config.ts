import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { applyDevHtml, DEV_ROBOTS_TXT, resolveAppEnv } from './src/lib/app-env';

// DEV marking is driven only by VITE_APP_ENV=dev, never by hostname.
function appEnvPlugin(isDev: boolean): Plugin {
  return {
    name: 'feltassistent-app-env',
    transformIndexHtml: (html) => (isDev ? applyDevHtml(html) : html),
    configureServer(server) {
      if (!isDev) return;
      server.middlewares.use('/robots.txt', (_req, res) => {
        res.setHeader('Content-Type', 'text/plain');
        res.end(DEV_ROBOTS_TXT);
      });
    },
    generateBundle() {
      if (isDev) this.emitFile({ type: 'asset', fileName: 'robots.txt', source: DEV_ROBOTS_TXT });
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const isDev = resolveAppEnv(loadEnv(mode, process.cwd(), 'VITE_').VITE_APP_ENV) === 'dev';
  const builtAt = new Date().toISOString();
  const buildId = process.env.BOLT_BUILD_ID || builtAt.replace(/\D/g, '').slice(0, 12);
  return {
    plugins: [react(), appEnvPlugin(isDev)],
    define: {
      __BUILD_TIME__: JSON.stringify(builtAt),
      __BUILD_ID__: JSON.stringify(buildId),
    },
    publicDir: 'public',
    optimizeDeps: {
      exclude: ['lucide-react'],
    },
  };
});
