// [RULE: ai-caption.tag-tree]
(() => {
  const $ = selector => document.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const escape = value => typeof clEscape === 'function' ? clEscape(value) : String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const idOf = value => Number(value);
  let skipTreeDeleteConfirm = false;
  const nodeById = id => captionTagTree.find(node => idOf(node.id) === idOf(id)) || null;
  const tagById = id => captionTags.find(tag => idOf(tag.id) === idOf(id)) || null;
  const compareTagNames = (left, right) => String(tagById(left.id)?.tag || '').localeCompare(String(tagById(right.id)?.tag || ''), undefined, { numeric: true, sensitivity: 'base' }) || left.id - right.id;
  const childrenOf = parentId => captionTagTree.filter(node => node.parentId === (parentId === null ? null : idOf(parentId))).sort(compareTagNames);
  const hasChildren = id => childrenOf(id).length > 0;
  const isDescendant = (candidateId, ancestorId) => { let current = nodeById(candidateId); while (current?.parentId !== null && current) { if (idOf(current.parentId) === idOf(ancestorId)) return true; current = nodeById(current.parentId); } return false; };
  const renumber = parentId => childrenOf(parentId).forEach((node, index) => { node.order = index; });
  const normalizeOrders = () => [...new Set(captionTagTree.map(node => node.parentId))].forEach(renumber);
  const queryValue = () => ($('#captionTagValue')?.value || '').trim().replace(/^#+/, '').toLowerCase();
  const visibleIds = () => {
    const query = queryValue();
    if (!query) return new Set(captionTagTree.map(node => idOf(node.id)));
    const visible = new Set();
    captionTagTree.forEach(node => { if (!String(tagById(node.id)?.tag || '').toLowerCase().includes(query)) return; visible.add(idOf(node.id)); let parent = nodeById(node.parentId); while (parent) { visible.add(idOf(parent.id)); parent = nodeById(parent.parentId); } });
    return visible;
  };

  function treeMarkup(node, visible) {
    if (!visible.has(idOf(node.id))) return '';
    const tag = tagById(node.id); const children = childrenOf(node.id).filter(child => visible.has(idOf(child.id)));
    const expanded = !node.collapsed;
    const disclosure = children.length ? '<button type="button" class="cl-tag-tree-disclosure" data-toggle-caption-tag-tree="' + node.id + '" aria-label="' + (expanded ? 'Collapse' : 'Expand') + ' ' + escape(tag?.tag || 'tag') + '">' + (expanded ? '−' : '+') + '</button>' : '<span class="cl-tag-tree-disclosure is-empty" aria-hidden="true">·</span>';
    const childMarkup = children.length && expanded ? '<div class="cl-tag-tree-children" role="group">' + children.map(child => treeMarkup(child, visible)).join('') + '</div>' : '';
    return '<div class="cl-tag-tree-branch" data-caption-tag-branch="' + node.id + '" role="treeitem" aria-expanded="' + (children.length ? String(expanded) : 'true') + '"><div class="cl-tag-tree-row">' + disclosure + '<div class="cl-tag-bubble cl-tag-tree-bubble' + (node.dragging ? ' is-dragging' : '') + '" role="listitem" draggable="true" tabindex="0" data-caption-tag-id="' + node.id + '" aria-label="' + escape(tag?.tag || 'tag') + '"><span class="cl-tag-bubble__text">' + escape(tag?.tag || '') + '</span><button type="button" class="cl-tag-tree-more" data-caption-tag-more="' + node.id + '" aria-label="More options for ' + escape(tag?.tag || 'tag') + '">⋯</button></div></div>' + childMarkup + '</div>';
  }

  function clearDropState() { $$('.cl-tag-tree-bubble.is-drop-left, .cl-tag-tree-bubble.is-drop-right').forEach(node => node.classList.remove('is-drop-left', 'is-drop-right')); }
  function dropSide(bubble, clientX) { const rect = bubble.getBoundingClientRect(); return clientX < rect.left + rect.width / 2 ? 'sibling' : 'child'; }
  function markDropTarget(target, draggedId, clientX) { clearDropState(); if (!target) return ''; const targetId = idOf(target.dataset.captionTagId); if (!nodeById(targetId) || targetId === idOf(draggedId) || isDescendant(targetId, draggedId)) return ''; const side = dropSide(target, clientX); target.classList.add(side === 'child' ? 'is-drop-right' : 'is-drop-left'); return side; }

  async function saveTree() {
    normalizeOrders();
    const response = await fetch('/api/caption-tag-tree', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nodes: captionTagTree.map(node => ({ tagId: idOf(node.id), parentId: node.parentId, order: node.order })) }) });
    const result = await readJsonResponse(response, 'Unable to save tag tree');
    if (!response.ok || result.success === false) throw new Error(result.error || 'Unable to save tag tree');
  }

  async function moveTreeNode(sourceId, targetId, side) {
    const source = nodeById(sourceId); const target = nodeById(targetId); if (!source || !target || source.id === target.id || isDescendant(target.id, source.id)) return;
    const oldParent = source.parentId; const targetParent = side === 'child' ? target.id : target.parentId;
    captionTagTree.splice(captionTagTree.indexOf(source), 1); source.parentId = targetParent; captionTagTree.push(source);
    const siblings = childrenOf(targetParent); const targetIndex = side === 'child' ? siblings.length : siblings.findIndex(node => idOf(node.id) === idOf(target.id));
    siblings.splice(Math.max(0, targetIndex), 0, source); siblings.forEach((node, index) => { node.order = index; }); renumber(oldParent); renderCaptionTags();
    try { await saveTree(); showToast('Tag tree updated', 'ok'); } catch (error) { await loadCaptionTags(); showToast(error.message || 'Unable to save tag tree', 'error'); }
  }

  function closeTreeMenu() { const menu = $('#captionTagTreeMenu'); if (menu) menu.hidden = true; }
  function openTreeMenu(id, x, y) { ensureTreeControls(); const menu = $('#captionTagTreeMenu'); menu.dataset.tagId = String(id); menu.style.left = Math.min(x, window.innerWidth - 205) + 'px'; menu.style.top = Math.min(y, window.innerHeight - 150) + 'px'; menu.hidden = false; }
  function startInlineEdit(id) {
    const bubble = document.querySelector('[data-caption-tag-id="' + id + '"]'); const text = bubble?.querySelector('.cl-tag-bubble__text'); const tag = tagById(id); if (!bubble || !text || !tag || bubble.querySelector('.cl-tag-tree-inline-input')) return;
    const input = document.createElement('input'); input.type = 'text'; input.className = 'cl-tag-tree-inline-input'; input.maxLength = 100; input.value = tag.tag; input.setAttribute('aria-label', 'Edit ' + tag.tag); text.replaceWith(input); input.focus(); input.select();
    let finished = false;
    const finish = async save => { if (finished) return; finished = true; const value = input.value.trim(); if (!save || !value) { renderCaptionTags(); return; } input.disabled = true; try { const response = await fetch('/api/caption-tags', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, tag: value }) }); const result = await readJsonResponse(response, 'Unable to save tag'); if (!response.ok || result.success === false) throw new Error(result.error || 'Unable to save tag'); await loadCaptionTags(); showToast('Tag updated', 'ok'); } catch (error) { renderCaptionTags(); showToast(error.message || 'Unable to save tag', 'error'); } };
    input.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); finish(true); } else if (event.key === 'Escape') { event.preventDefault(); finish(false); } }); input.addEventListener('blur', () => finish(true)); input.addEventListener('pointerdown', event => event.stopPropagation());
  }
  function openTreeDelete(id) { ensureTreeControls(); const node = nodeById(id); const tag = tagById(id); if (!node || !tag) return; if (skipTreeDeleteConfirm) return deleteTreeNode(id); const modal = $('#captionTagTreeDeleteModal'); modal.dataset.tagId = String(id); const skip = $('#captionTagTreeDeleteSkip'); if (skip) skip.checked = false; $('#captionTagTreeDeleteMessage').textContent = 'Delete ' + tag.tag + '? Its child bubbles will move to its parent.'; modal.classList.remove('is-hidden'); }
  function closeTreeDelete() { $('#captionTagTreeDeleteModal')?.classList.add('is-hidden'); }
  async function deleteTreeNode(idOverride = '') { const id = idOf(idOverride || $('#captionTagTreeDeleteModal')?.dataset.tagId); if (!id) return; const skipConfirmation = $('#captionTagTreeDeleteSkip')?.checked === true; closeTreeDelete(); try { const response = await fetch('/api/caption-tags/' + encodeURIComponent(id), { method: 'DELETE' }); const result = await readJsonResponse(response, 'Unable to delete tag'); if (!response.ok || result.success === false) throw new Error(result.error || 'Unable to delete tag'); if (skipConfirmation) skipTreeDeleteConfirm = true; await loadCaptionTags(); showToast('Tag deleted', 'ok'); } catch (error) { showToast(error.message || 'Unable to delete tag', 'error'); } }
  function bindTreeControls(list) {
    $$('[data-toggle-caption-tag-tree]', list).forEach(button => button.addEventListener('click', event => { event.stopPropagation(); const node = nodeById(button.dataset.toggleCaptionTagTree); if (node) { node.collapsed = !node.collapsed; renderCaptionTags(); } }));
    $$('[data-caption-tag-more]', list).forEach(button => button.addEventListener('click', event => { event.stopPropagation(); openTreeMenu(button.dataset.captionTagMore, button.getBoundingClientRect().right + 6, button.getBoundingClientRect().top); }));
    $$('[data-caption-tag-id]', list).forEach(bubble => {
      const id = idOf(bubble.dataset.captionTagId);
      bubble.addEventListener('contextmenu', event => { event.preventDefault(); openTreeMenu(id, event.clientX, event.clientY); });
      bubble.addEventListener('dragstart', event => { bubble.classList.add('is-dragging'); event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', String(id)); captionTagPointerTreeDrag = { id }; });
      bubble.addEventListener('dragend', () => { bubble.classList.remove('is-dragging'); captionTagPointerTreeDrag = null; clearDropState(); });
      bubble.addEventListener('dragover', event => { event.preventDefault(); markDropTarget(bubble, captionTagPointerTreeDrag?.id || event.dataTransfer.getData('text/plain'), event.clientX); });
      bubble.addEventListener('drop', async event => { event.preventDefault(); const sourceId = idOf(event.dataTransfer.getData('text/plain') || captionTagPointerTreeDrag?.id); const side = markDropTarget(bubble, sourceId, event.clientX); clearDropState(); captionTagPointerTreeDrag = null; if (side) await moveTreeNode(sourceId, id, side); });
      bubble.addEventListener('pointerdown', event => { if (event.button !== 0 || event.target.closest('button')) return; captionTagPointerTreeDrag = { id, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, moved: false }; bubble.setPointerCapture?.(event.pointerId); });
      bubble.addEventListener('pointermove', event => { const drag = captionTagPointerTreeDrag; if (!drag || drag.pointerId !== event.pointerId) return; if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 4) { drag.moved = true; bubble.classList.add('is-dragging'); } if (drag.moved) { markDropTarget(document.elementFromPoint(event.clientX, event.clientY)?.closest?.('[data-caption-tag-id]'), id, event.clientX); event.preventDefault(); } });
      bubble.addEventListener('pointerup', async event => { const drag = captionTagPointerTreeDrag; if (!drag || drag.pointerId !== event.pointerId) return; const target = document.elementFromPoint(event.clientX, event.clientY)?.closest?.('[data-caption-tag-id]'); const side = drag.moved ? markDropTarget(target, id, event.clientX) : ''; bubble.classList.remove('is-dragging'); captionTagPointerTreeDrag = null; clearDropState(); if (side && target) await moveTreeNode(id, idOf(target.dataset.captionTagId), side); });
      bubble.addEventListener('pointercancel', () => { captionTagPointerTreeDrag = null; bubble.classList.remove('is-dragging'); clearDropState(); });
    });
  }

  function renderCaptionTags() {
    const list = $('#captionTagList'); const empty = $('#captionTagEmpty'); if (!list) return; const visible = visibleIds(); const roots = childrenOf(null).filter(node => visible.has(idOf(node.id))); list.innerHTML = roots.length ? '<div class="cl-tag-tree-root" role="group">' + roots.map(node => treeMarkup(node, visible)).join('') + '</div>' : '<p class="cl-template-empty">' + (queryValue() ? 'No matching tags.' : 'No tags saved yet.') + '</p>'; if (empty) empty.classList.add('is-hidden'); bindTreeControls(list); const panel = $('#captionTagConnections'); if (panel) panel.hidden = true; }
  function setTreeCollapse(collapsed) { captionTagTree.forEach(node => { if (hasChildren(node.id)) node.collapsed = collapsed; }); renderCaptionTags(); const button = $('#toggleCaptionTagTreeButton'); if (button) button.textContent = collapsed ? 'Expand all' : 'Collapse all'; }
  function toggleTreeCollapse() { setTreeCollapse(captionTagTree.some(node => hasChildren(node.id) && !node.collapsed)); }

  function ensureTreeControls() {
    if (!$('#captionTagTreeMenu')) document.body.insertAdjacentHTML('beforeend', '<div id="captionTagTreeMenu" class="cl-tag-tree-menu" role="menu" hidden><button type="button" data-caption-tree-action="edit">Edit bubble</button><button type="button" data-caption-tree-action="delete">Delete bubble</button></div>');
    if (!$('#captionTagTreeDeleteModal')) document.body.insertAdjacentHTML('beforeend', '<div id="captionTagTreeDeleteModal" class="cl-modal-backdrop is-hidden" role="dialog" aria-modal="true" aria-labelledby="captionTagTreeDeleteTitle"><div class="cl-modal"><div class="cl-modal-header"><div><h2 id="captionTagTreeDeleteTitle">Delete tag bubble</h2><p id="captionTagTreeDeleteMessage"></p></div><button type="button" class="cl-modal-close" data-caption-tree-close-delete aria-label="Close">×</button></div><label class="cl-tag-tree-delete-skip"><input type="checkbox" id="captionTagTreeDeleteSkip"><span>Do not show this delete confirmation again</span></label><div class="cl-modal-footer"><button type="button" class="cl-button cl-button-ghost" data-caption-tree-close-delete>Cancel</button><button type="button" class="cl-button cl-button-danger" data-caption-tree-confirm-delete>Delete</button></div></div></div>');
    const menu = $('#captionTagTreeMenu'); if (menu.dataset.bound === 'true') return; menu.dataset.bound = 'true';
    menu.addEventListener('click', event => { const action = event.target.dataset.captionTreeAction; const id = idOf(menu.dataset.tagId); closeTreeMenu(); if (action === 'edit') startInlineEdit(id); else if (action === 'delete') openTreeDelete(id); });
    $('#captionTagTreeDeleteModal').addEventListener('click', event => { if (event.target.id === 'captionTagTreeDeleteModal') closeTreeDelete(); }); $$('[data-caption-tree-close-delete]').forEach(button => button.addEventListener('click', closeTreeDelete)); const confirmDelete = $('[data-caption-tree-confirm-delete]'); confirmDelete.onclick = () => deleteTreeNode(); document.addEventListener('click', event => { if (!event.target.closest('#captionTagTreeMenu, [data-caption-tag-more]')) closeTreeMenu(); }); document.addEventListener('keydown', event => { if (event.key === 'Escape') { closeTreeMenu(); closeTreeDelete(); } });
  }

  window.ensureCaptionTagDictionary = function ensureCaptionTagDictionary() { const section = $('#captionTagDictionary'); if (!section) return; ensureTreeControls(); const oldExpandButton = $('#expandCaptionTagTreeButton'); const oldCollapseButton = $('#collapseCaptionTagTreeButton'); const oldToolbar = oldExpandButton?.parentElement || oldCollapseButton?.parentElement; if (oldToolbar && !$('#toggleCaptionTagTreeButton')) oldToolbar.innerHTML = '<button type="button" class="cl-button cl-button-ghost" id="toggleCaptionTagTreeButton">Collapse all</button>'; const input = $('#captionTagValue'); const button = $('#saveCaptionTagButton'); if (input && input.dataset.treeBound !== 'true') { input.dataset.treeBound = 'true'; input.addEventListener('input', renderCaptionTags); input.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); saveCaptionTag(); } }); } if (button && button.dataset.treeBound !== 'true') { button.dataset.treeBound = 'true'; button.dataset.tiktokBound = 'true'; button.addEventListener('click', saveCaptionTag); } const toggleButton = $('#toggleCaptionTagTreeButton'); if (toggleButton && toggleButton.dataset.treeBound !== 'true') { toggleButton.dataset.treeBound = 'true'; toggleButton.addEventListener('click', toggleTreeCollapse); } const help = section.querySelector('.cl-tag-relation-help'); if (help) help.textContent = 'Drag a bubble: left side = sibling · right side = child. Each tag has one parent and can have many children.'; };
  window.loadCaptionTags = async function loadCaptionTags() { ensureCaptionTagDictionary(); const [tagResponse, treeResponse] = await Promise.all([fetch('/api/caption-tags', { cache: 'no-store' }), fetch('/api/caption-tag-tree', { cache: 'no-store' })]); const tagResult = await readJsonResponse(tagResponse, 'Unable to load caption tags'); const treeResult = await readJsonResponse(treeResponse, 'Unable to load tag tree'); if (!tagResponse.ok || tagResult.success === false) throw new Error(tagResult.error || 'Unable to load caption tags'); if (!treeResponse.ok || treeResult.success === false) throw new Error(treeResult.error || 'Unable to load tag tree'); captionTags = Array.isArray(tagResult.tags) ? tagResult.tags : []; const saved = new Map((Array.isArray(treeResult.nodes) ? treeResult.nodes : []).map(node => [idOf(node.tagId), node])); captionTagTree = captionTags.map((tag, index) => { const node = saved.get(idOf(tag.id)); return { id: idOf(tag.id), parentId: node?.parentId === null || node?.parentId === undefined ? null : idOf(node.parentId), order: Number.isFinite(Number(node?.order)) ? Number(node.order) : index, collapsed: node?.collapsed === true }; }); normalizeOrders(); renderCaptionTags(); return captionTags; };
  window.saveCaptionTag = async function saveCaptionTag() { const input = $('#captionTagValue'); const value = input?.value.trim() || ''; if (!value) return showToast('Tag is required', 'error'); try { const response = await fetch('/api/caption-tags', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tag: value }) }); const result = await readJsonResponse(response, 'Unable to save tag'); if (!response.ok || result.success === false) throw new Error(result.error || 'Unable to save tag'); input.value = ''; await loadCaptionTags(); showToast('Tag added', 'ok'); } catch (error) { showToast(error.message || 'Unable to save tag', 'error'); } };
  window.deleteCaptionTag = deleteTreeNode;
  window.renderCaptionTagConnections = () => {};
})();
