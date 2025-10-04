/* MarkIt Workspace — folder & file manager (localStorage)
   Added: Image drag & drop / paste to store images as data URIs
*/

/* ====== Elements ====== */
const mdInput    = document.getElementById('md-input');
const preview    = document.getElementById('html-preview');
const themeToggle= document.getElementById('theme-toggle');
const clearMd    = document.getElementById('clear-md');
const copyHtml   = document.getElementById('copy-html');
const exportHtml = document.getElementById('export-html');
const downloadMd = document.getElementById('download-md');
const autosaveIndicator = document.getElementById('autosave-indicator');
const splitToggle = document.getElementById('split-toggle');
const wordCountEl = document.getElementById('word-count');
const readingTimeEl = document.getElementById('reading-time');
const body = document.body;
const explorerEl = document.getElementById('explorer');
const newFileBtn = document.getElementById('new-file');
const newFolderBtn = document.getElementById('new-folder');
const explorerSearch = document.getElementById('explorer-search');
const currentPathEl = document.getElementById('current-path');
const exportWorkspaceBtn = document.getElementById('export-workspace');
const editorPane = document.querySelector('.editor-pane');
const dropHint = document.getElementById('drop-hint');

/* ====== Storage keys & defaults ====== */
const WORKSPACE_KEY = 'markit-workspace-v1';
const THEME_KEY = 'markit-theme-v1';

let workspace = null; // { root: Node }
let activeFileId = null;

/* Node schema:
  { id, type: 'folder'|'file', name, children?: [], content?: '' }
*/

/* ====== Utilities ====== */
function uid(prefix='n'){ return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2,6); }

function saveWorkspace(){
  try { localStorage.setItem(WORKSPACE_KEY, JSON.stringify(workspace)); }
  catch(e){
    alert('Saving workspace failed — localStorage quota may be full (images can be large). Consider exporting workspace and removing some images.');
    console.error(e);
  }
}

function loadWorkspace(){
  const raw = localStorage.getItem(WORKSPACE_KEY);
  if(raw){
    try{
      workspace = JSON.parse(raw);
      return;
    }catch(e){}
  }
  // create default workspace
  workspace = {
    root: {
      id: 'root',
      type: 'folder',
      name: 'root',
      children: [
        { id: uid('f_'), type: 'file', name: 'welcome.md', content: '# Welcome to MarkIt\n\nThis is your workspace. Drag & drop images into the editor to embed and save them.' }
      ]
    }
  };
  saveWorkspace();
}

/* find node + parent by id (DFS) */
function findNodeAndParent(id, node = workspace.root, parent = null){
  if(node.id === id) return { node, parent };
  if(node.type === 'folder'){
    for(const child of node.children || []){
      const res = findNodeAndParent(id, child, node);
      if(res) return res;
    }
  }
  return null;
}

/* path string */
function getPathForId(id){
  const path = [];
  (function dfs(n){
    if(!n) return false;
    if(n.id === id){
      path.unshift(n.name === 'root' ? '' : n.name);
      return true;
    }
    if(n.type === 'folder'){
      for(const c of n.children){
        if(dfs(c)) {
          path.unshift(n.name === 'root' ? '' : n.name);
          return true;
        }
      }
    }
    return false;
  })(workspace.root);
  return '/' + path.filter(Boolean).join('/');
}

/* ====== Explorer rendering ====== */
function renderExplorer(filter = ''){
  explorerEl.innerHTML = '';
  const search = (filter || '').toLowerCase().trim();

  function createNodeEl(node){
    const el = document.createElement('div');
    el.className = 'node';
    el.dataset.id = node.id;

    // show thumbnail for image files if small and content present
    if(node.type === 'file' && typeof node.content === 'string' && node.content.startsWith('data:image')){
      const img = document.createElement('img');
      img.className = 'thumb';
      img.src = node.content;
      el.appendChild(img);
    } else {
      const icon = document.createElement('i');
      icon.setAttribute('data-feather', node.type === 'folder' ? 'folder' : 'file-text');
      icon.style.minWidth = '18px';
      el.appendChild(icon);
    }

    const name = document.createElement('div');
    name.className = 'name';
    name.textContent = node.name;

    const actions = document.createElement('div');
    actions.className = 'node-actions';

    // rename
    const renameBtn = document.createElement('button');
    renameBtn.className = 'btn btn-sm btn-light btn-rename';
    renameBtn.title = 'Rename';
    renameBtn.innerHTML = '<i data-feather="edit-3"></i>';
    renameBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const newName = prompt('New name', node.name);
      if(newName && newName.trim()){
        node.name = newName.trim();
        saveWorkspace();
        renderExplorer(explorerSearch.value);
        if(node.type === 'file' && node.id === activeFileId) updateCurrentPath();
      }
    });

    // delete
    const delBtn = document.createElement('button');
    delBtn.className = 'btn btn-sm btn-outline-danger';
    delBtn.title = 'Delete';
    delBtn.innerHTML = '<i data-feather="trash-2"></i>';
    delBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if(!confirm(`Delete "${node.name}"?`)) return;
      const found = findNodeAndParent(node.id);
      if(found && found.parent){
        found.parent.children = found.parent.children.filter(c => c.id !== node.id);
        // if deleting active file, open another or null
        if(node.type === 'file' && node.id === activeFileId){
          activeFileId = null;
          const firstFile = findFirstFile(workspace.root);
          if(firstFile) openFile(firstFile.id);
          else {
            mdInput.value = '';
            render();
          }
        }
        saveWorkspace();
        renderExplorer(explorerSearch.value);
      }
    });

    // create sub file/folder (for folders)
    if(node.type === 'folder'){
      const addFileBtn = document.createElement('button');
      addFileBtn.className = 'btn btn-sm btn-light';
      addFileBtn.title = 'New file here';
      addFileBtn.innerHTML = '<i data-feather="file-plus"></i>';
      addFileBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const name = prompt('File name', 'untitled.md');
        if(!name) return;
        const newFile = { id: uid('f_'), type: 'file', name: name.trim(), content: '' };
        node.children = node.children || [];
        node.children.unshift(newFile);
        saveWorkspace();
        renderExplorer(explorerSearch.value);
        openFile(newFile.id);
      });

      const addFolderBtn = document.createElement('button');
      addFolderBtn.className = 'btn btn-sm btn-light';
      addFolderBtn.title = 'New folder here';
      addFolderBtn.innerHTML = '<i data-feather="folder-plus"></i>';
      addFolderBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const name = prompt('Folder name', 'New Folder');
        if(!name) return;
        const newFolder = { id: uid('d_'), type: 'folder', name: name.trim(), children: [] };
        node.children = node.children || [];
        node.children.unshift(newFolder);
        saveWorkspace();
        renderExplorer(explorerSearch.value);
      });

      actions.appendChild(addFileBtn);
      actions.appendChild(addFolderBtn);
    }

    actions.appendChild(renameBtn);
    actions.appendChild(delBtn);

    el.appendChild(name);
    el.appendChild(actions);

    // click behavior
    el.addEventListener('click', () => {
      if(node.type === 'file') openFile(node.id);
      else {
        // toggle expand/collapse
        el.classList.toggle('folder-closed');
        const childrenWrap = el.nextSibling;
        if(childrenWrap) childrenWrap.classList.toggle('d-none');
      }
    });

    return el;
  }

  function buildTree(node, container){
    if(node.id === 'root'){
      for(const c of node.children || []){
        buildTree(c, container);
      }
      return true;
    }

    if(search){
      const text = node.name.toLowerCase();
      let matched = text.includes(search);
      if(node.type === 'folder'){
        const childWrap = document.createElement('div');
        childWrap.className = 'children';
        let showAny = false;
        for(const c of node.children || []){
          const sub = buildTree(c, childWrap);
          if(sub) showAny = true;
        }
        if(matched || showAny){
          const nodeEl = createNodeEl(node);
          container.appendChild(nodeEl);
          if(childWrap.childNodes.length) container.appendChild(childWrap);
          return true;
        }
        return false;
      } else {
        if(matched){
          container.appendChild(createNodeEl(node));
          return true;
        }
        return false;
      }
    } else {
      const nodeEl = createNodeEl(node);
      container.appendChild(nodeEl);
      if(node.type === 'folder' && (node.children || []).length){
        const childrenWrap = document.createElement('div');
        childrenWrap.className = 'children';
        for(const c of node.children){
          buildTree(c, childrenWrap);
        }
        container.appendChild(childrenWrap);
      }
      return true;
    }
  }

  const wrapper = document.createElement('div');
  buildTree(workspace.root, wrapper);
  explorerEl.appendChild(wrapper);
  feather.replace();
  highlightActive();
}

function findFirstFile(node){
  if(node.type === 'file') return node;
  for(const c of node.children || []){
    const f = findFirstFile(c);
    if(f) return f;
  }
  return null;
}

function highlightActive(){
  document.querySelectorAll('.node').forEach(n => n.classList.remove('active'));
  if(!activeFileId) return;
  const sel = explorerEl.querySelector(`.node[data-id="${activeFileId}"]`);
  if(sel) sel.classList.add('active');
}

/* ====== File operations ====== */
function openFile(id){
  const found = findNodeAndParent(id);
  if(!found) return;
  const node = found.node;
  if(node.type !== 'file') return;
  activeFileId = node.id;
  mdInput.value = node.content || '';
  render();
  updateStats();
  updateCurrentPath();
  highlightActive();
  localStorage.setItem('markit-last-opened', activeFileId);
}

function persistActiveFile(){
  if(!activeFileId) return;
  const found = findNodeAndParent(activeFileId);
  if(found && found.node && found.node.type === 'file'){
    found.node.content = mdInput.value;
    saveWorkspace();
  }
}

/* ====== Initialization ====== */
loadWorkspace();
renderExplorer();
const last = localStorage.getItem('markit-last-opened');
if(last && findNodeAndParent(last)) openFile(last);
else {
  const first = findFirstFile(workspace.root);
  if(first) openFile(first.id);
}

/* ====== Markdown rendering & editor behavior ====== */
function render(){
  preview.innerHTML = marked.parse(mdInput.value || '');
}

function debounce(fn, wait=300){ let t; return (...args)=>{ clearTimeout(t); t = setTimeout(()=>fn(...args), wait); }; }

function showSaving(state){
  if(state === 'saving'){ autosaveIndicator.textContent = 'Saving...'; autosaveIndicator.classList.remove('text-success'); autosaveIndicator.classList.add('text-warning'); }
  else if(state === 'saved'){ autosaveIndicator.textContent = 'Saved ✓'; autosaveIndicator.classList.remove('text-warning'); autosaveIndicator.classList.add('text-success'); setTimeout(()=>autosaveIndicator.classList.remove('text-success'), 1200); }
  else autosaveIndicator.textContent = '';
}

const saveContent = debounce(()=>{
  showSaving('saving');
  persistActiveFile();
  setTimeout(()=>{ showSaving('saved'); }, 220);
}, 400);

mdInput.addEventListener('input', () => {
  render();
  saveContent();
  updateStats();
});

/* Clear */
clearMd.addEventListener('click', () => {
  if(!confirm('Clear editor content?')) return;
  mdInput.value = '';
  mdInput.dispatchEvent(new Event('input'));
});

/* Copy / Export / Download */
copyHtml.addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(preview.innerHTML); alert('HTML copied to clipboard!'); } catch { alert('Copy failed.'); }
});
exportHtml.addEventListener('click', () => {
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Exported - MarkIt</title></head><body>${preview.innerHTML}</body></html>`;
  const blob = new Blob([html], { type: 'text/html' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'markit-export.html'; a.click(); URL.revokeObjectURL(a.href);
});
downloadMd.addEventListener('click', () => {
  const found = findNodeAndParent(activeFileId);
  const name = (found && found.node && found.node.name) ? found.node.name.replace(/\.[^.]+$/, '') : 'markit';
  const blob = new Blob([mdInput.value], { type: 'text/markdown' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name + '.md'; a.click(); URL.revokeObjectURL(a.href);
});

/* Theme persistence */
const savedTheme = localStorage.getItem(THEME_KEY) || 'light';
setTheme(savedTheme);
themeToggle.addEventListener('click', () => {
  const newTheme = body.classList.contains('dark') ? 'light' : 'dark';
  setTheme(newTheme);
  localStorage.setItem(THEME_KEY, newTheme);
  feather.replace();
});
function setTheme(theme){
  if(theme === 'dark'){ body.classList.add('dark'); themeToggle.innerHTML = `<i data-feather="sun"></i>`; }
  else { body.classList.remove('dark'); themeToggle.innerHTML = `<i data-feather="moon"></i>`; }
  feather.replace();
}

/* Split view toggle (hide preview) */
let split = true;
splitToggle.addEventListener('click', () => {
  split = !split;
  const previewPane = document.querySelector('.preview-pane');
  if(split){ previewPane.style.display = ''; splitToggle.classList.remove('active'); }
  else { previewPane.style.display = 'none'; splitToggle.classList.add('active'); }
});

/* Formatting buttons */
document.querySelectorAll('[data-action]').forEach(btn=>{
  btn.addEventListener('click', () => {
    const action = btn.getAttribute('data-action');
    applyFormatting(action);
    mdInput.focus();
    mdInput.dispatchEvent(new Event('input'));
  });
});
function applyFormatting(action){
  const start = mdInput.selectionStart, end = mdInput.selectionEnd;
  const before = mdInput.value.slice(0, start), sel = mdInput.value.slice(start, end), after = mdInput.value.slice(end);
  const wrap = (pre, post=pre) => { mdInput.value = before + pre + sel + post + after; mdInput.selectionStart = start + pre.length; mdInput.selectionEnd = end + pre.length; };
  switch(action){
    case 'bold': wrap('**','**'); break;
    case 'italic': wrap('*','*'); break;
    case 'h1': wrap('# '); break;
    case 'h2': wrap('## '); break;
    default: break;
  }
}

/* Word count + reading time */
function updateStats(){
  const text = mdInput.value.trim();
  if(!text){ wordCountEl.textContent = '0 words'; readingTimeEl.textContent = '0 min read'; return; }
  const words = text.split(/\s+/).filter(Boolean).length;
  const minutes = Math.max(1, Math.round(words / 200));
  wordCountEl.textContent = `${words} words`;
  readingTimeEl.textContent = `${minutes} min read`;
}

/* Auto-scroll sync */
let isSyncingLeft=false, isSyncingRight=false;
mdInput.addEventListener('scroll', () => {
  if(isSyncingLeft){ isSyncingLeft=false; return; }
  const ratio = mdInput.scrollTop / (mdInput.scrollHeight - mdInput.clientHeight);
  isSyncingRight = true;
  preview.scrollTop = ratio * (preview.scrollHeight - preview.clientHeight);
});
preview.addEventListener('scroll', () => {
  if(isSyncingRight){ isSyncingRight=false; return; }
  const ratio = preview.scrollTop / (preview.scrollHeight - preview.clientHeight);
  isSyncingLeft = true;
  mdInput.scrollTop = ratio * (mdInput.scrollHeight - mdInput.clientHeight);
});

/* Keyboard shortcut: Ctrl/Cmd+S to save/download current file quickly */
window.addEventListener('keydown', (e)=>{
  if((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's'){
    e.preventDefault();
    const found = findNodeAndParent(activeFileId);
    const name = (found && found.node && found.node.name) ? found.node.name.replace(/\.[^.]+$/, '') : 'markit';
    const blob = new Blob([mdInput.value], { type: 'text/markdown' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name + '.md'; a.click(); URL.revokeObjectURL(a.href);
  }
});

/* ====== Explorer controls: new file / folder / search / export workspace ====== */
newFileBtn.addEventListener('click', () => {
  const name = prompt('File name', 'untitled.md');
  if(!name) return;
  const newFile = { id: uid('f_'), type: 'file', name: name.trim(), content: '' };
  workspace.root.children.unshift(newFile);
  saveWorkspace();
  renderExplorer();
  openFile(newFile.id);
});

newFolderBtn.addEventListener('click', () => {
  const name = prompt('Folder name', 'New Folder');
  if(!name) return;
  const newFolder = { id: uid('d_'), type: 'folder', name: name.trim(), children: [] };
  workspace.root.children.unshift(newFolder);
  saveWorkspace();
  renderExplorer();
});

explorerSearch.addEventListener('input', debounce((e) => {
  renderExplorer(e.target.value);
}, 220));

exportWorkspaceBtn.addEventListener('click', () => {
  const data = JSON.stringify(workspace, null, 2);
  const blob = new Blob([data], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'markit-workspace.json'; a.click(); URL.revokeObjectURL(a.href);
});

/* Update path display */
function updateCurrentPath(){
  if(!activeFileId) { currentPathEl.textContent = '/'; return; }
  currentPathEl.textContent = getPathForId(activeFileId);
}

/* Persist editor to node on unload */
window.addEventListener('beforeunload', () => {
  persistActiveFile();
});

/* ====== Image Drag & Drop & Paste handling ====== */

/*
  Behavior:
  - Drop image files onto editor-pane or paste them (Ctrl+V).
  - If image > WARN_SIZE_BYTES, ask user to confirm before storing (warn default 1MB).
  - Each dropped image is saved as a workspace file with content = data URI.
  - A markdown image link (`![name](data:...)`) is inserted at cursor position.
*/

const WARN_SIZE_BYTES = 1 * 1024 * 1024; // 1MB

function isImageFile(file){
  return file && file.type && file.type.startsWith('image/');
}

function readFileAsDataURL(file){
  return new Promise((res, rej) => {
    const reader = new FileReader();
    reader.onload = () => res(reader.result);
    reader.onerror = rej;
    reader.readAsDataURL(file);
  });
}

async function handleImageFileDrop(file){
  if(!isImageFile(file)) return null;
  if(file.size > WARN_SIZE_BYTES){
    const ok = confirm(`"${file.name}" is ${(file.size/1024/1024).toFixed(2)} MB — storing large images can fill browser storage. Continue?`);
    if(!ok) return null;
  }
  try {
    const dataUrl = await readFileAsDataURL(file);
    // create workspace file (store Data URI)
    const safeName = file.name.replace(/\s+/g, '_');
    const newFile = { id: uid('img_'), type: 'file', name: safeName, content: dataUrl };
    workspace.root.children.unshift(newFile);
    saveWorkspace();
    renderExplorer();
    // insert markdown image at cursor
    insertImageMarkdown(dataUrl, safeName);
    return newFile;
  } catch(e){
    console.error('read error', e);
    alert('Failed to read image file.');
    return null;
  }
}

function insertImageMarkdown(dataUrl, filename){
  const start = mdInput.selectionStart || 0;
  const end = mdInput.selectionEnd || 0;
  const before = mdInput.value.slice(0, start);
  const after = mdInput.value.slice(end);
  const alt = filename.replace(/\.[^.]+$/, '');
  // embed data URL directly so preview works immediately without resolution
  const md = `![${alt}](${dataUrl})\n\n`;
  mdInput.value = before + md + after;
  const newCursor = start + md.length;
  mdInput.selectionStart = mdInput.selectionEnd = newCursor;
  mdInput.focus();
  mdInput.dispatchEvent(new Event('input'));
}

/* Drag & Drop handlers */
editorPane.addEventListener('dragover', (e) => {
  e.preventDefault();
  editorPane.classList.add('dragging');
  dropHint.style.opacity = '1';
});

editorPane.addEventListener('dragleave', (e) => {
  // ensure leaving editor area hides drag state
  editorPane.classList.remove('dragging');
  dropHint.style.opacity = '';
});

editorPane.addEventListener('drop', async (e) => {
  e.preventDefault();
  editorPane.classList.remove('dragging');
  dropHint.style.opacity = '';
  const files = Array.from(e.dataTransfer.files || []);
  if(files.length === 0) return;
  // process image files only
  for(const f of files){
    if(isImageFile(f)){
      await handleImageFileDrop(f);
    } else {
      // non-image: optionally treat as file import (not implemented)
      console.warn('Non-image dropped:', f.name);
    }
  }
});

/* Paste handler to capture pasted images */
window.addEventListener('paste', async (e) => {
  const items = e.clipboardData && e.clipboardData.items ? Array.from(e.clipboardData.items) : [];
  for(const it of items){
    if(it.kind === 'file' && it.type.startsWith('image/')){
      const file = it.getAsFile();
      if(file) await handleImageFileDrop(file);
    }
  }
});

/* ====== Small UX: show drop hint for a few seconds on load ====== */
setTimeout(()=>{ dropHint.style.opacity = ''; }, 3500);

/* End of image drag & drop implementation */
