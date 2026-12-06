import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import i18nPlugin from "./src/i18n/babel-plugin.js";
import path from "node:path";

export default defineConfig({
  plugins: [react({ babel: { plugins: [i18nPlugin] } })],
  base: "./",
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") }
  },
  build: {
    outDir: "dist",
    emptyOutDir: true
  }
});
