import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/**
 * Scans public/models for any dropped-in .glb/.gltf files and serves them at
 * /models/available.json (and emits it on build). This prevents 404 console
 * errors on first boot when public/models/ is empty while letting users drop
 * Blender 3.6 Draco .glb files in and immediately override procedural stand-ins.
 */
function modelsInventoryPlugin(): Plugin {
  const scanModels = (rootDir: string): string[] => {
    const modelsDir = path.resolve(rootDir, 'public/models');
    if (!fs.existsSync(modelsDir)) return [];
    const found: string[] = [];
    const walk = (dir: string, relBase: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name.startsWith('.')) continue;
        const full = path.join(dir, entry.name);
        const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
        if (entry.isDirectory()) {
          walk(full, rel);
        } else if (/\.(glb|gltf)$/i.test(entry.name)) {
          found.push(rel);
        }
      }
    };
    walk(modelsDir, '');
    return found.sort();
  };

  let rootDir = process.cwd();

  return {
    name: 'models-inventory-plugin',
    configResolved(config) {
      rootDir = config.root;
    },
    configureServer(server) {
      server.middlewares.use('/models/available.json', (_req, res) => {
        const files = scanModels(rootDir);
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        res.end(JSON.stringify({ files, scannedAt: Date.now() }));
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use('/models/available.json', (_req, res) => {
        const files = scanModels(rootDir);
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        res.end(JSON.stringify({ files, scannedAt: Date.now() }));
      });
    },
    generateBundle() {
      const files = scanModels(rootDir);
      this.emitFile({
        type: 'asset',
        fileName: 'models/available.json',
        source: JSON.stringify({ files, scannedAt: Date.now() }, null, 2),
      });
    },
  };
}

export default defineConfig({
  plugins: [modelsInventoryPlugin()],
  optimizeDeps: {
    exclude: ['@dimforge/rapier3d-compat'],
  },
  server: {
    port: 5173,
    host: '127.0.0.1',
    strictPort: false,
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 2500,
  },
});
