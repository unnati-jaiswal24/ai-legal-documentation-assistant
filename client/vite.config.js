import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  server:{host:'127.0.0.1'},
  preview:{host:'127.0.0.1'},
  plugins: [
    react(),
    tailwindcss(),
  ],
});