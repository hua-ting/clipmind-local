import { defineConfig } from "vite";

// Preserve the shared theme's cascade across navigation. The standalone file has no chunk server.
export default defineConfig(({ mode }) => ({
  build: {
    cssCodeSplit: false,
    ...(mode === "standalone"
      ? {
          outDir: "dist-standalone",
          rollupOptions: { output: { inlineDynamicImports: true } },
        }
      : {
          rollupOptions: {
            input: { index: "index.html", studio: "studio.html" },
          },
        }),
  },
}));
