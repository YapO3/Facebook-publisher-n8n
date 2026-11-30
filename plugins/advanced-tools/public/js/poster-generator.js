// === public/js/poster-generator.js ===
function posterGeneratorValue(value) {
  return String(value ?? '').trim();
}

function findMotorListValue(row, columns, patterns) {
  const column = columns.find(item => patterns.some(pattern => pattern.test(item.label) || pattern.test(item.key)));
  return column ? posterGeneratorValue(row[column.key]) : '';
}

function normalizePosterImageUrl(value) {
  const raw = posterGeneratorValue(value);
  if (/^[A-Za-z]:[\\/]/.test(raw)) {
    return '/api/motor-image?path=' + encodeURIComponent(raw);
  }
  const match = raw.match(/https?:\/\/[^\s,]+/i);
  if (!match) return '';
  const url = match[0].replace(/[)\]}>'"]+$/, '');
  const driveFile = url.match(/drive\.google\.com\/file\/d\/([^/]+)/i);
  if (driveFile) return 'https://drive.google.com/uc?export=view&id=' + encodeURIComponent(driveFile[1]);
  const driveOpen = url.match(/[?&]id=([^&]+)/i);
  if (/drive\.google\.com/i.test(url) && driveOpen) return 'https://drive.google.com/uc?export=view&id=' + encodeURIComponent(driveOpen[1]);
  return url;
}

function posterDirectionLabel(value, fallback) {
  const raw = posterGeneratorValue(value).replace(/\\/g, '/');
  const lastPart = raw.split('/').filter(Boolean).pop() || posterGeneratorValue(fallback);
  const name = lastPart.replace(/\.[a-z0-9]+$/i, '').trim();
  const directionNames = {
    'front': 'Front',
    'front left': 'Front Left',
    'front right': 'Front Right',
    'front-left': 'Front Left',
    'front-right': 'Front Right',
    'left': 'Left',
    'left-front': 'Front Left',
    'left-rear': 'Rear Left',
    'right': 'Right',
    'right-front': 'Front Right',
    'right-rear': 'Rear Right',
    'rear': 'Rear',
    'rear left': 'Rear Left',
    'rear right': 'Rear Right',
    'rear-left': 'Rear Left',
    'rear-right': 'Rear Right'
  };
  return directionNames[name.toLowerCase()] || name || `Photo ${fallback || 1}`;
}

function cleanPosterSourceImageLabels(images) {
  return (Array.isArray(images) ? images : []).map((item, index) => ({
    ...item,
    label: posterDirectionLabel(item?.label || item?.path || item?.url, index + 1)
  }));
}

function extractPosterImageColor(value) {
  const raw = posterGeneratorValue(value).replace(/\\/g, '/');
  const match = raw.match(/(?:color options|colour options)\s*\/\s*([^/]+?)(?=\s*\/|$)/i);
  if (match) return posterGeneratorValue(match[1]);

  // Some folders use: Model / MATTE BLACK / left-front.png
  // instead of: Model / Color Options / Black / front.png.
  const parts = raw.split('/').map(item => item.trim()).filter(Boolean);
  if (parts.length < 2 || !/\.[a-z0-9]+(?:\?.*)?$/i.test(parts[parts.length - 1])) return '';
  const parent = parts[parts.length - 2];
  const direction = parent.toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (/^(front|front left|front right|left|right|rear|rear left|rear right)$/.test(direction)) return '';
  return parent;
}

function extractPosterRowColors(row, columns) {
  const colors = [];
  columns.forEach(column => {
    const value = posterGeneratorValue(row[column.key]);
    if (!value) return;
    const looksLikeImageColumn = /image|photo|picture|gambar|foto|link|url|file|path/i.test(column.label + ' ' + column.key);
    // Sheet headers may be simple view names such as "front" or "rear".
    // Those are still image columns when their value contains a colour path.
    if (!looksLikeImageColumn && !/\.(png|jpe?g|webp|gif|bmp)(?:\?|$)/i.test(value)) return;
    value.split(/[\n,;]+/).forEach(candidate => {
      const color = extractPosterImageColor(candidate);
      if (color && !colors.some(item => item.toLowerCase() === color.toLowerCase())) colors.push(color);
    });
  });
  return colors;
}

function extractPosterImageUrls(row, columns, colorFilter) {
  const urls = [];
  columns.forEach(column => {
    const value = posterGeneratorValue(row[column.key]);
    if (!value) return;
    const looksLikeImageColumn = /image|photo|picture|gambar|foto|link|url|file|path/i.test(column.label + ' ' + column.key);
    const candidates = looksLikeImageColumn ? value.split(/[\n,;]+/) : [value];
    candidates.forEach((candidate, candidateIndex) => {
      const rawCandidate = posterGeneratorValue(candidate);
      const imageColor = extractPosterImageColor(rawCandidate);
      if (colorFilter && imageColor && imageColor.toLowerCase() !== colorFilter.toLowerCase()) return;
      const url = normalizePosterImageUrl(candidate);
      if (!url || urls.some(item => item.url === url)) return;
      const columnLabel = posterGeneratorValue(column.label);
      const labelSource = candidates.length > 1 ? rawCandidate : (columnLabel || rawCandidate);
      const label = posterDirectionLabel(labelSource, urls.length + 1);
      urls.push({ url, label, path: /^[A-Za-z]:[\\/]/.test(rawCandidate) ? rawCandidate : '' });
    });
  });
  return urls;
}

let posterSourceImages = [];
let posterMotorVariants = [];
let posterGeneratorColumns = [];
let posterDealershipSettings = { logoUrl: '', phone: '', ready: false };

function renderPosterBrandingPreview() {
  const checkbox = document.getElementById('pgIncludeLogo');
  const preview = document.getElementById('pgDealershipPreview');
  const logo = document.getElementById('pgDealershipPreviewLogo');
  const phone = document.getElementById('pgDealershipPreviewPhone');
  if (!checkbox || !preview || !logo || !phone) return;
  const visible = checkbox.checked && posterDealershipSettings.ready;
  preview.hidden = !visible;
  preview.style.display = visible ? 'flex' : 'none';
  if (!visible) return;
  logo.src = posterDealershipSettings.logoUrl;
  phone.textContent = '☎ ' + posterDealershipSettings.phone;
}

function renderPosterDealershipHint() {
  const hint = document.getElementById('pgDealershipHint');
  if (!hint) return;
  if (posterDealershipSettings.ready) {
    hint.textContent = 'Dealership logo ready. Phone: ' + posterDealershipSettings.phone;
    hint.style.color = '#238b45';
  } else {
    hint.textContent = 'Configure both a dealership logo and phone number in Settings before selecting this option.';
    hint.style.color = '#b45309';
  }
  renderPosterBrandingPreview();
}

async function loadPosterDealershipSettings() {
  try {
    const response = await fetch('/settings/dealership', { cache: 'no-store' });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    posterDealershipSettings = await response.json();
  } catch (error) {
    posterDealershipSettings = { logoUrl: '', phone: '', ready: false };
    console.error('Failed to load dealership settings:', error);
  }
  renderPosterDealershipHint();
}

function handleIncludeDealershipLogoToggle() {
  const checkbox = document.getElementById('pgIncludeLogo');
  if (!checkbox) return;
  if (checkbox.checked && !posterDealershipSettings.ready) {
    checkbox.checked = false;
    setPosterGenerationStatus('Configure both dealership logo and phone number in Settings first.', 'error');
  }
  renderPosterBrandingPreview();
}

function findPosterColorColumn(columns) {
  return columns.find(item => /color|colour|warna/i.test(item.label + ' ' + item.key)) || null;
}

function splitPosterColors(value) {
  const values = posterGeneratorValue(value).split(/[\n,;/|]+/).map(item => item.trim()).filter(Boolean);
  return values.length ? values : ['Default color'];
}

function posterMotorIdentity(row, columns) {
  const brand = findMotorListValue(row, columns, [/^brand$/i, /^make$/i, /manufacturer/i, /jenama/i]);
  const model = findMotorListValue(row, columns, [/^model$/i, /motor[_ ]?name/i, /nama/i]);
  if (brand || model) return 'name:' + (brand + '|' + model).toLowerCase();
  const id = findMotorListValue(row, columns, [/^id$/i, /motor[_ ]?id/i, /product[_ ]?id/i]);
  return 'id:' + id.toLowerCase();
}

function buildPosterMotorVariants(selectedRow, rows, columns, imageInventory) {
  const pool = Array.isArray(rows) && rows.length ? rows : [selectedRow];
  const identity = posterMotorIdentity(selectedRow, columns);
  const colorColumn = findPosterColorColumn(columns);
  const inventoryColors = (Array.isArray(imageInventory) ? imageInventory : [])
    .map(item => extractPosterImageColor(item?.path || item?.label || ''))
    .filter(Boolean);
  const matching = pool.filter(row => posterMotorIdentity(row, columns) === identity);
  const variants = [];
  matching.forEach(row => {
    const sheetColors = colorColumn ? splitPosterColors(row[colorColumn.key]) : [];
    const pathColors = extractPosterRowColors(row, columns);
    const colors = [...sheetColors.filter(color => color.toLowerCase() !== 'default color'), ...pathColors, ...inventoryColors];
    const uniqueColors = colors.filter((color, index, list) => list.findIndex(item => item.toLowerCase() === color.toLowerCase()) === index);
    if (!uniqueColors.length) uniqueColors.push('Default color');
    uniqueColors.forEach(color => {
      const exists = variants.some(item => item.color.toLowerCase() === color.toLowerCase());
      if (!exists) variants.push({ row, color });
    });
  });
  return variants.length ? variants : [{ row: selectedRow, color: 'Default color' }];
}

async function fillPosterMotorFields(row, columns, color) {
  document.getElementById('pgMotorId').value = findMotorListValue(row, columns, [/^id$/i, /motor[_ ]?id/i, /product[_ ]?id/i]);
  document.getElementById('pgBrand').value = findMotorListValue(row, columns, [/^brand$/i, /^make$/i, /manufacturer/i, /jenama/i]);
  document.getElementById('pgModel').value = findMotorListValue(row, columns, [/^model$/i, /motor[_ ]?name/i, /nama/i]);
  document.getElementById('pgPrice').value = findMotorListValue(row, columns, [/price/i, /harga/i, /monthly/i, /installment/i, /ansuran/i, /bulan/i]);
  await loadPosterSourceImages(row, columns, color);
}

async function applyPosterColorVariant() {
  const select = document.getElementById('pgColor');
  const variant = posterMotorVariants[Number(select?.value || 0)];
  if (!variant) return;
  await fillPosterMotorFields(variant.row, posterGeneratorColumns, variant.color);
  const status = document.getElementById('pgSelectionStatus');
  if (status) status.textContent = 'Motor information loaded. Color: ' + variant.color;
}

function renderSelectedPosterImages() {
  const grid = document.getElementById('pgPhotoGrid');
  const select = document.getElementById('pgSourceSelect');
  const hint = document.getElementById('pgSourceHint');
  if (!grid || !select) return;
  const selected = select.value === 'all' ? posterSourceImages.slice(0, 8) : [posterSourceImages[Number(select.value)]].filter(Boolean);
  if (hint) hint.textContent = posterSourceImages.length ? `${posterSourceImages.length} source image(s) found. Showing ${selected.length}.` : 'No source photos found for this motor.';
  grid.innerHTML = selected.length
    ? selected.map(item => {
        const index = posterSourceImages.indexOf(item);
        const safeLabel = item.label.replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
        return '<figure style="margin:0;min-width:0"><button type="button" data-pg-photo-index="' + index + '" aria-label="Open ' + safeLabel + '" style="display:block;width:100%;padding:0;border:0;background:transparent;cursor:zoom-in"><img src="' + item.url.replace(/"/g, '&quot;') + '" alt="' + safeLabel + '" onerror="this.style.display=\'none\'" style="display:block;width:100%;aspect-ratio:1;object-fit:cover;border-radius:10px;background:rgba(128,128,128,.12)"></button><figcaption style="margin-top:4px;font-size:11px;opacity:.7;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="' + safeLabel + '">' + safeLabel + '</figcaption></figure>';
      }).join('')
    : '<div style="grid-column:1/-1;display:flex;min-height:220px;align-items:center;justify-content:center;opacity:.65;text-align:center">No source photos available.</div>';
  grid.querySelectorAll('[data-pg-photo-index]').forEach(button => {
    button.addEventListener('click', () => openPosterImagePreview(posterSourceImages[Number(button.dataset.pgPhotoIndex)]));
  });
}

function openPosterImagePreview(item) {
  if (!item) return;
  const box = document.getElementById('pgLightbox');
  const image = document.getElementById('pgLightboxImage');
  const caption = document.getElementById('pgLightboxCaption');
  if (!box || !image) return;
  image.src = item.url;
  image.alt = item.label;
  if (caption) caption.textContent = item.label;
  box.style.display = 'flex';
}

function closePosterImagePreview() {
  const box = document.getElementById('pgLightbox');
  const image = document.getElementById('pgLightboxImage');
  if (image) image.removeAttribute('src');
  if (box) box.style.display = 'none';
}

document.addEventListener('keydown', event => {
  if (event.key === 'Escape') closePosterImagePreview();
});

function renderPosterSourceImages() {
  const select = document.getElementById('pgSourceSelect');
  if (!select) return;
  select.innerHTML = '<option value="all">All images</option>' + posterSourceImages.map((item, index) => '<option value="' + index + '">' + item.label.replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch])) + '</option>').join('');
  renderSelectedPosterImages();
}

async function loadPosterSourceImages(row, columns, color) {
  posterSourceImages = cleanPosterSourceImageLabels(extractPosterImageUrls(row, columns, color));
  if (!posterSourceImages.length) {
    try {
      const images = await fetchPosterLocalImages(row, columns);
      posterSourceImages = color
        ? images.filter(item => {
            const imageColor = extractPosterImageColor(item?.path || item?.label || '');
            return !imageColor || imageColor.toLowerCase() === color.toLowerCase();
          })
        : images;
      posterSourceImages = cleanPosterSourceImageLabels(posterSourceImages);
    } catch (error) {
      console.warn('Unable to load local motor images:', error);
    }
  }
  renderPosterSourceImages();
}

async function fetchPosterLocalImages(row, columns) {
  const brand = findMotorListValue(row, columns, [/^brand$/i, /^make$/i, /manufacturer/i, /jenama/i]);
  const model = findMotorListValue(row, columns, [/^model$/i, /motor[_ ]?name/i, /nama/i]);
  const response = await fetch('/api/motor-images?brand=' + encodeURIComponent(brand) + '&model=' + encodeURIComponent(model), { cache: 'no-store' });
  const data = response.ok ? await response.json() : null;
  return data?.success && Array.isArray(data.images) ? data.images : [];
}

async function applyMotorListSelection() {
  const status = document.getElementById('pgSelectionStatus');
  try {
    const raw = sessionStorage.getItem('posterGeneratorMotor');
    if (!raw) {
      if (status) {
        status.textContent = 'Choose a motorcycle from Motor List first, then click Create.';
        status.style.background = 'rgba(253,126,20,.12)';
        status.style.color = '#a65300';
      }
      return;
    }
    const selected = JSON.parse(raw);
    const row = selected.row || {};
    let columns = Array.isArray(selected.columns) ? selected.columns : [];
    let rows = Array.isArray(selected.rows) ? selected.rows : [];
    let localImageInventory = [];

    // Older session data may contain the deduplicated table rows. Reload the
    // full source list when this motor still has no visible colour variants.
    const selectedIdentity = posterMotorIdentity(row, columns);
    const hasMatchingRows = rows.filter(item => posterMotorIdentity(item, columns) === selectedIdentity).length > 1;
    const hasMultiplePathColors = extractPosterRowColors(row, columns).length > 1;
    if (!hasMatchingRows && !hasMultiplePathColors) {
      try {
        localImageInventory = await fetchPosterLocalImages(row, columns);
      } catch (error) {
        console.warn('Unable to inspect local image colours:', error);
      }
      try {
        const response = await fetch('/api/motor-list', { cache: 'no-store' });
        const data = response.ok ? await response.json() : null;
        if (data?.success && Array.isArray(data.rows) && data.rows.length) {
          const fetchedColumns = Array.isArray(data.columns) ? data.columns : [];
          const fetchedDataIsRich = fetchedColumns.some(column => /color|colour|warna|image|photo|picture|gambar|foto|link|url|file|path/i.test(column.label + ' ' + column.key));
          // Do not replace a rich Sheet selection with the four-column local
          // fallback, otherwise the colour and image columns disappear.
          if (fetchedDataIsRich || !rows.length) {
            rows = data.rows;
            if (fetchedColumns.length) columns = fetchedColumns;
          } else if (!columns.length) {
            columns = fetchedColumns;
          }
        }
      } catch (error) {
        console.warn('Unable to reload full motor list for colour variants:', error);
      }
    }

    posterGeneratorColumns = columns;
    posterMotorVariants = buildPosterMotorVariants(row, rows, columns, localImageInventory);
    const colorSelect = document.getElementById('pgColor');
    if (colorSelect) {
      colorSelect.innerHTML = posterMotorVariants.map((variant, index) => '<option value="' + index + '">' + variant.color.replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch])) + '</option>').join('');
      colorSelect.value = '0';
    }
    await applyPosterColorVariant();
    if (status) {
      status.textContent = 'Motor information loaded from Motor List.';
      status.style.background = 'rgba(46,204,113,.12)';
      status.style.color = '#238b45';
    }
  } catch (error) {
    console.error('❌ Failed to fill Poster Generator:', error);
    sessionStorage.removeItem('posterGeneratorMotor');
    if (status) {
      status.textContent = 'Unable to load the selected motorcycle. Return to Motor List and try again.';
      status.style.background = 'rgba(217,83,79,.12)';
      status.style.color = '#b02a2a';
    }
  }
}

function getSelectedPosterSourceImages() {
  const select = document.getElementById('pgSourceSelect');
  if (!select) return [];
  if (select.value === 'all') return posterSourceImages.slice(0, 8);
  const selected = posterSourceImages[Number(select.value)];
  return selected ? [selected] : [];
}

function setPosterGenerationStatus(message, type) {
  const status = document.getElementById('pgSelectionStatus');
  if (!status) return;
  status.textContent = message;
  status.style.background = type === 'error'
    ? 'rgba(217,83,79,.12)'
    : type === 'success' ? 'rgba(46,204,113,.12)' : 'rgba(24,119,242,.1)';
  status.style.color = type === 'error'
    ? '#d9534f'
    : type === 'success' ? '#238b45' : '#1877f2';
}

function posterGeneratorEscapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[character]));
}

function posterGeneratorLoadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Unable to load poster branding image'));
    image.src = src;
  });
}

async function saveBrandedPoster(posterUrl, phone) {
  const url = new URL(posterUrl, window.location.origin);
  if (url.origin !== window.location.origin) throw new Error('Generated poster must be hosted by this server before branding can be applied');

  const fileName = decodeURIComponent(url.pathname.split('/').pop() || '');
  const extension = (fileName.match(/\.(png|jpe?g|webp)$/i) || [])[1]?.toLowerCase();
  if (!extension) throw new Error('Generated poster format cannot be branded');

  const poster = await posterGeneratorLoadImage(url.href);
  const logo = await posterGeneratorLoadImage(posterDealershipSettings.logoUrl);
  const canvas = document.createElement('canvas');
  canvas.width = poster.naturalWidth;
  canvas.height = poster.naturalHeight;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Poster branding canvas is unavailable');

  context.drawImage(poster, 0, 0);
  const footerHeight = Math.max(110, Math.round(canvas.width * 0.16));
  const padding = Math.max(20, Math.round(canvas.width * 0.035));
  const logoBox = Math.min(footerHeight - padding, Math.round(canvas.width * 0.16));
  const footerTop = canvas.height - footerHeight;
  context.fillStyle = 'rgba(0, 0, 0, 0.84)';
  context.fillRect(0, footerTop, canvas.width, footerHeight);

  context.fillStyle = '#fff';
  context.fillRect(padding, footerTop + Math.round((footerHeight - logoBox) / 2), logoBox, logoBox);
  const logoScale = Math.min((logoBox - 12) / logo.naturalWidth, (logoBox - 12) / logo.naturalHeight);
  const logoWidth = logo.naturalWidth * logoScale;
  const logoHeight = logo.naturalHeight * logoScale;
  context.drawImage(
    logo,
    padding + (logoBox - logoWidth) / 2,
    footerTop + (footerHeight - logoHeight) / 2,
    logoWidth,
    logoHeight
  );

  const fontSize = Math.max(24, Math.round(footerHeight * 0.3));
  context.fillStyle = '#fff';
  context.font = `700 ${fontSize}px Arial, sans-serif`;
  context.textBaseline = 'middle';
  context.fillText('☎ ' + phone, padding + logoBox + padding, footerTop + footerHeight / 2);

  const mime = extension === 'png' ? 'image/png' : extension === 'webp' ? 'image/webp' : 'image/jpeg';
  const brandedDataUrl = canvas.toDataURL(mime, 0.95);
  const response = await fetch('/api/poster-store/brand', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fileName, posterBase64: brandedDataUrl })
  });
  const result = await response.json();
  if (!response.ok || !result.success) throw new Error(result.error || 'Unable to save branded poster');
  return result.url || posterUrl;
}

function renderGeneratedPoster(posterUrl) {
  const grid = document.getElementById('pgPhotoGrid');
  const checkbox = document.getElementById('pgIncludeLogo');
  if (!grid || !posterUrl) return;

  const safePosterUrl = posterGeneratorEscapeHtml(posterUrl);

  grid.innerHTML = `<figure style="grid-column:1/-1;margin:0;text-align:center"><div style="position:relative;display:block;width:100%;overflow:hidden;border-radius:12px;background:#f3f3f3"><img src="${safePosterUrl}" alt="Generated poster" style="display:block;width:100%;max-height:520px;object-fit:contain"></div><figcaption style="margin-top:8px;opacity:.7">Generated poster${posterDealershipSettings.ready && checkbox?.checked ? ' · Branding included' : ''}</figcaption></figure>`;
}

async function generatePoster() {
  const button = document.getElementById('pgGenerateButton');
  const payload = {
    motorId: document.getElementById('pgMotorId')?.value || '',
    brand: document.getElementById('pgBrand')?.value || '',
    model: document.getElementById('pgModel')?.value || '',
    color: document.getElementById('pgColor')?.selectedOptions[0]?.textContent || '',
    price: document.getElementById('pgPrice')?.value || '',
    posterStyle: document.getElementById('pgStyle')?.value || 'modern',
    includeLogo: Boolean(document.getElementById('pgIncludeLogo')?.checked),
    dealershipLogoUrl: document.getElementById('pgIncludeLogo')?.checked ? posterDealershipSettings.logoUrl : '',
    dealershipPhone: document.getElementById('pgIncludeLogo')?.checked ? posterDealershipSettings.phone : '',
    sourceImages: getSelectedPosterSourceImages()
  };

  if (!payload.brand || !payload.model) {
    setPosterGenerationStatus('Please select a motor from Motor List first.', 'error');
    return;
  }
  if (!payload.sourceImages.length) {
    setPosterGenerationStatus('Please select at least one source image.', 'error');
    return;
  }
  if (payload.includeLogo && !posterDealershipSettings.ready) {
    setPosterGenerationStatus('Configure both dealership logo and phone number in Settings first.', 'error');
    return;
  }

  if (button) {
    button.disabled = true;
    button.textContent = 'Generating...';
  }
  setPosterGenerationStatus('Sending request to n8n...', 'loading');

  try {
    const response = await fetch('/api/poster-generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const result = await response.json();
    if (!response.ok || !result.success) throw new Error(result.error || 'Poster generation failed');

    const caption = document.getElementById('pgCaption');
    if (caption) {
      caption.value = result.caption || '';
      caption.dispatchEvent(new Event('input', { bubbles: true }));
    }
    let finalPosterUrl = result.posterUrl;
    if (payload.includeLogo) {
      setPosterGenerationStatus('Applying dealership logo and phone number...', 'loading');
      finalPosterUrl = await saveBrandedPoster(result.posterUrl, posterDealershipSettings.phone);
    }
    if (finalPosterUrl) renderGeneratedPoster(finalPosterUrl);
    setPosterGenerationStatus('Poster generated successfully.', 'success');
  } catch (error) {
    console.error('Poster generation failed:', error);
    setPosterGenerationStatus(error.message, 'error');
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = 'Generate Poster';
    }
  }
}

function bindPosterGeneratorButton() {
  const button = document.getElementById('pgGenerateButton');
  if (button && button.dataset.routeBound !== '1') {
    button.dataset.routeBound = '1';
    button.addEventListener('click', generatePoster);
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bindPosterGeneratorButton, { once: true });
} else {
  bindPosterGeneratorButton();
}

applyMotorListSelection();
loadPosterDealershipSettings();
