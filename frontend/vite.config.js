import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// `npm run preview` sert les mêmes en-têtes que la démo : la politique de sécurité
// interdit à la page d'envoyer quoi que ce soit ailleurs que sur son propre domaine.
const vercel = JSON.parse(readFileSync(new URL('./vercel.json', import.meta.url), 'utf-8'));
const headers = Object.fromEntries(vercel.headers[0].headers.map(({ key, value }) => [key, value]));

export default defineConfig({
  plugins: [react()],
  build: { rolldownOptions: { input: ['index.html', 'en/index.html'] } }, // une page par langue
  server: { port: 3000 },
  preview: { headers },
  worker: { format: 'es' },
});
