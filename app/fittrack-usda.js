/* FitTrack Pro USDA search add-on. Load after the existing app script. */
(() => {
  const $ = id => document.getElementById(id);
  const modal = $('foodModal');
  if (!modal || !$('foodName')) return;
  const fields = modal.querySelector('.fields');
  const panel = document.createElement('section');
  panel.className = 'usda-panel';
  panel.innerHTML = `<label for="usdaQuery">Search USDA foods</label>
    <div class="usda-search-row"><input id="usdaQuery" type="search" placeholder="Search banana, chicken, yogurt..." autocomplete="off"><button type="button" class="secondary" id="usdaSearch">Search</button></div>
    <p id="usdaStatus" class="note" role="status" aria-live="polite"></p>
    <div id="usdaResults"></div>
    <div id="usdaServing" hidden><label for="usdaGrams">Amount (grams)</label><input id="usdaGrams" type="number" min="1" max="10000" step="1" value="100"><p class="note" id="usdaServingNote"></p></div>`;
  const meal = $('meal');
  fields.insertBefore(panel, meal?.previousElementSibling || fields.firstChild);
  const css = document.createElement('style');
  css.textContent = `.usda-panel{border:1px solid var(--line);border-radius:16px;padding:12px;margin:10px 0 18px}.usda-search-row{display:flex;gap:8px}.usda-search-row input{min-width:0;flex:1}.usda-result{display:block;width:100%;text-align:left;margin:6px 0;background:var(--bg);color:var(--text);border:1px solid var(--line);font-weight:400}.usda-result strong,.usda-result small{display:block}.usda-result small{color:var(--muted);margin-top:3px}.usda-result:focus-visible{outline:2px solid var(--blue)}#usdaServing{margin-top:12px}`;
  document.head.append(css);
  let results = [], selected = null, controller = null;
  const status = text => $('usdaStatus').textContent = text;
  const round = n => Math.round(n * 10) / 10;
  function fill() {
    if (!selected) return;
    const grams = Number($('usdaGrams').value);
    if (!Number.isFinite(grams) || grams <= 0 || grams > 10000) { status('Enter an amount between 1 and 10,000 grams.'); return; }
    const factor = grams / 100;
    $('foodName').value = [selected.brand, selected.name].filter(Boolean).join(' - ');
    for (const [id,key] of [['foodCalories','calories'],['foodProtein','protein'],['foodCarbs','carbs'],['foodFat','fat']]) {
      const n = selected[key];
      $(id).value = n == null ? '' : round(n * factor);
    }
    status('Nutrition filled for ' + grams + ' g. Review before adding.');
  }
  function choose(i) {
    selected = results[i];
    if (!selected) return;
    const serving = Number(selected.servingSize);
    $('usdaGrams').value = Number.isFinite(serving) && serving > 0 && /^(g|gram|grams)$/i.test(selected.servingUnit || '') ? serving : 100;
    $('usdaServing').hidden = false;
    $('usdaServingNote').textContent = 'USDA nutrients are per 100 g. Change grams to recalculate. Branded label values can vary; verify packaging.';
    fill();
  }
  async function search() {
    const q = $('usdaQuery').value.trim();
    if (q.length < 2) { status('Enter at least 2 characters.'); return; }
    controller?.abort(); controller = new AbortController();
    $('usdaResults').replaceChildren(); $('usdaServing').hidden = true; selected = null;
    status('Searching USDA...'); $('usdaSearch').disabled = true;
    try {
      const response = await fetch('/api/food?q=' + encodeURIComponent(q), {signal: controller.signal});
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'Search failed');
      results = Array.isArray(body.foods) ? body.foods : [];
      status(results.length ? 'Choose a food below.' : 'No results found. Try a different search.');
      const list = $('usdaResults');
      results.forEach((f,i) => {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'usda-result';
        const title = document.createElement('strong'); title.textContent = [f.brand,f.name].filter(Boolean).join(' - ');
        const detail = document.createElement('small'); detail.textContent = `${f.calories ?? '?'} kcal · ${f.protein ?? '?'}g protein · per 100g`;
        b.append(title,detail); b.addEventListener('click', () => choose(i)); list.append(b);
      });
    } catch(e) { if (e.name !== 'AbortError') status('Search error: ' + e.message); }
    finally { $('usdaSearch').disabled = false; }
  }
  $('usdaSearch').addEventListener('click',search);
  $('usdaQuery').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();search();}});
  $('usdaGrams').addEventListener('input',fill);
})();
