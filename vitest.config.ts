import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    // Unit/integration tests live under src/. Scope discovery there so Vitest
    // doesn't try to run the Playwright e2e/*.spec.ts files (they use the
    // @playwright/test runner, not Vitest) — run those via `npm run test:e2e`.
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      // Scope coverage to the frontend source only. Deno edge functions
      // (supabase/functions/**) run server-side and are not exercised by this
      // jsdom/vitest harness, so counting them at 0% only obscured the real
      // frontend number. main.tsx is bootstrap glue (no logic to test).
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'node_modules/**',
        'dist/**',
        'src/test/**',
        'src/main.tsx',
        'src/vite-env.d.ts',
        '**/__tests__/**',
        '**/*.config.{ts,js}',
        '**/*.d.ts',
        // Browser-only runtimes jsdom cannot execute, so a % here measures the
        // test harness rather than the code: the WebGL "liquid glass" library
        // (vendored-style; Biome ignores it too) and the camera / MediaPipe
        // WASM runner. Their pure logic (formCheck analyser, rules, report) IS
        // covered; these files only wire it to getUserMedia, WebGL and WASM.
        'src/components/liquid-glass/**',
        'src/services/formCheck/session.ts',
        'src/services/formCheck/poseModel.ts',
      ],
      // Global regression FLOOR, pinned ~2pp below the current measured actual
      // (stmts 70.70%, branches 77.21%, funcs 64.95%, lines 70.70% over src/
      // across 339 test files / 3,318 tests — measured 2026-12-04).
      // RATCHET THEM UP as tests are added toward the project's 80% target
      // (see .claude/rules/common/testing.md) — never lower them.
      thresholds: {
        statements: 68,
        branches: 75,
        functions: 63,
        lines: 68,
        'src/components/workout/core/workoutReducer.ts': {
          statements: 60,
          branches: 55,
          functions: 60,
          lines: 60,
        },
      },
    },
  },
});
