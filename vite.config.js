import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { adminPlugin } from './admin-server.js';

export default defineConfig({
  plugins: [react(), adminPlugin()],
  server: {
    port: 3000,
    host: true,
  },
});
