import { createServer } from 'node:net';

export async function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close((error) => {
        if (error) reject(error);
        else if (!address || typeof address === 'string') reject(new Error('FREE_PORT_ADDRESS_MISSING'));
        else resolve(address.port);
      });
    });
  });
}
