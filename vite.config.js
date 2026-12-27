import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { rocketpyServer } from "./scripts/rocketpy-server.js";

export default defineConfig(({ mode }) => ({
  base: "./",
  plugins: [react(), mode === "rocketpy" && rocketpyServer()],
  build: {
    target: "es2022",
    rollupOptions: { output: { manualChunks: { scene:["three", "three/addons/renderers/SVGRenderer.js"], map:["leaflet"], profile:["./src/example-flight.json"] } } },
  },
}));
