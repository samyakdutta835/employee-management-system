import { createServer } from 'vite';

export default async function startServer() {
  process.env.VITE_API_BASE_URL = '';
  const server = await createServer({
    server: { host: '127.0.0.1', port: Number(process.env.SCTC_E2E_PORT), strictPort: true },
  });
  await server.listen();
  return async () => { await server.close(); };
}
