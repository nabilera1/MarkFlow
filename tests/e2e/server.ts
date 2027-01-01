// GitHub Pages처럼 /markflow/ 아래에서 dist를 제공한다.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';

createServer(async (request, response) => {
  const path = new URL(request.url ?? '/', 'http://localhost').pathname;
  if (path !== '/markflow/') return void response.writeHead(404).end();
  response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  response.end(await readFile('dist/index.html'));
}).listen(4179);
