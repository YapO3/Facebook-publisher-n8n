// === public/js/gallery.js: compact media surface and multi-select support ===
function galItems(){
  return [...document.querySelectorAll('#thumbs > div')].map(row => {
    const img = row.querySelector('img');
    const vid = row.querySelector('video');
    return {
      src: img ? img.src : (vid ? vid.src : ''),
      video: !!vid,
      name: (row.querySelector('.media-thumb__name') || row.querySelector('span') || row).textContent.trim(),
      del: [...row.querySelectorAll('button')].find(button => /delete/i.test(button.textContent))
    };
  }).filter(item => item.src);
}

function syncMediaSurface(){
  const card = document.querySelector('.media-card');
  const dropzone = document.getElementById('mediaDropzone');
  const thumbs = document.getElementById('thumbs');
  const addButton = document.getElementById('mediaAddBtn');
  const deleteButton = document.getElementById('mediaDeleteSelectedBtn');
  const selectAll = document.getElementById('mediaSelectAll');
  if (!card || !dropzone || !thumbs) return;

  const hasMedia = galItems().length > 0;
  card.classList.toggle('has-media', hasMedia);
  dropzone.hidden = hasMedia;
  dropzone.style.display = hasMedia ? 'none' : '';
  thumbs.style.display = hasMedia ? '' : 'none';
  if (addButton) {
    addButton.hidden = !hasMedia;
    addButton.disabled = hasMedia && document.querySelectorAll('.media-select-checkbox').length >= 20;
  }

  const checkboxes = [...document.querySelectorAll('.media-select-checkbox')];
  checkboxes.forEach(input => {
    if (input.dataset.selectionBound) return;
    input.dataset.selectionBound = '1';
    input.addEventListener('change', syncMediaSelection);
  });
  if (selectAll && !selectAll.dataset.selectionBound) {
    selectAll.dataset.selectionBound = '1';
    selectAll.addEventListener('change', () => {
      document.querySelectorAll('.media-select-checkbox').forEach(input => { input.checked = selectAll.checked; });
      syncMediaSelection();
    });
  }
  syncMediaSelection();
  if (deleteButton) deleteButton.hidden = !checkboxes.some(input => input.checked);
}

function syncMediaSelection(){
  const checkboxes = [...document.querySelectorAll('.media-select-checkbox')];
  const selected = checkboxes.filter(input => input.checked);
  const selectAll = document.getElementById('mediaSelectAll');
  if (selectAll) {
    selectAll.checked = checkboxes.length > 0 && selected.length === checkboxes.length;
    selectAll.indeterminate = selected.length > 0 && selected.length < checkboxes.length;
  }
  checkboxes.forEach(input => input.closest('.media-thumb')?.classList.toggle('is-selected', input.checked));
  const deleteButton = document.getElementById('mediaDeleteSelectedBtn');
  if (deleteButton) {
    deleteButton.hidden = selected.length === 0;
    deleteButton.textContent = selected.length ? `Delete selected (${selected.length})` : 'Delete selected';
  }
}

function buildGallery(){
  const legacyGallery = document.getElementById('galleryBox');
  if (legacyGallery) legacyGallery.remove();
  syncMediaSurface();
}

/* Keep the file input hidden while exposing the media.html buttons. */
(function customizeFileInput(){
  function tryBind(){
    const input = document.querySelector('input[type=file]');
    if (!input) return setTimeout(tryBind, 200);
    input.style.display = 'none';
    buildGallery();
  }
  tryBind();
})();

/* Refresh the compact surface after app.js re-renders uploaded media. */
if (typeof renderThumbs === 'function') {
  const originalRenderThumbs = renderThumbs;
  renderThumbs = function(...args){
    const result = originalRenderThumbs(...args);
    buildGallery();
    return result;
  };
}

(function waitForMedia(){
  if (typeof renderThumbs === 'function') buildGallery();
  else setTimeout(waitForMedia, 100);
})();
