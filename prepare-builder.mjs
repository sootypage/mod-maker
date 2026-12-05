import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { lookup } from 'node:dns/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { defaultVersion, gameVersions, platforms, starter, supportsStarter } from './projects.mjs';

const targets = process.argv.slice(2);
const chosen = targets.length ? targets : Object.keys(platforms);
const tag = process.env.MOD_MAKER_BUILD_IMAGE || 'mod-maker-builder:local';
const context = await mkdtemp(join(tmpdir(), 'mod-maker-cache-'));
try {
  const steps = [];
  for (const [index, target] of chosen.entries()) {
    const [platform, version = defaultVersion] = target.split(':', 2);
    if (!Object.hasOwn(platforms, platform) || !gameVersions.includes(version) || !supportsStarter(platform, version)) {
      throw new Error('No trusted starter for ' + target);
    }
    const folder = 'seed-' + index;
    for (const [path, contents] of Object.entries(starter(platform, 'CacheSeed', undefined, version))) {
      const destination = join(context, folder, path);
      await mkdir(dirname(destination), { recursive: true });
      await writeFile(destination, contents);
    }
    steps.push('COPY --chown=gradle:gradle ' + folder + '/ /opt/dependency-seeds/' + folder + '/');
  }
  const warmCache = [
    'set -eu;',
    'if [ -f /tmp/mod-maker-proxy.crt ]; then',
    'cp "$JAVA_HOME/lib/security/cacerts" /tmp/mod-maker-cacerts;',
    'keytool -importcert -noprompt -alias mod-maker-proxy -file /tmp/mod-maker-proxy.crt -keystore /tmp/mod-maker-cacerts -storepass changeit;',
    'export JAVA_TOOL_OPTIONS="-Djavax.net.ssl.trustStore=/tmp/mod-maker-cacerts";',
    'fi;',
    'for seed in /opt/dependency-seeds/*; do',
    'gradle -p "$seed" --no-daemon --max-workers=2 --console=plain build;',
    'done;',
    'rm -f /tmp/mod-maker-cacerts'
  ].join(' ');
  const dockerfile = `FROM gradle:8.12-jdk21
USER root
RUN mkdir -p /opt/mod-maker-cache && chown gradle:gradle /opt/mod-maker-cache
${steps.join('\n')}
USER gradle
ENV GRADLE_USER_HOME=/opt/mod-maker-cache
RUN --mount=type=secret,id=gradle_proxy,target=/opt/mod-maker-cache/gradle.properties,uid=1000 --mount=type=secret,id=proxy_ca,target=/tmp/mod-maker-proxy.crt,uid=1000 ${warmCache}
`;
  await writeFile(join(context, 'Dockerfile'), dockerfile);
  const args = ['build', '--tag', tag];
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  if (proxy) {
    const url = new URL(proxy);
    if (url.username || url.password || url.protocol !== 'http:') throw new Error('Use an HTTP proxy without embedded credentials for cache preparation.');
    // Rootless Docker may not inherit the Cloud proxy's hostname resolution.
    if (process.env.CODEX_PROXY_CERT && !url.hostname.includes(':')) {
      const { address } = await lookup(url.hostname, { family: 4 });
      if (address !== url.hostname) args.push('--add-host', url.hostname + ':' + address);
    }
    const properties = ['http', 'https'].flatMap((scheme) => [
      'systemProp.' + scheme + '.proxyHost=' + url.hostname,
      'systemProp.' + scheme + '.proxyPort=' + (url.port || '80')
    ]).join('\n');
    const file = join(context, 'gradle-proxy');
    await writeFile(file, properties, { mode: 0o600 });
    // Keep the proxy configuration out of the Docker build context and image layers.
    await writeFile(join(context, '.dockerignore'), 'gradle-proxy\n');
    args.push('--secret', 'id=gradle_proxy,src=' + file);
  }
  if (process.env.CODEX_PROXY_CERT) args.push('--secret', 'id=proxy_ca,src=' + process.env.CODEX_PROXY_CERT);
  const status = await new Promise((resolve, reject) => {
    const child = spawn('docker', [...args, context], { stdio: 'inherit' });
    child.once('error', reject);
    child.once('close', resolve);
  });
  if (status !== 0) throw new Error('Dependency image build failed.');
  console.log('Start Mod Maker with MOD_MAKER_BUILD_IMAGE=' + tag);
} finally {
  await rm(context, { recursive: true, force: true });
}
