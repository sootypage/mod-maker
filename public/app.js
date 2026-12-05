import { defaultVersion, gameVersions, platforms, starter } from '/projects.mjs';

const $ = (id) => document.getElementById(id);
const icons = {
  cube: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9m-4-15.75 8 4.5"/>',
  layout: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
  book: '<path d="M12 7c-3-2-6-2-9-1v13c3-1 6-1 9 1 3-2 6-2 9-1V6c-3-1-6-1-9 1Zm0 0v13"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
  blocks: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><path d="M17.5 3v7M14 6.5h7M3 17.5h7m-3.5-3.5v7"/>',
  sparkles: '<path d="m12 2 2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4L12 2Zm6 16h4m-2-2v4M4 17h4m-2-2v4"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  file: '<path d="M6 3h8l4 4v14H6zM14 3v5h4"/>',
  'file-plus': '<path d="M6 3h8l4 4v14H6zM14 3v5h4m-6 3v6m-3-3h6"/>',
  code: '<path d="m8 6-6 6 6 6m8-12 6 6-6 6m-2-15-4 18"/>',
  terminal: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m7 9 3 3-3 3m5 0h4"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5"/>',
  x: '<path d="m6 6 12 12M18 6 6 18"/>',
  chevron: '<path d="m9 5 7 7-7 7"/>',
  paper: '<path d="m2 10 19-7-6 18-4-7-9-4Zm9 4 10-11"/>',
  fabric: '<path d="M4 5h16l-3 4H7L4 5Zm0 7h16l-3 4H7l-3-4Zm3 7h10"/>',
  neoforge: '<path d="M13 2c1 5-2 5-2 8 2 0 3-1 4-3 3 2 5 4 5 7a8 8 0 1 1-16 0c0-3 2-5 4-7-1 4 0 5 1 5 0-5 4-6 4-10Z"/>',
  forge: '<path d="M2 7h20l-4 5h-4v4l4 3H7l3-3v-4H6L2 7Z"/>'
};
function icon(name) {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icons[name] + '</svg>';
}
document.querySelectorAll('[data-icon]').forEach((element) => { element.innerHTML = icon(element.dataset.icon); });

const storageKey = 'modmaker-workspace-v1';
let project = { name: 'WelcomeMod', platform: 'paper', version: defaultVersion, files: starter('paper', 'WelcomeMod'), example: true };
let selected = 'paper';
let currentFile;
let tabs = [];
let ai = false;
let busy = false;
let logCount = 0;
let buildingJar = false;
let jar;
let builtBefore = false;
let toastTimer;
let openFolders = new Map();
try {
  const saved = JSON.parse(localStorage.getItem(storageKey));
  if (saved?.files && Object.hasOwn(platforms, saved.platform)) project = { ...saved, version: gameVersions.includes(saved.version) ? saved.version : defaultVersion };
} catch { /* A fresh workspace is available if browser storage cannot be read. */ }

function invalidateJar() {
  jar = undefined;
  $('download-jar').hidden = true;
}

function save() {
  invalidateJar();
  try {
    localStorage.setItem(storageKey, JSON.stringify(project));
    $('save-state').textContent = 'Saved locally';
  } catch {
    $('save-state').textContent = 'Local save unavailable';
  }
}

function toast(message) {
  clearTimeout(toastTimer);
  $('toast').textContent = message;
  $('toast').hidden = false;
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3600);
}

function addLog(message, kind = '') {
  const line = document.createElement('div');
  const time = document.createElement('span');
  const content = document.createElement('span');
  time.className = 'log-time';
  time.textContent = new Date().toLocaleTimeString('en-GB');
  content.className = kind ? 'log-' + kind : '';
  content.textContent = message;
  line.className = 'log-line';
  line.append(time, content);
  $('log').append(line);
  if ($('log').children.length > 150) $('log').firstElementChild.remove();
  $('log-count').textContent = ++logCount;
  $('log').scrollTop = $('log').scrollHeight;
}

function showLog(show) {
  $('log').hidden = !show;
  $('toggle-console').setAttribute('aria-expanded', show);
}

function updateForm() {
  const revision = isRevision();
  $('generate-label').textContent = busy ? 'Generating…' : revision ? 'Generate update' : 'Generate project';
  $('generate').disabled = busy;
  $('mode').textContent = ai ? 'AI configured' : 'Starter mode';
  $('ideas').querySelectorAll('.idea').forEach((button, index) => {
    button.hidden = button.dataset.advanced === 'true' ? !ai : ai && index > 0;
  });
  $('starter-target').textContent = 'Minecraft ' + $('game-version').value;
  $('prompt-count').textContent = $('prompt').value.length + ' / 6000';
}

function isRevision() {
  return !project.example && selected === project.platform && $('game-version').value === project.version && $('project-name').value.trim() === project.name && Object.keys(project.files).length > 0;
}

function selectPlatform(platform) {
  selected = platform;
  $('platforms').querySelectorAll('button').forEach((button) => button.setAttribute('aria-pressed', button.dataset.platform === selected));
  updateForm();
}

for (const [id, label] of Object.entries(platforms)) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'platform-option';
  button.dataset.platform = id;
  button.innerHTML = '<span class="platform-symbol ' + id + '">' + icon(id) + '</span>' + label + '<span class="selection-mark"></span>';
  button.addEventListener('click', () => selectPlatform(id));
  $('platforms').append(button);
}

for (const version of gameVersions) {
  const option = document.createElement('option');
  option.value = option.textContent = version;
  $('game-version').append(option);
}
$('game-version').value = project.version;
$('game-version').addEventListener('change', updateForm);

const ideas = [
  ['Welcome message', 'Send the player a welcome message saying "Welcome to the server!" when they join.'],
  ['Warm greeting', 'Welcome each joining player with "Glad you made it!"'],
  ['Welcome back', 'Send the message "Welcome back, adventurer!" when a player joins.'],
  ['Starter kit', 'Give new players a starter kit with food and wooden tools the first time they join.'],
  ['Teleport command', 'Add a /spawn command that teleports players to the world spawn.']
];
for (const [label, prompt] of ideas) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'idea';
  button.dataset.advanced = ['Starter kit', 'Teleport command'].includes(label);
  button.hidden = button.dataset.advanced === 'true';
  button.textContent = label;
  button.addEventListener('click', () => {
    $('prompt').value = prompt;
    updateForm();
    $('prompt').focus();
  });
  $('ideas').append(button);
}

function fileIcon(path) {
  if (path.endsWith('.java')) return '<span class="file-icon file-java">' + icon('code') + '</span>';
  const type = /\.(yml|toml|json)$/.test(path) ? 'file-data' : /\.gradle(\.kts)?$/.test(path) ? 'file-build' : '';
  return '<span class="file-icon ' + type + '">' + icon('file') + '</span>';
}

function renderTree() {
  const root = new Map();
  $('tree').replaceChildren();
  for (const path of Object.keys(project.files).sort()) {
    let folder = root;
    const segments = path.split('/');
    for (const part of segments.slice(0, -1)) {
      if (!folder.has(part)) folder.set(part, new Map());
      folder = folder.get(part);
    }
    folder.set(segments.at(-1), path);
  }
  function draw(folder, target, prefix = '', depth = 0) {
    const entries = [...folder].sort(([aName, a], [bName, b]) => Number(typeof a === 'string') - Number(typeof b === 'string') || aName.localeCompare(bName));
    for (const [name, item] of entries) {
      if (typeof item === 'string') {
        const button = document.createElement('button');
        const label = document.createElement('span');
        button.className = 'tree-file' + (item === currentFile ? ' active' : '');
        button.type = 'button';
        button.title = item;
        button.style.paddingLeft = 22 + depth * 12 + 'px';
        button.innerHTML = fileIcon(item);
        label.className = 'tree-file-name';
        label.textContent = name;
        button.append(label);
        button.addEventListener('click', () => openFile(item));
        target.append(button);
      } else {
        let labelText = name;
        let path = prefix + name;
        let content = item;
        while (content.size === 1 && content.values().next().value instanceof Map) {
          const [childName, child] = content.entries().next().value;
          labelText += '/' + childName;
          path += '/' + childName;
          content = child;
        }
        const details = document.createElement('details');
        const summary = document.createElement('summary');
        const label = document.createElement('span');
        details.open = openFolders.get(path) ?? true;
        details.addEventListener('toggle', () => openFolders.set(path, details.open));
        summary.style.paddingLeft = 5 + depth * 12 + 'px';
        summary.innerHTML = '<span class="chevron">' + icon('chevron') + '</span><span class="tree-icon">' + icon('folder') + '</span>';
        label.className = 'tree-file-name';
        label.textContent = labelText;
        summary.append(label);
        details.append(summary);
        draw(content, details, path + '/', depth + 1);
        target.append(details);
      }
    }
  }
  draw(root, $('tree'));
}

function renderTabs() {
  $('tabs').replaceChildren();
  for (const path of tabs) {
    const tab = document.createElement('div');
    const open = document.createElement('button');
    const label = document.createElement('span');
    const close = document.createElement('button');
    tab.className = 'tab' + (path === currentFile ? ' active' : '');
    open.className = 'tab-open';
    open.type = 'button';
    open.innerHTML = fileIcon(path);
    label.className = 'tab-name';
    label.textContent = path.split('/').at(-1);
    open.append(label);
    open.title = path;
    open.addEventListener('click', () => openFile(path));
    close.type = 'button';
    close.className = 'icon-button tab-close';
    close.innerHTML = icon('x');
    close.setAttribute('aria-label', 'Close ' + label.textContent);
    close.addEventListener('click', () => {
      tabs = tabs.filter((item) => item !== path);
      if (currentFile === path) openFile(tabs.at(-1));
      else renderTabs();
    });
    tab.append(open, close);
    $('tabs').append(tab);
  }
}

const tokenPattern = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(@\w+)|\b(package|import|public|protected|private|final|class|interface|implements|extends|void|new|static|if|else|return|boolean|true|false|int|var)\b|\b([A-Z][A-Za-z0-9_]*)\b|\b(\d+)\b/g;
const tokenClass = ['comment', 'string', 'annotation', 'key', 'type', 'num'];

function refreshCode() {
  const code = $('code').value;
  const highlight = $('highlight');
  highlight.replaceChildren();
  let offset = 0;
  for (const match of code.matchAll(tokenPattern)) {
    highlight.append(code.slice(offset, match.index));
    const token = document.createElement('span');
    token.textContent = match[0];
    token.className = 'token-' + tokenClass[match.slice(1).findIndex(Boolean)];
    highlight.append(token);
    offset = match.index + match[0].length;
  }
  highlight.append(code.slice(offset) + '\n');
  $('line-numbers').textContent = code.split('\n').map((_, index) => index + 1).join('\n');
  syncScroll();
  caretPosition();
}

function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function caretPosition() {
  const before = $('code').value.slice(0, $('code').selectionStart).split('\n');
  $('editor-position').textContent = currentFile ? 'Ln ' + before.length + ', Col ' + (before.at(-1).length + 1) : '';
}
function syncScroll() {
  $('highlight').scrollTop = $('line-numbers').scrollTop = $('code').scrollTop;
  $('highlight').scrollLeft = $('code').scrollLeft;
}

function openFile(path) {
  currentFile = path;
  if (path && !tabs.includes(path)) tabs.push(path);
  renderTree();
  renderTabs();
  $('breadcrumb').replaceChildren();
  $('code-stage').hidden = !path;
  $('empty').hidden = Boolean(path);
  $('editor-language').textContent = path ? ({
    java: 'Java', json: 'JSON', yml: 'YAML', yaml: 'YAML', toml: 'TOML', gradle: 'Gradle', md: 'Markdown', kts: 'Kotlin'
  }[path.split('.').at(-1)] || 'Text') : '';
  if (!path) return caretPosition();
  for (const [index, part] of path.split('/').entries()) {
    if (index) {
      const separator = document.createElement('i');
      separator.innerHTML = icon('chevron');
      $('breadcrumb').append(separator);
    }
    const label = document.createElement('span');
    label.textContent = part;
    $('breadcrumb').append(label);
  }
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'icon-button';
  remove.innerHTML = icon('trash');
  remove.setAttribute('aria-label', 'Delete active file');
  remove.title = 'Delete active file';
  remove.addEventListener('click', () => {
    if (busy || !confirm('Delete ' + path + '?')) return;
    delete project.files[path];
    tabs = tabs.filter((item) => item !== path);
    project.example = false;
    save();
    openFile(tabs.at(-1) || Object.keys(project.files)[0]);
    renderProject();
  });
  $('breadcrumb').append(remove);
  const code = $('code');
  code.value = project.files[path];
  code.setSelectionRange(0, 0);
  code.scrollTop = code.scrollLeft = 0;
  refreshCode();
}

function renderProject() {
  $('project-heading').textContent = project.name || 'Untitled project';
  $('project-platform').textContent = platforms[project.platform];
  $('project-version').textContent = project.version;
  $('build-jar').disabled = busy || buildingJar || !Object.keys(project.files).length;
  $('build-label').textContent = buildingJar ? 'Building…' : builtBefore ? 'Rebuild JAR' : 'Build JAR';
  $('download-jar').hidden = !jar;
  $('export').disabled = busy || !Object.keys(project.files).length;
  $('add-file').disabled = busy;
  $('new-project').disabled = busy;
  $('code').readOnly = busy;
  updateForm();
}

$('code').addEventListener('input', () => {
  if (!currentFile || busy) return;
  project.files[currentFile] = $('code').value;
  project.example = false;
  save();
  updateForm();
  refreshCode();
});
for (const event of ['click', 'keyup', 'select']) $('code').addEventListener(event, caretPosition);
$('code').addEventListener('scroll', syncScroll);
$('prompt').addEventListener('input', updateForm);
$('project-name').addEventListener('input', updateForm);
$('toggle-console').addEventListener('click', () => showLog($('log').hidden));
$('clear-log').addEventListener('click', () => {
  $('log').replaceChildren();
  logCount = 0;
  $('log-count').textContent = '0';
});
$('guide-button').addEventListener('click', () => $('guide').showModal());
document.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', () => button.closest('dialog').close()));

$('new-project').addEventListener('click', () => {
  if (Object.keys(project.files).length && !project.example && !confirm('Start a new project? Export your current files first if you want to keep them.')) return;
  project = { name: '', platform: selected, version: $('game-version').value, files: {} };
  builtBefore = false;
  tabs = [];
  openFolders = new Map();
  $('project-name').value = '';
  $('prompt').value = '';
  $('clear-log').click();
  addLog('New workspace. Select a platform and describe your project.');
  openFile(undefined);
  renderProject();
  save();
  $('project-name').focus();
});
$('add-file').addEventListener('click', () => {
  $('file-error').textContent = '';
  $('file-path').value = '';
  $('file-dialog').showModal();
  $('file-path').focus();
});
$('file-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const path = $('file-path').value.trim();
  const lower = path.toLowerCase();
  const paths = Object.keys(project.files).map((item) => item.toLowerCase());
  if (path.split('/').some((part) => !/^[a-zA-Z0-9_][a-zA-Z0-9_.-]*$/.test(part)) ||
      paths.some((item) => item === lower || item.startsWith(lower + '/') || lower.startsWith(item + '/'))) {
    $('file-error').textContent = 'Use a unique relative path with letters, numbers, dots, underscores, or hyphens.';
    return;
  }
  if (paths.length >= 80) {
    $('file-error').textContent = 'This project already has 80 files.';
    return;
  }
  Object.defineProperty(project.files, path, { value: '', enumerable: true, configurable: true, writable: true });
  project.example = false;
  save();
  $('file-dialog').close();
  openFile(path);
  renderProject();
  $('code').focus();
});

$('check-project').addEventListener('click', () => {
  showLog(true);
  const paths = Object.keys(project.files);
  const metadata = { paper: 'plugin.yml', fabric: 'fabric.mod.json', neoforge: 'neoforge.mods.toml', forge: 'mods.toml' };
  const missing = [];
  if (!paths.some((path) => /^(build\.gradle|build\.gradle\.kts)$/.test(path))) missing.push('Gradle build file');
  if (!paths.some((path) => path.startsWith('src/main/java/') && path.endsWith('.java') && project.files[path].trim())) missing.push('Java source');
  if (!paths.some((path) => path.startsWith('src/main/resources/') && path.split('/').at(-1) === metadata[project.platform] && project.files[path].trim())) missing.push(metadata[project.platform]);
  try {
    if (project.files['src/main/resources/fabric.mod.json']) JSON.parse(project.files['src/main/resources/fabric.mod.json']);
  } catch { missing.push('valid Fabric metadata JSON'); }
  if (missing.length) addLog('Project check found missing or invalid files: ' + missing.join(', ') + '.', 'error');
  else addLog('Project structure passed. Select Build JAR to compile.', 'success');
});

async function post(path, data) {
  const response = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  if (!response.ok) throw new Error((await response.json()).error || 'Request failed.');
  return response;
}

$('prompt-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (busy) return;
  const name = $('project-name').value.trim();
  const prompt = $('prompt').value.trim();
  if (!name || !prompt) return toast('Enter a name and describe your project.');
  const platform = selected;
  const version = $('game-version').value;
  const revision = isRevision();
  if (!revision && !project.example && Object.keys(project.files).length && !confirm('Replace the current project? Export it first if you want to keep a copy.')) return;
  busy = true;
  const formFields = $('prompt-form').querySelectorAll('input, select, textarea, fieldset, .idea');
  formFields.forEach((field) => { field.disabled = true; });
  renderProject();
  showLog(true);
  addLog(revision ? 'Starting project update…' : 'Starting project generation…');
  try {
    const response = await post('/api/generate', { name, prompt, platform, version, files: revision ? project.files : undefined });
    let pending = '';
    let completed = false;
    for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
      pending += chunk;
      const lines = pending.split('\n');
      pending = lines.pop();
      for (const line of lines) {
        const entry = JSON.parse(line);
        if (entry.type === 'error') throw new Error(entry.message);
        if (entry.type === 'log') addLog(entry.message);
        if (entry.type === 'file' && entry.changed) addLog('Wrote ' + entry.path);
        if (entry.type === 'done') {
          const previous = currentFile;
          project = { name, platform, version, files: entry.files };
          if (!revision) builtBefore = false;
          tabs = revision ? tabs.filter((path) => Object.hasOwn(project.files, path)) : [];
          if (!revision) openFolders = new Map();
          openFile(revision && previous && Object.hasOwn(project.files, previous) ? previous : Object.keys(project.files).find((path) => path.endsWith('.java')));
          save();
          addLog('Source ready · ' + Object.keys(project.files).length + ' files.', 'success');
          completed = true;
        }
      }
    }
    if (!completed) throw new Error('The generation stream ended before the project was ready.');
  } catch (error) {
    addLog(error.message, 'error');
  } finally {
    busy = false;
    formFields.forEach((field) => { field.disabled = false; });
    renderProject();
  }
});

$('build-jar').addEventListener('click', async () => {
  if (busy || buildingJar) return;
  const snapshot = JSON.stringify(project);
  buildingJar = true;
  renderProject();
  showLog(true);
  addLog((builtBefore ? 'Rebuilding ' : 'Building ') + project.name + ' for Minecraft ' + project.version + '…');
  try {
    const response = await post('/api/build', { files: project.files });
    let pending = '';
    let completed = false;
    for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
      pending += chunk;
      const lines = pending.split('\n');
      pending = lines.pop();
      for (const line of lines) {
        const entry = JSON.parse(line);
        if (entry.type === 'error') throw new Error(entry.message);
        if (entry.type === 'log') addLog(entry.message);
        if (entry.type === 'done') {
          completed = true;
          if (snapshot !== JSON.stringify(project)) {
            addLog('Files changed during the build. Rebuild to download a JAR with the new changes.');
            continue;
          }
          const bytes = Uint8Array.fromBase64(entry.artifact);
          jar = new Blob([bytes], { type: 'application/java-archive' });
          addLog('Build passed. Your JAR is ready to download.', 'success');
        }
      }
    }
    if (!completed) throw new Error('The build stream ended before the JAR was ready.');
  } catch (error) {
    addLog(error.message, 'error');
  } finally {
    if (snapshot === JSON.stringify(project)) builtBefore = true;
    buildingJar = false;
    renderProject();
  }
});

$('download-jar').addEventListener('click', () => {
  if (!jar) return;
  const name = project.name.replace(/[^a-z0-9_-]/gi, '-') || 'mod-project';
  download(jar, name + '-' + project.version + '.jar');
});

$('export').addEventListener('click', async () => {
  $('export').disabled = true;
  try {
    const response = await post('/api/export', { files: project.files });
    download(await response.blob(), (project.name.replace(/[^a-z0-9_-]/gi, '-') || 'mod-project') + '.zip');
    toast('Project ZIP exported');
  } catch (error) {
    toast(error.message);
  } finally {
    renderProject();
  }
});

$('project-name').value = project.name;
if (!project.example) $('prompt').value = '';
selectPlatform(project.platform);
openFile(Object.keys(project.files).find((path) => path.endsWith('.java')) || Object.keys(project.files)[0]);
renderProject();
addLog(project.example ? 'Loaded the Plugins welcome-message example.' : 'Restored your saved workspace.');
addLog('Ready to generate or edit project files.', 'success');
fetch('/api/status').then((response) => response.json()).then((status) => { ai = status.ai; updateForm(); }).catch(() => {
  addLog('Could not reach the generation server.', 'error');
});
