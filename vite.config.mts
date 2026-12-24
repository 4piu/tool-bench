import {defineConfig} from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({command, isPreview}) => ({
    base: command === "build" || isPreview ? "/tool-bench/" : "/",
    build: {
        // Keep the production browser target used by Vite 7.
        target: ["chrome107", "edge107", "firefox104", "safari16"]
    },
    define: {
        global: "globalThis"
    },
    plugins: [
        react(),
        tailwindcss()
    ]
}));
