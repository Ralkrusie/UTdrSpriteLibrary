'use strict';

// Desktop IDs include the package ID. Mobile uses the raw catalog ID.
function gameRates(table, pkg, variant, only = null) {
  if (table?.schema !== 1 || table.game !== 'DR' || pkg?.game !== 'DR' ||
      !Array.isArray(pkg.sources) || !Array.isArray(variant?.chapters) ||
      typeof variant.id !== 'string') return [];
  const hash = /^[0-9a-f]{64}$/;
  const parts = variant.id.split(':');
  const id = parts.pop(), owner = parts[0] ?? variant.package_id;
  if (parts.length > 1 || !hash.test(id)) return [];
  if (owner != null && (!hash.test(owner) || owner !== pkg.id ||
      (variant.package_id != null && variant.package_id !== owner))) return [];

  // A duplicate source makes that chapter ambiguous, regardless of order.
  const sources = new Map();
  for (const source of pkg.sources) {
    if (typeof source?.file !== 'string') continue;
    const match = /^chapter([1-9]\d*)_windows[\\/]data\.win$/i.exec(source.file);
    if (!match) continue;
    const key = match[1];
    sources.set(key, sources.has(key) ? null : source.sha256);
  }
  const rates = new Set();
  for (const n of variant.chapters) {
    if (!Number.isInteger(n) || (only !== null && only !== n)) continue;
    const chapter = table.chapters?.[n], source = sources.get(String(n));
    if (!chapter || typeof source !== 'string' || !hash.test(source)) continue;
    const entry = chapter.byVariant?.[id];
    // The reviewed translation can reuse only variants shared with the original in this chapter.
    if (!entry || (source !== chapter.sha256 && (source !== chapter.zhSha256 || entry.originalOnly))) continue;
    const list = entry.fps;
    if (Array.isArray(list) && list.every(f => Number.isFinite(f) && f >= 0.1 && f <= 30)) {
      for (const f of list) rates.add(f);
    }
  }
  return [...rates].sort((a, b) => a - b);
}

function createGameSpeedMenu(menu, input, hint, customField = input, unit = '', onAutoSelect) {
  const original = [...menu.options];
  let table, loading, revision = 0;
  let edited = false, previous = null;

  // A manual edit takes precedence, even if the table is still loading.
  function manualChange() {
    edited = true;
    previous = null;
  }
  menu.addEventListener('change', manualChange);
  input.addEventListener('input', manualChange);

  function render(rates, selectFirst = false) {
    if (!rates.length && !menu.classList.contains('has-game-speeds')) return;
    const custom = menu.value === 'custom';
    const current = custom ? input.valueAsNumber : Number(menu.value);
    const editing = custom && input === document.activeElement;
    const recommended = rates.map(rate => {
      const option = new Option(rate + unit, rate);
      option.className = 'recommended';
      return option;
    });
    menu.replaceChildren(...recommended, ...original.filter(o => !rates.includes(Number(o.value))));
    menu.classList.toggle('has-game-speeds', rates.length > 0);
    if (selectFirst) {
      // Keep the automatic choice local to this preview, including when saving other settings.
      previous ??= {fps: current, custom, input: input.value};
      menu.value = input.value = String(rates[0]);
    } else if (!rates.length && previous) {
      menu.value = previous.custom ? 'custom' : String(previous.fps);
      input.value = previous.input;
      previous = null;
    } else {
      menu.value = editing ? 'custom' : String(current);
      if (menu.selectedIndex === -1) {
        menu.value = 'custom';
        if (Number.isFinite(current) && input.valueAsNumber !== current) input.value = current;
      }
    }
    customField.hidden = menu.value !== 'custom';
    if (selectFirst) onAutoSelect?.();
  }

  async function update(enabled, pkg, variant, only, opening = false) {
    const request = ++revision;
    if (!variant) edited = false;
    hint.hidden = true;
    if (enabled && variant && pkg?.game === 'DR' && table === undefined) {
      render([]);
      loading ??= fetch('dr-game-fps.v1.json')
        .then(response => response.ok ? response.json() : null)
        .catch(() => null);
      table = await loading;
      if (request !== revision) return;
    }
    const rates = enabled && variant ? gameRates(table, pkg, variant, only) : [];
    render(rates, opening && !edited && rates.length > 0);
    hint.textContent = rates.length ? rates.length + ' 个推荐速度' : '无可靠推荐速度';
    hint.hidden = !enabled || !variant;
  }

  return {update, get manualFps() { return previous?.fps; }};
}

if (typeof module !== 'undefined') module.exports = {gameRates};
