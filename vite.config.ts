import { defineConfig } from 'vite';

export default defineConfig({
  server: { port: 5173, watch: { ignored: ['**/.cache/**', '**/Assets/**', '**/public/**'] } },
  build: {
    target: 'esnext',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 4000,
  },
  optimizeDeps: {
    include: ['three/webgpu', 'three/tsl', '@dimforge/rapier3d-simd-compat', '@recast-navigation/core', '@recast-navigation/wasm', 'three-mesh-bvh'],
  },
});
