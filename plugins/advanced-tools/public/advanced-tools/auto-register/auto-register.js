// [RULE: auto-register.test-tool]
(function autoRegisterTestTool() {
  'use strict';

  const status = document.getElementById('autoRegisterStatus');
  const shellSlots = {
    sidebar: document.getElementById('slot-sidebar'),
    top: document.getElementById('slot-top')
  };

  if (!status || !shellSlots.sidebar || !shellSlots.top) return;

  const FIRST_NAMES = ['Alex', 'Avery', 'Casey', 'Dylan', 'Elliot', 'Jordan', 'Morgan', 'Riley', 'Taylor', 'Zoe'];
  const LAST_NAMES = ['Bennett', 'Carter', 'Davis', 'Evans', 'Foster', 'Hayes', 'Lee', 'Miller', 'Parker', 'Reed'];
  const GENDERS = ['Male', 'Female', 'Other'];
  const CSV_COLUMNS = ['first_name', 'last_name', 'birthday_dd', 'birthday_mm', 'birthday_yy', 'gender', 'gmail', 'password'];
  const MAX_ROWS = 500;
  const CONFIG_STORAGE_KEY = 'auto_keyin_page_config_v1';
  let generatedRows = [];
  let elementMappings = [];
  let dataSource = { fileName: '', columns: [], rows: [] };
  let autoRegisterWindowOpen = false;

  const sharedScripts = [
    '../../js/icons.js',
    '../../js/toast.js',
    '../../js/guard.js',
    '../../js/theme.js',
    '../../js/navigation.js'
  ];

  function setStatus(message, state) {
    status.textContent = message;
    if (state) status.dataset.state = state;
    else delete status.dataset.state;
  }

  function setContentStatus(message, state) {
    const contentStatus = document.getElementById('autoRegisterContentStatus');
    if (!contentStatus) return;
    contentStatus.textContent = message;
    if (state) contentStatus.dataset.state = state;
    else delete contentStatus.dataset.state;
  }

  function randomInt(max) {
    if (!max) return 0;
    const cryptoApi = window.crypto;
    if (cryptoApi?.getRandomValues) {
      const values = new Uint32Array(1);
      cryptoApi.getRandomValues(values);
      return values[0] % max;
    }
    return Math.floor(Math.random() * max);
  }

  function randomToken(length) {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
    return Array.from({ length }, () => alphabet[randomInt(alphabet.length)]).join('');
  }

  function createTestAccount(index) {
    const rawFirstName = FIRST_NAMES[randomInt(FIRST_NAMES.length)];
    const rawLastName = LAST_NAMES[randomInt(LAST_NAMES.length)];
    const firstName = rawFirstName.charAt(0).toUpperCase() + rawFirstName.slice(1).toLowerCase();
    const lastName = rawLastName.charAt(0).toUpperCase() + rawLastName.slice(1).toLowerCase();

    const year = 1980 + randomInt(26);
    const month = 1 + randomInt(12);
    const day = 1 + randomInt(new Date(year, month, 0).getDate());
    const email = `${firstName}${lastName}${String(index + 1).padStart(3, '0')}@outlook.com`;

    return {
      first_name: firstName,
      last_name: lastName,
      birthday_dd: String(day).padStart(2, '0'),
      birthday_mm: String(month).padStart(2, '0'),
      birthday_yy: String(year).slice(-2),
      gender: GENDERS[randomInt(GENDERS.length)],
      gmail: email,
      password: `Test-${randomToken(10)}!${10 + randomInt(90)}`
    };
  }

  function renderGeneratedRows() {
    const wrap = document.getElementById('autoRegisterTableWrap');
    const countLabel = document.getElementById('autoRegisterCountLabel');
    if (!wrap || !countLabel) return;
    countLabel.textContent = `${generatedRows.length} ${generatedRows.length === 1 ? 'row' : 'rows'}`;
    if (!generatedRows.length) {
      wrap.replaceChildren(Object.assign(document.createElement('div'), {
        className: 'auto-register-empty',
        textContent: 'No generated data yet.'
      }));
      return;
    }

    const table = document.createElement('table');
    table.className = 'auto-register-table';
    const thead = document.createElement('thead');
    const headerRow = document.createElement('tr');
    CSV_COLUMNS.forEach(column => {
      const cell = document.createElement('th');
      cell.scope = 'col';
      cell.textContent = column;
      headerRow.appendChild(cell);
    });
    thead.appendChild(headerRow);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    generatedRows.forEach(row => {
      const tableRow = document.createElement('tr');
      CSV_COLUMNS.forEach(column => {
        const cell = document.createElement('td');
        cell.textContent = row[column];
        tableRow.appendChild(cell);
      });
      tbody.appendChild(tableRow);
    });
    table.appendChild(tbody);
    wrap.replaceChildren(table);
  }

  function csvCell(value) {
    const text = String(value ?? '');
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }

  function exportGeneratedRows() {
    if (!generatedRows.length) {
      setStatus('Generate account data before exporting CSV.', 'error');
      return;
    }
    const csv = ['\uFEFF' + CSV_COLUMNS.join(','), ...generatedRows.map(row => CSV_COLUMNS.map(column => csvCell(row[column])).join(','))].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `auto-register-test-data-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus(`CSV exported with ${generatedRows.length} fictional test rows.`, 'success');
  }

  function bindGenerator() {
    const form = document.getElementById('autoRegisterGeneratorForm');
    const countInput = document.getElementById('autoRegisterCount');
    const exportButton = document.getElementById('autoRegisterExport');
    const clearButton = document.getElementById('autoRegisterClear');
    if (!form || !countInput || !exportButton || !clearButton) return;

    form.addEventListener('submit', event => {
      event.preventDefault();
      const count = Number(countInput.value);
      if (!Number.isInteger(count) || count < 1 || count > MAX_ROWS) {
        setStatus(`Enter a whole number from 1 to ${MAX_ROWS}.`, 'error');
        countInput.focus();
        return;
      }
      generatedRows = Array.from({ length: count }, (_, index) => createTestAccount(index));
      renderGeneratedRows();
      exportButton.disabled = false;
      clearButton.disabled = false;
      setStatus(`${count} fictional test rows generated. Nothing was sent to a website.`, 'success');
    });

    exportButton.addEventListener('click', exportGeneratedRows);
    clearButton.addEventListener('click', () => {
      generatedRows = [];
      renderGeneratedRows();
      exportButton.disabled = true;
      clearButton.disabled = true;
      setStatus('Generated test data cleared from this page.', 'success');
    });
  }

  function selectedMappingValue(mapping) {
    if (mapping.valueType === 'variable') return mapping.valueSource?.columnName ? `Column: ${mapping.valueSource.columnName}` : 'Column not selected';
    return mapping.value || '(empty fixed value)';
  }

  function renderElementMappings() {
    const wrap = document.getElementById('autoRegisterElementsTableWrap');
    const exportButton = document.getElementById('autoRegisterExportConfig');
    const clearButton = document.getElementById('autoRegisterClearElements');
    if (!wrap || !exportButton || !clearButton) return;
    exportButton.disabled = elementMappings.length === 0;
    clearButton.disabled = elementMappings.length === 0;
    syncFillRowButton();
    if (!elementMappings.length) {
      wrap.replaceChildren(Object.assign(document.createElement('div'), {
        className: 'auto-register-empty',
        textContent: 'No element mappings yet.'
      }));
      return;
    }

    const table = document.createElement('table');
    table.className = 'auto-register-table auto-register-elements-table';
    const columns = ['#', 'Name', 'Locator', 'Action', 'Value', 'Controls'];
    const thead = document.createElement('thead');
    const headerRow = document.createElement('tr');
    columns.forEach(label => {
      const cell = document.createElement('th');
      cell.scope = 'col';
      cell.textContent = label;
      headerRow.appendChild(cell);
    });
    thead.appendChild(headerRow);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    elementMappings.forEach((mapping, index) => {
      const row = document.createElement('tr');
      const values = [
        String(index + 1),
        mapping.name,
        `${mapping.locator.type}: ${mapping.locator.value}`,
        mapping.action,
        selectedMappingValue(mapping)
      ];
      values.forEach(value => {
        const cell = document.createElement('td');
        cell.textContent = value;
        row.appendChild(cell);
      });
      const controls = document.createElement('td');
      controls.className = 'auto-register-row-controls';
      [['up', '↑'], ['down', '↓'], ['duplicate', 'Copy'], ['delete', 'Delete']].forEach(([action, label]) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'auto-register-row-button';
        button.dataset.elementAction = action;
        button.dataset.elementIndex = String(index);
        button.textContent = label;
        button.disabled = (action === 'up' && index === 0) || (action === 'down' && index === elementMappings.length - 1);
        controls.appendChild(button);
      });
      row.appendChild(controls);
      tbody.appendChild(row);
    });
    table.appendChild(tbody);
    wrap.replaceChildren(table);
  }

  function populateSourceColumns(selectedValue = '') {
    const select = document.getElementById('autoRegisterSourceColumn');
    if (!select) return;
    select.replaceChildren(new Option('Select a CSV column', ''));
    dataSource.columns.forEach(column => select.appendChild(new Option(column, column)));
    select.value = dataSource.columns.includes(selectedValue) ? selectedValue : '';
  }

  function updateValueTypeFields() {
    const isVariable = document.getElementById('autoRegisterValueType')?.value === 'variable';
    const fixed = document.getElementById('autoRegisterFixedValueField');
    const column = document.getElementById('autoRegisterSourceColumnField');
    const fallback = document.getElementById('autoRegisterFallbackField');
    if (fixed) fixed.hidden = isVariable;
    if (column) column.hidden = !isVariable;
    if (fallback) fallback.hidden = !isVariable;
  }

  function parseCsvText(text) {
    const rows = [];
    let row = [];
    let cell = '';
    let quoted = false;
    const source = String(text || '').replace(/^\uFEFF/, '');
    for (let index = 0; index < source.length; index += 1) {
      const character = source[index];
      const next = source[index + 1];
      if (character === '"' && quoted && next === '"') { cell += '"'; index += 1; continue; }
      if (character === '"') { quoted = !quoted; continue; }
      if (character === ',' && !quoted) { row.push(cell); cell = ''; continue; }
      if ((character === '\n' || character === '\r') && !quoted) {
        if (character === '\r' && next === '\n') index += 1;
        row.push(cell); cell = '';
        if (row.some(value => value.trim())) rows.push(row);
        row = [];
        continue;
      }
      cell += character;
    }
    if (cell || row.length) {
      row.push(cell);
      if (row.some(value => value.trim())) rows.push(row);
    }
    if (rows.length < 1) return { columns: [], rows: [] };
    const columns = rows.shift().map((value, index) => value.trim() || `column_${index + 1}`);
    const dataRows = rows.map(values => Object.fromEntries(columns.map((column, index) => [column, String(values[index] ?? '').trim()])));
    return { columns, rows: dataRows };
  }

  function renderDataSource() {
    const wrap = document.getElementById('autoRegisterDataTableWrap');
    const label = document.getElementById('autoRegisterDataCountLabel');
    const clearButton = document.getElementById('autoRegisterClearData');
    if (!wrap || !label || !clearButton) return;
    label.textContent = `${dataSource.rows.length} ${dataSource.rows.length === 1 ? 'row' : 'rows'}`;
    clearButton.disabled = dataSource.rows.length === 0 && dataSource.columns.length === 0;
    syncFillRowButton();
    if (!dataSource.columns.length) {
      wrap.replaceChildren(Object.assign(document.createElement('div'), {
        className: 'auto-register-empty',
        textContent: 'No data source loaded.'
      }));
      return;
    }

    const table = document.createElement('table');
    table.className = 'auto-register-table auto-register-data-table';
    const headerRow = document.createElement('tr');
    dataSource.columns.forEach(column => {
      const cell = document.createElement('th');
      cell.scope = 'col';
      cell.textContent = column;
      headerRow.appendChild(cell);
    });
    const thead = document.createElement('thead');
    thead.appendChild(headerRow);
    table.appendChild(thead);
    const tbody = document.createElement('tbody');
    dataSource.rows.slice(0, 20).forEach(sourceRow => {
      const row = document.createElement('tr');
      dataSource.columns.forEach(column => {
        const cell = document.createElement('td');
        cell.textContent = sourceRow[column] || '';
        row.appendChild(cell);
      });
      tbody.appendChild(row);
    });
    table.appendChild(tbody);
    wrap.replaceChildren(table);
  }

  function configSnapshot() {
    return {
      version: 1,
      targetUrl: document.getElementById('autoRegisterWindowUrl')?.value.trim() || '',
      elements: elementMappings,
      dataSource: {
        fileName: dataSource.fileName,
        columns: dataSource.columns,
        rowCount: dataSource.rows.length
      },
      updatedAt: new Date().toISOString()
    };
  }

  function downloadJsonConfig() {
    if (!elementMappings.length) {
      setContentStatus('Add at least one element mapping before exporting JSON.', 'error');
      return;
    }
    const blob = new Blob([JSON.stringify(configSnapshot(), null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `auto-keyin-config-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setContentStatus('Configuration JSON exported. Source rows are not embedded in the file.', 'success');
  }

  function bindContentModule() {
    const elementForm = document.getElementById('autoRegisterElementForm');
    const valueType = document.getElementById('autoRegisterValueType');
    const dataFile = document.getElementById('autoRegisterDataFile');
    const elementsTable = document.getElementById('autoRegisterElementsTableWrap');
    if (!elementForm || !valueType || !dataFile || !elementsTable) return;

    valueType.addEventListener('change', updateValueTypeFields);
    updateValueTypeFields();
    populateSourceColumns();

    elementForm.addEventListener('submit', event => {
      event.preventDefault();
      const name = document.getElementById('autoRegisterElementName').value.trim();
      const locatorType = document.getElementById('autoRegisterLocatorType').value;
      const locatorValue = document.getElementById('autoRegisterLocatorValue').value.trim();
      const action = document.getElementById('autoRegisterAction').value;
      const selectedType = valueType.value;
      const columnName = document.getElementById('autoRegisterSourceColumn').value;
      const delay = Number(document.getElementById('autoRegisterDelay').value);
      const timeout = Number(document.getElementById('autoRegisterTimeout').value);
      if (!name || !locatorValue) {
        setContentStatus('Element name and locator value are required.', 'error');
        return;
      }
      if (selectedType === 'variable' && !columnName) {
        setContentStatus('Select a CSV column for a variable value.', 'error');
        return;
      }
      if (!Number.isInteger(delay) || delay < 0 || !Number.isInteger(timeout) || timeout < 100) {
        setContentStatus('Delay must be 0 or higher and timeout must be at least 100 ms.', 'error');
        return;
      }
      elementMappings.push({
        id: `elem_${Date.now()}_${randomToken(4)}`,
        name,
        locator: { type: locatorType, value: locatorValue },
        action,
        valueType: selectedType,
        value: selectedType === 'fixed' ? document.getElementById('autoRegisterFixedValue').value : null,
        valueSource: selectedType === 'variable' ? {
          columnName,
          fallback: document.getElementById('autoRegisterFallback').value
        } : null,
        delay,
        waitStrategy: 'visible',
        timeout,
        order: elementMappings.length + 1
      });
      renderElementMappings();
      elementForm.reset();
      document.getElementById('autoRegisterDelay').value = '0';
      document.getElementById('autoRegisterTimeout').value = '5000';
      populateSourceColumns();
      updateValueTypeFields();
      setContentStatus('Element mapping added.', 'success');
    });

    elementsTable.addEventListener('click', event => {
      const button = event.target.closest('[data-element-action]');
      if (!button) return;
      const index = Number(button.dataset.elementIndex);
      const action = button.dataset.elementAction;
      if (!Number.isInteger(index) || !elementMappings[index]) return;
      if (action === 'delete') elementMappings.splice(index, 1);
      if (action === 'duplicate') elementMappings.splice(index + 1, 0, { ...elementMappings[index], id: `elem_${Date.now()}_${randomToken(4)}`, name: `${elementMappings[index].name} copy` });
      if (action === 'up' && index > 0) [elementMappings[index - 1], elementMappings[index]] = [elementMappings[index], elementMappings[index - 1]];
      if (action === 'down' && index < elementMappings.length - 1) [elementMappings[index + 1], elementMappings[index]] = [elementMappings[index], elementMappings[index + 1]];
      elementMappings.forEach((mapping, mappingIndex) => { mapping.order = mappingIndex + 1; });
      renderElementMappings();
      setContentStatus('Element mappings updated.', 'success');
    });

    dataFile.addEventListener('change', async () => {
      const file = dataFile.files?.[0];
      if (!file) return;
      try {
        const parsed = parseCsvText(await file.text());
        if (!parsed.columns.length) throw new Error('The CSV has no header row.');
        dataSource = { fileName: file.name, columns: parsed.columns, rows: parsed.rows };
        populateSourceColumns();
        renderDataSource();
        setContentStatus(`Loaded ${parsed.rows.length} CSV rows from ${file.name}.`, 'success');
      } catch (error) {
        setContentStatus(`CSV import failed: ${error.message}`, 'error');
      } finally {
        dataFile.value = '';
      }
    });

    document.getElementById('autoRegisterClearData')?.addEventListener('click', () => {
      dataSource = { fileName: '', columns: [], rows: [] };
      populateSourceColumns();
      renderDataSource();
      setContentStatus('Data source cleared from this page.', 'success');
    });
    document.getElementById('autoRegisterClearElements')?.addEventListener('click', () => {
      elementMappings = [];
      renderElementMappings();
      setContentStatus('Element mappings cleared.', 'success');
    });
    document.getElementById('autoRegisterFillRowButton')?.addEventListener('click', fillCurrentDataRow);
    document.getElementById('autoRegisterSaveConfig')?.addEventListener('click', () => {
      try {
        localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(configSnapshot()));
        setContentStatus('Configuration saved locally. Source rows remain in the current page only.', 'success');
      } catch (_) {
        setContentStatus('Unable to save configuration in this browser.', 'error');
      }
    });
    document.getElementById('autoRegisterLoadConfig')?.addEventListener('click', () => {
      try {
        const saved = JSON.parse(localStorage.getItem(CONFIG_STORAGE_KEY) || 'null');
        if (!saved || !Array.isArray(saved.elements)) throw new Error('No saved configuration found.');
        elementMappings = saved.elements;
        renderElementMappings();
        setContentStatus('Saved element mappings loaded. Re-import the source CSV to restore its rows.', 'success');
      } catch (error) {
        setContentStatus(error.message, 'error');
      }
    });
    document.getElementById('autoRegisterExportConfig')?.addEventListener('click', downloadJsonConfig);
    renderElementMappings();
    renderDataSource();
  }

  function fillRows() {
    return dataSource.rows.length ? dataSource.rows : generatedRows;
  }

  function syncFillRowButton() {
    const button = document.getElementById('autoRegisterFillRowButton');
    if (!button) return;
    button.disabled = !autoRegisterWindowOpen || !elementMappings.length || !fillRows().length;
  }

  async function fillCurrentDataRow() {
    const rowInput = document.getElementById('autoRegisterFillRow');
    const rows = fillRows();
    const rowNumber = Number(rowInput?.value);
    if (!autoRegisterWindowOpen) {
      setContentStatus('Open the Auto Register Window before filling a row.', 'error');
      return;
    }
    if (!elementMappings.length || !rows.length) {
      setContentStatus('Add an element mapping and load or generate data first.', 'error');
      return;
    }
    if (!Number.isInteger(rowNumber) || rowNumber < 1 || rowNumber > rows.length) {
      setContentStatus(`Enter a data row from 1 to ${rows.length}.`, 'error');
      rowInput?.focus();
      return;
    }
    const button = document.getElementById('autoRegisterFillRowButton');
    if (button) button.disabled = true;
    setContentStatus(`Filling data row ${rowNumber} in the isolated window…`);
    try {
      const response = await fetch('/auto-register-window/fill', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ elements: elementMappings, row: rows[rowNumber - 1] })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) throw new Error(result.error || 'Unable to fill the current row');
      setContentStatus(`Data row ${rowNumber} filled: ${result.result?.filledCount || 0} element(s).`, 'success');
    } catch (error) {
      setContentStatus(error.message, 'error');
    } finally {
      syncFillRowButton();
    }
  }

  function setWindowStatus(message, state) {
    const windowStatus = document.getElementById('autoRegisterWindowStatus');
    if (!windowStatus) return;
    windowStatus.textContent = message;
    if (state) windowStatus.dataset.state = state;
    else delete windowStatus.dataset.state;
  }

  function renderWindowState(windowState) {
    const openButton = document.getElementById('autoRegisterWindowOpen');
    const focusButton = document.getElementById('autoRegisterWindowFocus');
    const closeButton = document.getElementById('autoRegisterWindowClose');
    if (!openButton || !focusButton || !closeButton) return;
    const isOpen = Boolean(windowState?.open);
    autoRegisterWindowOpen = isOpen;
    openButton.disabled = isOpen;
    focusButton.disabled = !isOpen;
    closeButton.disabled = !isOpen;
    if (windowState?.lastError) {
      setWindowStatus(`Window error: ${windowState.lastError}`, 'error');
      syncFillRowButton();
      return;
    }
    setWindowStatus(isOpen ? 'Auto Register Window is open.' : 'Auto Register Window is closed.', isOpen ? 'success' : '');
    syncFillRowButton();
  }

  async function loadAutoRegisterWindowState() {
    try {
      const response = await fetch('/auto-register-window', { cache: 'no-store' });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) throw new Error(result.error || 'Window status could not be loaded');
      renderWindowState(result.window);
    } catch (error) {
      setWindowStatus(`Auto Register Window unavailable: ${error.message}`, 'error');
    }
  }

  async function autoRegisterWindowAction(action) {
    const openButton = document.getElementById('autoRegisterWindowOpen');
    const focusButton = document.getElementById('autoRegisterWindowFocus');
    const closeButton = document.getElementById('autoRegisterWindowClose');
    const buttons = [openButton, focusButton, closeButton].filter(Boolean);
    buttons.forEach(button => { button.disabled = true; });
    setWindowStatus(`${action.charAt(0).toUpperCase() + action.slice(1)}ing Auto Register Window…`);
    try {
      const request = { method: 'POST' };
      if (action === 'open') {
        request.headers = { 'Content-Type': 'application/json' };
        request.body = JSON.stringify({ url: document.getElementById('autoRegisterWindowUrl')?.value.trim() || '' });
      }
      const response = await fetch(`/auto-register-window/${action}`, request);
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) throw new Error(result.error || `Unable to ${action} Auto Register Window`);
      renderWindowState(result.window);
    } catch (error) {
      setWindowStatus(error.message, 'error');
      await loadAutoRegisterWindowState();
    }
  }

  function bindAutoRegisterWindow() {
    document.getElementById('autoRegisterWindowOpen')?.addEventListener('click', () => autoRegisterWindowAction('open'));
    document.getElementById('autoRegisterWindowFocus')?.addEventListener('click', () => autoRegisterWindowAction('focus'));
    document.getElementById('autoRegisterWindowClose')?.addEventListener('click', () => autoRegisterWindowAction('close'));
    void loadAutoRegisterWindowState();
  }

  async function loadText(url) {
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.text();
  }

  function loadScript(url) {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = `${url}?v=${Date.now()}`;
      script.onload = resolve;
      script.onerror = () => reject(new Error(`Unable to load ${url}`));
      document.body.appendChild(script);
    });
  }

  async function mount() {
    try {
      const [sidebar, top] = await Promise.all([
        loadText('../../partials/sidebar.html'),
        loadText('../../partials/topbar.html')
      ]);
      shellSlots.sidebar.innerHTML = sidebar;
      shellSlots.top.innerHTML = top;
      shellSlots.sidebar.querySelector('link[href="css/design-v2-shell.css"]')?.setAttribute('href', '../../css/design-v2-shell.css');
      for (const script of sharedScripts) await loadScript(script);
      const sharedGoPage = window.goPage;
      if (typeof sharedGoPage === 'function' && !window.__autoRegisterRootNavigation) {
        window.__autoRegisterRootNavigation = true;
        window.goPage = function autoRegisterRootNavigation(url) {
          const destination = new URL(String(url || ''), `${location.origin}/`).href;
          return sharedGoPage(destination);
        };
      }
      bindGenerator();
      bindContentModule();
      bindAutoRegisterWindow();
    } catch (error) {
      setStatus('Unable to load the isolated control-panel shell. Check the local server and try again.', 'error');
      console.error('Auto Register shell load failed:', error);
    }
  }

  void mount();
})();