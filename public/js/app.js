// === public/js/app.js ===
let uploaded=[], groups=[], selInit=false;
let publisherSections = [], publisherFolders = [];
let lastMovedId=null, dragEl=null, dropped=false, startOrder=[];

const log=(m,c)=>{
  const el=document.getElementById("log");
  if(!el) return;
  const atBottom=el.scrollHeight-el.scrollTop-el.clientHeight<30;
  el.innerHTML+=`<span class="${c||""}">${m}</span>\n`;
  if(atBottom) el.scrollTop=el.scrollHeight;
};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

function fmt(cmd,val){
  const ed=document.getElementById("editor");
  const sel=window.getSelection();
  if(!sel.rangeCount||!ed.contains(sel.anchorNode)){
    ed.focus();
    if(fmt._savedRange) sel.removeAllRanges(), sel.addRange(fmt._savedRange);
  }
  if(cmd==="formatBlock"&&val){
    const cur=(document.queryCommandValue("formatBlock")||"").toLowerCase();
    if(cur===String(val).toLowerCase()) val="P";
  }
  document.execCommand(cmd,false,val||null);
  fmt._savedRange=sel.rangeCount?sel.getRangeAt(0).cloneRange():null;
}
document.addEventListener("selectionchange",()=>{
  const sel=window.getSelection();
  const ed=document.getElementById("editor");
  if(ed&&sel.rangeCount&&ed.contains(sel.anchorNode)) fmt._savedRange=sel.getRangeAt(0).cloneRange();
});
function getMessage(){
  const editor = document.getElementById("editor");
  const message = editor ? editor.innerText : (window.__publisherPostContent?.message || '');
  return String(message).replace(/\u00a0/g," ").replace(/\n{3,}/g,"\n\n").trim();
}
function getMessageHtml(){
  const editor = document.getElementById("editor");
  return editor ? editor.innerHTML : (window.__publisherPostContent?.messageHtml || '');
}

const es=new EventSource("/logs-stream");
es.onmessage=e=>{
  const line=JSON.parse(e.data);
  let cls="";
  if(/❌|failed|Error/.test(line)) cls="err";
  else if(/✅|published/.test(line)) cls="ok";
  else if(/⏳|Waiting|Uploading/.test(line)) cls="wait";
  log("🖥️ "+line,cls);
};

function getDisplayName(f) {
    const lastDot = f.lastIndexOf('.');
    const ext = lastDot > -1 ? f.slice(lastDot) : '';
    let name = lastDot > -1 ? f.slice(0, lastDot) : f;
    name = name.replace(/^tmp[\\/]+/i, '');
    name = name.replace(/\d{10,14}/g, '').replace(/\d{4}[-_]?\d{2}[-_]?\d{2}/g, '').replace(/[-_]\d{6}/g, '').replace(/\d{2}[-_]\d{2}[-_]\d{2}/g, '').replace(/[-_\s]+/g, ' ').trim();
    return (name || f.replace(/^tmp[\\/]+/i, '')) + ext;
}

function uploadMediaUrl(filename) {
  return '/images/' + String(filename || '').replace(/^\/+/, '').split('/').filter(Boolean).map(encodeURIComponent).join('/');
}

function showMediaPreviewFallback(element) {
  const preview = element && element.closest('.media-thumb__preview');
  if (!preview || preview.querySelector('.media-thumb__missing')) return;
  element.remove();
  const fallback = document.createElement('div');
  fallback.className = 'media-thumb__missing';
  fallback.innerHTML = icon('image', 22) + '<span>Photo unavailable</span>';
  preview.appendChild(fallback);
}

async function loadGroups(){
  try{ groups=await (await fetch("/groups")).json(); }
  catch(e){ log("❌ Cannot load groups: "+e.message,"err"); }
  await loadPublisherGroupPlacement();
  renderGroups();
}

async function loadPublisherGroupPlacement(){
  try {
    const [sectionsResponse, foldersResponse] = await Promise.all([
      fetch('/group-sections', { cache: 'no-store' }),
      fetch('/group-folders', { cache: 'no-store' })
    ]);
    publisherSections = sectionsResponse.ok ? await sectionsResponse.json() : [];
    publisherFolders = foldersResponse.ok ? await foldersResponse.json() : [];
    if (!Array.isArray(publisherSections)) publisherSections = [];
    if (!Array.isArray(publisherFolders)) publisherFolders = [];
  } catch (error) {
    publisherSections = [];
    publisherFolders = [];
    console.warn('Unable to load group placement labels:', error.message);
  }
}

function escapePublisherHtml(value){
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[character]));
}

function publisherFolderPath(folderId){
  const names = [];
  const visited = new Set();
  let current = publisherFolders.find(folder => String(folder.id) === String(folderId));
  while (current && !visited.has(String(current.id))) {
    names.unshift(current.name || 'Untitled folder');
    visited.add(String(current.id));
    current = publisherFolders.find(folder => String(folder.id) === String(current.parentId));
  }
  return names.join(' / ');
}

function groupPlacementLabel(group){
  const section = publisherSections.find(item => String(item.id) === String(group.sectionId));
  const folderPath = group.folderId ? publisherFolderPath(group.folderId) : '';
  const sectionName = section ? section.name : 'Unassigned';
  return `Section: ${sectionName} · Folder: ${folderPath || 'Unfiled'}`;
}

function renderGroups(){
  // 🌟 关键修复：只有“列表里已经有行”时才沿用旧勾选状态；
  // 第一次真正渲染群组时，一律默认全部勾选。
  const renderableGroups = typeof window.getMarketplaceRenderableGroups === 'function'
    ? window.getMarketplaceRenderableGroups()
    : groups;
  const hadRows = document.querySelectorAll(".gchk").length > 0;
  const sel = new Set([...document.querySelectorAll("#groups .gchk:checked")].map(c => c.dataset.groupKey || c.value));
  const oldTops={};
  document.querySelectorAll(".group-row").forEach(r=>{ oldTops[r.dataset.gid]=r.getBoundingClientRect().top; });

  document.getElementById("groups").innerHTML = renderableGroups.map((g,idx)=>{
    const gid = g.gid || ((g.url || '').match(/groups\/(\d+)/) || [])[1] || '';
    const safeName = escapePublisherHtml(g.name || 'Untitled group');
    const safeUrl = escapePublisherHtml(g.url || '');
    const placement = escapePublisherHtml(groupPlacementLabel(g));
    return `<div class="group-row" draggable="true" data-idx="${idx}" data-gid="${g.id}" data-fbgid="${escapePublisherHtml(gid)}">
       <span class="drag-handle" data-icon="chevronDown" title="Drag to reorder"></span>
       <input type="checkbox" class="gchk" value="${safeUrl}" data-group-id="${escapePublisherHtml(g.id)}" data-group-key="${escapePublisherHtml(g.id)}" data-group-url="${safeUrl}" ${hadRows && sel.has(String(g.id)) ? "checked" : ""} onchange="syncSelectAll()">
       <span class="gname-wrap"><span class="gname" title="${safeName}">${safeName}</span><span class="group-placement" title="${placement}">${placement} · #${escapePublisherHtml(gid || '—')}</span></span>
       <small class="group-url"><a href="${safeUrl}" target="_blank" rel="noopener">${safeUrl}</a></small>
       <button class="mini-btn" data-icon="chevronUp" onclick="moveGroup(${idx},-1)" ${idx===0?"disabled":""} aria-label="Move up"></button>
       <button class="mini-btn" data-icon="chevronDown" onclick="moveGroup(${idx},1)" ${idx===renderableGroups.length-1?"disabled":""} aria-label="Move down"></button>
       <button class="mini-btn del" data-icon="x" onclick="confirmDelGroup(this,${g.id})" aria-label="Delete group"></button>
     </div>`;
  }).join("") || "<i>No groups yet — add or link a group before publishing.</i>";

  syncSelectAll();
  attachDragEvents();

  document.querySelectorAll(".group-row").forEach(r=>{
    const old=oldTops[r.dataset.gid];
    if(old!==undefined){
      const dy=old-r.getBoundingClientRect().top;
      if(dy){
        r.style.transition="none";
        r.style.transform=`translateY(${dy}px)`;
        requestAnimationFrame(()=>{ r.style.transition="transform .3s ease"; r.style.transform=""; });
      }
    }
    if(lastMovedId!==null && String(lastMovedId)===r.dataset.gid) r.style.animation="flash .6s ease";
  });
  lastMovedId=null;
}

async function moveGroup(idx,dir){
  const j=idx+dir;
  if(j<0||j>=groups.length) return;
  lastMovedId=groups[idx].id;
  [groups[idx],groups[j]]=[groups[j],groups[idx]];
  renderGroups();
  saveReorder();
}

function attachDragEvents(){
  document.querySelectorAll(".group-row").forEach(row=>{
    row.addEventListener("dragstart", e=>{
      dragEl=row; dropped=false;
      startOrder=groups.map(g=>g.id);
      row.style.opacity="0.4";
      e.dataTransfer.effectAllowed="move";
      try{ e.dataTransfer.setData("text/plain",""+row.dataset.gid); }catch(_){}
    });
    row.addEventListener("dragend", ()=>{
      row.style.opacity="1";
      if(dropped){
        const orderIds=[...document.querySelectorAll(".group-row")].map(r=>parseInt(r.dataset.gid));
        groups.sort((a,b)=>orderIds.indexOf(a.id)-orderIds.indexOf(b.id));
        saveReorder();
      }else{
        groups.sort((a,b)=>startOrder.indexOf(a.id)-startOrder.indexOf(b.id));
      }
      dragEl=null;
      renderGroups();
    });
  });
}

function liveSort(y){
  const list=document.getElementById("groups");
  const all=[...list.querySelectorAll(".group-row")];
  const tops={};
  all.forEach(r=>tops[r.dataset.gid]=r.getBoundingClientRect().top);
  let after=null;
  for(const r of all){
    if(r===dragEl) continue;
    const b=r.getBoundingClientRect();
    if(y < b.top + b.height/2){ after=r; break; }
  }
  const next=dragEl.nextElementSibling;
  if((after && next===after) || (!after && next===null)) return;
  if(after) list.insertBefore(dragEl, after); else list.appendChild(dragEl);
  [...list.querySelectorAll(".group-row")].forEach(r=>{
    const old=tops[r.dataset.gid];
    if(old===undefined) return;
    const dy=old-r.getBoundingClientRect().top;
    if(dy){
      r.style.transition="none";
      r.style.transform=`translateY(${dy}px)`;
      requestAnimationFrame(()=>{ r.style.transition="transform .2s ease"; r.style.transform=""; });
    }
  });
}

function initDragZone(){
  const box=document.getElementById("groupsScroll");
  if(!box || box.dataset.routeBound === '1') return;
  box.dataset.routeBound = '1';
  box.addEventListener("dragover", e=>{
    e.preventDefault();
    e.dataTransfer.dropEffect="move";
    const rect=box.getBoundingClientRect();
    if(e.clientY>rect.bottom-40) box.scrollTop+=10;
    else if(e.clientY<rect.top+40) box.scrollTop-=10;
    if(dragEl) liveSort(e.clientY);
  });
  box.addEventListener("drop", e=>{
    e.preventDefault();
    if(dragEl) lastMovedId=parseInt(dragEl.dataset.gid);
    dropped=true;
  });
}

async function saveReorder(){
  try{ await fetch("/groups/reorder",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({ids:groups.map(g=>g.id)})}); }catch(e){}
}

function showGroupErr(msg){
  const el=document.getElementById("groupErr");
  if(!el)return;
  if(!msg){el.style.display="none";el.textContent="";return;}
  el.textContent=msg;el.style.display="block";
}

function normalizeGroupUrl(u){
  const m=(u||"").match(/(?:https?:\/\/)?(?:www\.|m\.|web\.)?facebook\.com\/groups\/(\d+)\/?/i);
  if(!m || m[1].length!==16) return null;
  return "https://www.facebook.com/groups/"+m[1];
}

async function addGroup(){
  const nameEl=document.getElementById("gname"), urlEl=document.getElementById("gurl");
  const name=nameEl.value.trim();
  const raw=urlEl.value.trim();
  if(!name){ showGroupErr("Please enter a group name"); nameEl.style.border="2px solid #ff5c5c"; nameEl.focus(); return; }
  if(/https?:\/\/|facebook\.com/i.test(name)){ showGroupErr("Name cannot be a URL"); nameEl.style.border="2px solid #ff5c5c"; nameEl.focus(); return; }
  if(name.length>40){ showGroupErr("Name too long (max 40)"); nameEl.style.border="2px solid #ff5c5c"; nameEl.focus(); return; }
  nameEl.style.border="1px solid #555";

  if(!raw){ showGroupErr("Please enter a group URL"); urlEl.style.border="2px solid #ff5c5c"; urlEl.focus(); return; }
  const url=normalizeGroupUrl(raw);
  if(!url){ showGroupErr("Wrong format: must be .../groups/ + exactly 16 digits"); urlEl.style.border="2px solid #ff5c5c"; urlEl.focus(); return; }
  if(groups.some(g=>g.url===url)){ showGroupErr("Duplicate group"); urlEl.style.border="2px solid #ff5c5c"; return; }
  urlEl.style.border="1px solid #555";
  showGroupErr(null);

  const r=await (await fetch("/groups",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name,url})})).json();
  groups=r.groups; renderGroups();
  nameEl.value=""; urlEl.value="";
}

async function delGroup(id){
  const r=await (await fetch("/groups/delete",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id})})).json();
  groups=r.groups; renderGroups();
}

async function handleMediaFiles(fileList){
  const supportedMediaName = /\.(?:png|jpe?g|webp|gif|mp4|m4v|mov|webm|mkv|avi)$/i;
  const files = [...(fileList || [])].filter(f => f && (
    /^(?:image|video)\//i.test(String(f.type || '')) || supportedMediaName.test(String(f.name || ''))
  ));
  const room = 20 - uploaded.length;
  if (!files.length) return;
  if (files.length > room) {
    log(`⚠️ Maximum 20 files. ${files.length - Math.max(room, 0)} file(s) skipped.`, 'wait');
  }
  for(const f of files.slice(0, Math.max(room, 0))){
    log(`⬆ Uploading ${f.name} ...`);
    try {
      const b64=await new Promise((res, reject)=>{const r=new FileReader();r.onload=()=>res(r.result.split(",")[1]);r.onerror=reject;r.readAsDataURL(f);});
      const response=await fetch("/upload",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:f.name,dataBase64:b64})});
      const result=await response.json();
      if(result.success){
        if(!uploaded.includes(result.savedAs)) uploaded.push(result.savedAs);
        dirty = true;
        log(`✅ Saved as ${getDisplayName(result.savedAs)}`,"ok");
        renderThumbs();
      } else { log(`❌ ${result.error || 'Upload failed'}`,"err"); }
    } catch (error) { log(`❌ ${error.message || 'Upload failed'}`, 'err'); }
  }
  const input = document.getElementById('files');
  if (input) input.value = '';
}
window.handleMediaFiles = handleMediaFiles;
function bindMediaInput(){
  const input = document.getElementById('files');
  if (!input || input.dataset.routeBound === '1') return;
  input.dataset.routeBound = '1';
  input.addEventListener('change', e => handleMediaFiles(e.target.files));
}

function selectableGroupCheckboxes(){
  return [...document.querySelectorAll("#groups .gchk")].filter(c => {
    const row = c.closest('.group-row');
    return row && !row.hidden && getComputedStyle(row).display !== 'none';
  });
}
function toggleAll(on){
  selectableGroupCheckboxes().forEach(c => { c.checked = !!on; });
  syncSelectAll();
  if (typeof updatePublisherUI === 'function') updatePublisherUI();
}
function syncSelectAll(){
  const all=selectableGroupCheckboxes();
  const el=document.getElementById("selectAll");
  if(el){
    const checked = all.filter(c => c.checked).length;
    el.checked = all.length > 0 && checked === all.length;
    el.indeterminate = checked > 0 && checked < all.length;
  }
}

async function publish(directMode){
  const message=getMessage();
  if(!message && !uploaded.length) return showToast("Add a message or upload at least one image/video", "err");
  return directMode && typeof choosePublishMode === 'function'
    ? choosePublishMode(directMode)
    : openPublishChoice('group');
}

function isVideo(f){ return /\.(mp4|mkv|mov|webm|avi|m4v)$/i.test(f); }

// [RULE: media.upload]
function renderThumbs(){
  const el=document.getElementById("thumbs");
  if(!el) return;
  const escText = value => typeof esc === 'function' ? esc(value) : String(value || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  el.innerHTML = uploaded.map(f=>{
    const vid=isVideo(f);
    const displayName = getDisplayName(f); 
    const safeF = f.replace(/'/g, "\\'");   
    const cover = uploaded[0] === f;
      return `<div class="media-thumb" draggable="true" data-filename="${escText(f)}" title="Drag to reorder">
       <div class="media-thumb__preview">
       ${vid
        ? `<video src="${uploadMediaUrl(f)}" data-fname="${safeF}" muted playsinline preload="metadata" onclick="viewFile('${safeF}')"></video>`
        : `<img src="${uploadMediaUrl(f)}" alt="${escText(displayName)}" onerror="showMediaPreviewFallback(this)" onclick="viewFile('${safeF}')">`}
       </div>
       <div class="media-thumb__body">
         <label class="media-thumb__select" onclick="event.stopPropagation()">
           <input class="media-select-checkbox" type="checkbox" data-filename="${escText(f)}" aria-label="Select ${escText(displayName)}">
         </label>
         <span class="media-thumb__name">${vid ? icon('play', 12) : icon('image', 12)} ${escText(displayName)}</span><span title="Drag to reorder">⋮⋮</span>
       </div>
       ${cover ? '<div class="media-thumb__cover-label">' + icon('check', 10) + ' Cover photo</div>' : ''}
      <div class="media-thumb__actions">
        ${cover ? '' : `<button type="button" class="secondary-btn" onclick="makeCover('${safeF}')" title="Set as cover">Set cover</button>`}
        <button type="button" class="secondary-btn" onclick="viewFile('${safeF}')" title="View media">View</button>
        <button type="button" class="danger-btn" onclick="confirmRemoveImg(this,'${safeF}')" title="Delete media">Delete</button>
      </div>
    </div>`;
  }).join("");
  
  el.querySelectorAll("video").forEach(v=>{
    v.addEventListener("error", () => showMediaPreviewFallback(v));
  });
   el.querySelectorAll('.media-thumb').forEach(card => {
     card.addEventListener('click', event => {
       if (card.classList.contains('is-dragging') || event.target.closest('img, video, button, input, label, a')) return;
       const checkbox = card.querySelector('.media-select-checkbox');
       if (!checkbox) return;
       checkbox.checked = !checkbox.checked;
       if (typeof syncMediaSelection === 'function') syncMediaSelection();
     });
     card.addEventListener('dragstart', e => {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', card.dataset.filename);
      card.classList.add('is-dragging');
    });
    card.addEventListener('dragend', () => card.classList.remove('is-dragging'));
    card.addEventListener('dragover', e => e.preventDefault());
    card.addEventListener('drop', e => {
      e.preventDefault();
      const from = e.dataTransfer.getData('text/plain');
      const to = card.dataset.filename;
      const a = uploaded.indexOf(from), b = uploaded.indexOf(to);
      if (a < 0 || b < 0 || a === b) return;
      const moved = uploaded.splice(a, 1)[0];
      uploaded.splice(uploaded.indexOf(to), 0, moved);
      renderThumbs();
    });
  });
}

function makeCover(filename){
  const index = uploaded.indexOf(filename);
  if (index <= 0) return;
  uploaded.unshift(uploaded.splice(index, 1)[0]);
  renderThumbs();
}

function viewFile(f){
  const vid=isVideo(f);
  document.getElementById("previewContent").innerHTML = vid
    ? `<video src="${uploadMediaUrl(f)}" controls autoplay style="max-width:88vw;max-height:86vh;border-radius:8px"></video>`
    : `<img src="${uploadMediaUrl(f)}" onerror="this.replaceWith(Object.assign(document.createElement('div'), {textContent:'Photo unavailable', style:'color:#fff;padding:24px'}))" style="max-width:88vw;max-height:86vh;border-radius:8px">`;
  document.getElementById("previewModal").style.display="flex";
}
function closePreview(){
  document.getElementById("previewModal").style.display="none";
  document.getElementById("previewContent").innerHTML="";
}

async function removeImg(filename){
  try{ await fetch("/upload/delete",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({filename})}); }catch(e){}
  uploaded=uploaded.filter(f=>f!==filename);
  renderThumbs();
  log(`🗑️ Removed ${getDisplayName(filename)}`,"err"); 
}

async function removeSelectedImages(){
  const filenames = [...document.querySelectorAll('.media-select-checkbox:checked')]
    .map(input => input.dataset.filename)
    .filter(Boolean);
  if (!filenames.length) return;
  showConfirm({
    msg: `Delete ${filenames.length} selected file${filenames.length === 1 ? '' : 's'}?`,
    yesText: 'Delete selected',
    onYes: async () => {
      for (const filename of filenames) await removeImg(filename);
    }
  });
}

let confirmCallback=null;
function showConfirm(msg,onYes,okText){
  const options = msg && typeof msg === 'object'
    ? msg
    : { msg, onYes, yesText: okText, icon: 'trash' };
  document.getElementById("confirmMsg").textContent=options.msg || 'Are you sure?';
  confirmCallback=options.onYes;
  const ci=document.getElementById("confirmIcon"); if(ci) ci.innerHTML=icon(options.icon || 'trash', 28);
  const ok=document.getElementById("confirmOkBtn"); if(ok) ok.innerHTML=icon('check', 15) + ' ' + (options.yesText || "Delete");
  document.getElementById("confirmModal").style.display="flex";
}
function closeConfirm(){
  document.getElementById("confirmModal").style.display="none";
  confirmCallback=null;
}
function confirmDelGroup(btn,id){ showConfirm(`Delete group?`, ()=>delGroup(id)); }
function confirmRemoveImg(btn,filename){ showConfirm(`Delete file?`, ()=>removeImg(filename)); }

["gurl","gname"].forEach(id=>document.getElementById(id)?.addEventListener("input",e=>{
  showGroupErr(null);
  e.target.style.border="1px solid #555";
}));

// 粘贴消毒 & 展开收缩
(function(){
  const ed=document.getElementById("editor");
  if(!ed)return;
  ed.addEventListener("paste",e=>{
    e.preventDefault();
    const cd=e.clipboardData||window.clipboardData;
    let text=cd.getData("text/plain")||"", html=cd.getData("text/html")||"";
    if(!html && text){ document.execCommand("insertText",false,text); return; }
    if(html){
      const tmp=document.createElement("div");
      tmp.innerHTML=html;
      tmp.querySelectorAll("script,style,meta,link,img,svg,iframe,object,embed").forEach(n=>n.remove());
      const ALLOWED=new Set(["B","I","STRONG","EM","H1","H2","H3","H4","H5","H6","BLOCKQUOTE","UL","OL","LI","BR","DIV","P"]);
      const walk=(node)=>{
        for(let i=node.childNodes.length-1;i>=0;i--){
          const child=node.childNodes[i];
          if(child.nodeType===1){
            if(!ALLOWED.has(child.tagName)){
              while(child.firstChild) node.insertBefore(child.firstChild,child);
              node.removeChild(child);
            }else{
              while(child.attributes.length>0) child.removeAttribute(child.attributes[0].name);
              walk(child);
            }
          }
        }
      };
      walk(tmp);
      document.execCommand("insertHTML",false,tmp.innerHTML);
    }
  });
})();

function syncExpandButtonState(){
  const ed=document.getElementById("editor");
  const b=document.getElementById("expandBtn");
  if(!ed||!b) return;
  const limited=ed.classList.contains("limited");
  b.textContent=limited?"⤢":"⤡";
  b.title=limited?"Expand":"Limit height";
}
function toggleExpand(){
  const ed=document.getElementById("editor");
  if(!ed) return;
  const limited=ed.classList.toggle("limited");
  localStorage.setItem("editorLimited",limited?"1":"0");
  syncExpandButtonState();
}
function mountPublisherApp(){
  const ed=document.getElementById("editor");
  if(!document.body || !['post', 'market'].includes(document.body.dataset.page)) return;
  bindMediaInput();
  initDragZone();
  loadGroups();
  if (ed) {
    if(localStorage.getItem("editorLimited")==="1") ed.classList.add("limited");
    syncExpandButtonState();
  }
  if (typeof renderThumbs === 'function') renderThumbs();
  if (typeof refreshPrefHint === 'function') refreshPrefHint();
}
window.mountPublisherApp = mountPublisherApp;
mountPublisherApp();

window.resetPublisherComposerState = function resetPublisherComposerState(){
  uploaded.length = 0;
  window.__publisherPostContent = null;
  window.__publisherPlanReference = null;
  if (typeof window.marketplaceAccountId !== 'undefined') window.marketplaceAccountId = '';
};

/* ===== Publish card settings hint ===== */
function refreshPrefHint(){
  const el = document.getElementById('prefHint');
  if(!el) return;
  const p = getPrefs();
  el.innerHTML = `
  <div class="pref-panel">
    <div class="pref-item ${p.dryRun ? 'tone-warn' : 'tone-ok'}">
      <span class="p-icon">${icon('flask', 18)}</span>
      <span class="p-label">Test Mode
        <span class="p-sub">${p.dryRun ? 'Test Mode is ON — no post will be published to Facebook.' : 'Test Mode is OFF — posts will be published to Facebook.'}</span>
      </span>
      <span class="p-value">${p.dryRun ? 'ON' : 'OFF'}</span>
    </div>
    <div class="pref-item tone-info">
      <span class="p-icon">${icon('clock', 18)}</span>
      <span class="p-label">Wait Between Posts
        <span class="p-sub">Applies to Group Post & Marketplace</span>
      </span>
      <span class="p-value">${getWaitSec()}s</span>
    </div>
    <div class="pref-item ${p.closeTab ? 'tone-info' : 'tone-mute'}">
      <span class="p-icon">${icon('trash', 18)}</span>
      <span class="p-label">Auto-Close Window
        <span class="p-sub">${p.closeTab ? 'Account Window closes after each post' : 'Account Windows stay open after posting'}</span>
      </span>
      <span class="p-value">${p.closeTab ? 'ON' : 'OFF'}</span>
    </div>
    <div class="pref-edit">${icon('pencil', 14)} Configure publishing options in <b>Basic Settings</b></div>
  </div>`;
}
