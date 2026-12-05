const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs/promises');

async function createMockServer() {
  const requests = [];
  const server = http.createServer((request, response) => {
    requests.push(request.url);
    if (request.url === '/healthy') {
      response.writeHead(200, { 'content-type': 'text/plain' });
      response.end('body-must-not-be-recorded');
      return;
    }
    if (request.url === '/server-error') {
      response.writeHead(500, { 'content-type': 'text/plain' });
      response.end('private-response-body');
      return;
    }
    if (request.url === '/slow') {
      setTimeout(() => {
        if (!response.destroyed) {
          response.writeHead(200);
          response.end('late-response');
        }
      }, 250);
      return;
    }
    if (request.url === '/webhook-ok') {
      let body = '';
      request.setEncoding('utf8');
      request.on('data', chunk => { body += chunk; });
      request.on('end', () => {
        requests.webhookBody = body;
        response.writeHead(204);
        response.end();
      });
      return;
    }
    if (request.url === '/webhook-fail') {
      response.writeHead(503);
      response.end();
      return;
    }
    response.writeHead(404);
    response.end();
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address();
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    requests,
    close: async () => {
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
    },
  };
}

async function makeTempDir() {
  return fs.mkdtemp(path.join(os.tmpdir(), 'api-monitor-test-'));
}

function endpoint(name, url, expectedStatus = 200, timeoutMs = 1000) {
  return { name, url, expectedStatus, timeoutMs };
}

module.exports = { createMockServer, makeTempDir, endpoint };
