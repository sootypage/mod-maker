import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defaultVersion, gameVersions, platforms, starter, supportsStarter } from './projects.mjs';
import { buildJar } from './builder.mjs';

const port = Number(process.env.PORT || 3000);
const apiKey = process.env.OPENAI_API_KEY;
const model = process.env.OPENAI_MODEL || 'gpt-5-mini';
const root = fileURLToPath(new URL('.', import.meta.url));
const assetTypes = { '/': 'text/html', '/style.css': 'text/css', '/app.js': 'text/javascript', '/projects.mjs': 'text/javascript' };
const errors = (message, status = 400) => Object.assign(new Error(message), { status });

function validFiles(files) {
  if (!files || typeof files !== 'object' || Array.isArray(files)) throw errors('Expected a project file map.');
  const entries = Object.entries(files);
  if (!entries.length || entries.length > 80) throw errors('Projects must contain between 1 and 80 files.');
  const paths = new Set();
  for (const [path, content] of entries) {
    const parts = path.split('/');
    if (path.length > 220 || parts.some((part) => !/^[a-zA-Z0-9_][a-zA-Z0-9_.-]*$/.test(part)) ||
        paths.has(path.toLowerCase()) || typeof content !== 'string' || content.length > 60_000) {
      throw errors('Invalid or oversized project file: ' + path.slice(0, 80));
    }
    paths.add(path.toLowerCase());
  }
  if ([...paths].some((path) => {
    const parts = path.split('/');
    return parts.some((_, index) => index > 0 && paths.has(parts.slice(0, index).join('/')));
  })) throw errors('A file path conflicts with a folder.');
  return files;
}

async function readJson(request) {
  const chunks = [];
  let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > 1_500_000) throw errors('Request exceeds the project size limit.', 413);
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw errors('Invalid JSON request.'); }
}

async function generate({ platform, name, prompt, files, version = defaultVersion }, response) {
  if (!gameVersions.includes(version) || !Object.hasOwn(platforms, platform) || typeof name !== 'string' || !name.trim() || name.length > 60 ||
      typeof prompt !== 'string' || !prompt.trim() || prompt.length > 6000) {
    throw errors('Select a platform and enter a project name and prompt.');
  }
  if (files) validFiles(files);
  const template = supportsStarter(platform, version) ? starter(platform, name.trim(), undefined, version) : undefined;
  if (!apiKey && !template) throw errors('Starter mode does not include this platform and version. Connect AI to generate for this target.');
  response.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' });
  const send = (data) => { if (!response.destroyed) response.write(JSON.stringify(data) + '\n'); };
  const controller = new AbortController();
  response.on('close', () => controller.abort());
  try {
    send({ type: 'log', message: 'Preparing ' + platforms[platform] + ' for Minecraft ' + version + '.' });
    let result;
    if (apiKey) {
      send({ type: 'log', message: 'Sending project context and request to the AI.' });
      const upstream = await fetch('https://api.openai.com/v1/responses', {
        method: 'POST',
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(180_000)]),
        headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          instructions: 'Generate or revise Minecraft Java Edition projects for the exact requested game version and platform. Match its required Java version, loader, mappings, and dependency coordinates. Use a Gradle 8.12-compatible build when the target supports it. For Plugins use Paper or a compatible Bukkit API supported by that Minecraft version. Implement the requested gameplay using correct platform APIs. Keep the build configuration and metadata compatible, adding files where necessary. Return the complete file tree, including unchanged files in revisions, with relative paths and text contents. Do not add secrets or remote execution features. Explain build or installation details in README.md.',
          input: JSON.stringify({ platform: platforms[platform], minecraftVersion: version, name, request: prompt, currentProject: files || template }),
          text: { format: { type: 'json_schema', name: 'minecraft_project', strict: true, schema: {
            type: 'object', additionalProperties: false, required: ['files'],
            properties: { files: { type: 'array', items: { type: 'object', additionalProperties: false,
              required: ['path', 'content'], properties: { path: { type: 'string' }, content: { type: 'string' } }
            } } }
          } } }
        })
      });
      if (!upstream.ok) throw new Error('AI request failed (HTTP ' + upstream.status + '). Check the API key, billing, model, and network access.');
      const data = await upstream.json();
      const output = data.output?.flatMap((item) => item.content || []).find((item) => item.type === 'output_text')?.text;
      if (!output) throw new Error('The AI did not return a complete project. Try a smaller change.');
      const generated = JSON.parse(output).files;
      result = Object.fromEntries(generated.map(({ path, content }) => [path, content]));
      if (Object.keys(result).length !== generated.length) throw new Error('The AI returned duplicate files. Try again.');
    } else {
      const message = prompt.match(/["“]([^"”\r\n]{1,180})["”]/)?.[1];
      if (files) {
        const pattern = /(sendMessage\(|(?:Text|Component)\.literal\()"(?:[^"\\]|\\.)*"/;
        const java = Object.keys(files).find((path) => path.endsWith('.java') && pattern.test(files[path]));
        if (!message || !java) throw new Error('Starter mode can update a welcome message. Put the new message in quotes, or connect AI for other changes.');
        result = { ...files, [java]: files[java].replace(pattern, (_, call) => call + JSON.stringify(message)) };
      } else {
        result = starter(platform, name.trim(), message, version);
      }
      send({ type: 'log', message: 'Using the welcome-message starter.' });
    }
    validFiles(result);
    if (!result['build.gradle'] && !result['build.gradle.kts']) throw new Error('The project is missing its Gradle build file.');
    if (!Object.keys(result).some((path) => path.endsWith('.java'))) throw new Error('The project is missing Java source.');
    if (Buffer.byteLength(JSON.stringify(result)) > 1_350_000) throw new Error('The generated project exceeds the size limit.');
    for (const path of Object.keys(result)) send({ type: 'file', path, changed: !files || files[path] !== result[path] });
    send({ type: 'done', files: result, mode: apiKey ? 'ai' : 'starter' });
  } catch (error) {
    send({ type: 'error', message: error.name === 'TimeoutError' ? 'AI request timed out. Try a smaller change.' :
      error.message === 'fetch failed' ? 'Could not reach the AI provider. Check outbound access to api.openai.com.' : error.message });
  } finally {
    response.end();
  }
}

const zipScript = `
import io, json, sys, zipfile
project = json.load(sys.stdin)
output = io.BytesIO()
with zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED) as archive:
    for path, content in project.items():
        archive.writestr(path, content)
sys.stdout.buffer.write(output.getvalue())
`;

async function archive(files) {
  return new Promise((resolve, reject) => {
    const python = spawn('python3', ['-c', zipScript], { stdio: ['pipe', 'pipe', 'ignore'] });
    const chunks = [];
    python.stdout.on('data', (chunk) => chunks.push(chunk));
    python.on('error', reject);
    python.stdin.on('error', reject);
    python.on('close', (code) => code === 0 ? resolve(Buffer.concat(chunks)) : reject(new Error('ZIP creation failed.')));
    python.stdin.end(JSON.stringify(files));
  });
}

createServer(async (request, response) => {
  try {
    const path = new URL(request.url, 'http://localhost').pathname;
    if (request.method === 'GET' && Object.hasOwn(assetTypes, path)) {
      const filename = path === '/' ? 'public/index.html' : path === '/projects.mjs' ? 'projects.mjs' : 'public/' + basename(path);
      const asset = await readFile(root + filename);
      response.writeHead(200, { 'Content-Type': assetTypes[path] + '; charset=utf-8', 'Cache-Control': 'no-cache' });
      response.end(asset);
    } else if (request.method === 'GET' && path === '/api/status') {
      response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      response.end(JSON.stringify({ ai: Boolean(apiKey) }));
    } else if (request.method === 'POST' && (path === '/api/generate' || path === '/api/export' || path === '/api/build')) {
      if (request.headers['sec-fetch-site'] === 'cross-site' || !request.headers['content-type']?.startsWith('application/json')) {
        throw errors('Use the workspace to submit this request.', 415);
      }
      const body = await readJson(request);
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw errors('Expected a JSON object.');
      if (path === '/api/generate') await generate(body, response);
      else if (path === '/api/build') {
        const files = validFiles(body.files);
        if (!files['build.gradle'] && !files['build.gradle.kts']) throw errors('Add a Gradle build file before building.');
        await buildJar(files, response);
      } else {
        const zip = await archive(validFiles(body.files));
        response.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Disposition': 'attachment; filename="mod-project.zip"' });
        response.end(zip);
      }
    } else {
      response.writeHead(404).end('Not found');
    }
  } catch (error) {
    if (response.headersSent) return response.end();
    response.writeHead(error.status || 500, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ error: error.status ? error.message : 'The server could not complete the request.' }));
  }
}).listen(port, '0.0.0.0', () => console.log('Mod Maker listening on port ' + port));
