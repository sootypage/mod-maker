import { spawn, execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { createInterface } from 'node:readline';

const run = promisify(execFile);
const image = process.env.MOD_MAKER_BUILD_IMAGE || 'gradle:8.12-jdk21';
const maxJarBytes = 12 * 1024 * 1024;
let building = false;

// No network, host mounts, platform secrets, or Docker socket enter user builds.
const worker = `
set -eu
cd /work
export GRADLE_USER_HOME=/work/gradle-home
mkdir -p "$GRADLE_USER_HOME"
if [ -d /opt/mod-maker-cache ]; then
  cp -R /opt/mod-maker-cache/. "$GRADLE_USER_HOME/"
fi
mkdir project
cd project
tar -xf -
gradle --offline --no-daemon --max-workers=2 --console=plain build >&2
set -- build/libs/*.jar
for file do
  case "$file" in *-sources.jar|*-javadoc.jar|*-dev.jar|*-dev-shadow.jar|*-slim.jar) continue ;; esac
  if [ -f "$file" ]; then
    if [ -n "\${artifact:-}" ]; then echo 'More than one installable JAR found in build/libs.' >&2; exit 1; fi
    artifact=$file
  fi
done
if [ -z "\${artifact:-}" ]; then echo 'No installable JAR found in build/libs.' >&2; exit 1; fi
cat -- "$artifact"
`;

const tarScript = `
import io, json, sys, tarfile
with tarfile.open(fileobj=sys.stdout.buffer, mode="w|") as archive:
    for name, content in json.load(sys.stdin).items():
        data = content.encode()
        info = tarfile.TarInfo(name)
        info.size = len(data)
        archive.addfile(info, io.BytesIO(data))
`;

export async function buildJar(files, response) {
  if (building) throw Object.assign(new Error('Another build is running. Try again when it finishes.'), { status: 409 });
  building = true;
  const name = 'mod-maker-' + randomUUID();
  response.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store' });
  const send = (event) => { if (!response.destroyed) response.write(JSON.stringify(event) + '\n'); };
  const controller = new AbortController();
  response.once('close', () => controller.abort());
  const timeout = setTimeout(() => controller.abort(), 240_000);
  let producer;
  let runner;
  try {
    send({ type: 'log', message: 'Starting isolated Gradle build…' });
    await run('docker', ['image', 'inspect', image], { signal: controller.signal, maxBuffer: 1024 * 1024 });
    runner = spawn('docker', [
      'run', '--rm', '-i', '--name', name, '--pull=never',
      '--network=none', '--read-only', '--cap-drop=ALL', '--security-opt=no-new-privileges',
      '--pids-limit=256', '--memory=3g', '--cpus=2', '--user=1000:1000',
      '--tmpfs', '/tmp:rw,exec,nosuid,nodev,size=128m,mode=1777',
      '--tmpfs', '/home/gradle/.gradle:rw,noexec,nosuid,nodev,size=16m',
      '--tmpfs', '/work:rw,exec,nosuid,nodev,size=2500m,uid=1000,gid=1000,mode=0700',
      ...['HTTP_PROXY', 'HTTPS_PROXY', 'FTP_PROXY', 'NO_PROXY', 'ALL_PROXY',
        'http_proxy', 'https_proxy', 'ftp_proxy', 'no_proxy', 'all_proxy'].flatMap((key) => ['--env', key + '=']),
      '--env', 'HOME=/work', '--entrypoint', '/bin/sh', image, '-c', worker
    ], { signal: controller.signal, stdio: ['pipe', 'pipe', 'pipe'] });
    producer = spawn('python3', ['-c', tarScript], { signal: controller.signal, stdio: ['pipe', 'pipe', 'ignore'] });
    const producerDone = new Promise((resolve, reject) => {
      producer.once('error', reject);
      producer.once('close', resolve);
      producer.stdin.on('error', reject);
    });
    const runnerDone = new Promise((resolve, reject) => {
      runner.once('error', reject);
      runner.once('close', resolve);
      runner.stdin.on('error', (error) => { if (error.code !== 'EPIPE') reject(error); });
    });
    const chunks = [];
    let size = 0;
    let logLines = 0;
    let logBytes = 0;
    let missingDependencies = false;
    runner.stdout.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxJarBytes) controller.abort();
      else chunks.push(chunk);
    });
    runner.stderr.on('data', (chunk) => {
      logBytes += chunk.length;
      if (logBytes > 512 * 1024) controller.abort();
    });
    const lines = createInterface({ input: runner.stderr, crlfDelay: Infinity });
    lines.on('line', (line) => {
      if (/offline mode|no cached version/i.test(line)) missingDependencies = true;
      if (logLines++ < 240 && line.trim()) send({ type: 'log', message: line.slice(0, 800) });
    });
    producer.stdout.pipe(runner.stdin);
    producer.stdin.end(JSON.stringify(files));
    const [tarStatus, buildStatus] = await Promise.all([producerDone, runnerDone]);
    if (size > maxJarBytes) throw new Error('The built JAR is larger than 12 MB.');
    if (tarStatus !== 0 || buildStatus !== 0) {
      throw new Error(missingDependencies
        ? 'This build image is missing dependencies for this target. Prepare a cached build image or export the project to build locally.'
        : 'Gradle could not build this project. See the build log for details.');
    }
    const artifact = Buffer.concat(chunks);
    if (artifact.subarray(0, 4).toString('hex') !== '504b0304') throw new Error('The build did not produce a nonempty JAR.');
    send({ type: 'done', artifact: artifact.toString('base64') });
  } catch (error) {
    const message = sizeError(error, controller.signal);
    send({ type: 'error', message });
  } finally {
    clearTimeout(timeout);
    controller.abort();
    if (runner) await run('docker', ['rm', '-f', name], { timeout: 10_000 }).catch(() => {});
    building = false;
    response.end();
  }
}

function sizeError(error, signal) {
  if (error.code === 'ENOENT' || error.cmd?.startsWith('docker image inspect')) {
    return 'The isolated Gradle build image is unavailable. Install Docker and prepare the build image as described in the README.';
  }
  return signal.aborted ? 'The build was cancelled, timed out, or exceeded the output limit.' : error.message;
}
