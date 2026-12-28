import { defineConfig } from 'vite';

export default defineConfig({
  server: { port: 5173, watch: { ignored: ['**/.cache/**', '**/Assets/**', '**/sound/**', '**/public/**'] } },
  build: {
    target: 'esnext',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 4000,
  },
  optimizeDeps: {
    include: ['three/webgpu', 'three/tsl', '@dimforge/rapier3d-simd-compat', '@recast-navigation/core', '@recast-navigation/wasm', 'three-mesh-bvh',
      'three/addons/tsl/display/TAAUNode.js', 'three/addons/tsl/display/GTAONode.js', 'three/addons/libs/ktx-parse.module.js', 'three/addons/libs/zstddec.module.js', 'three/addons/libs/meshopt_decoder.module.js', 'three/addons/loaders/GLTFLoader.js', 'three/addons/utils/SkeletonUtils.js', 'three/addons/environments/RoomEnvironment.js'],
  },
});
