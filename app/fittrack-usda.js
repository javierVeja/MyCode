/* FitTrack USDA food search, servings and barcode scan add-on. Place after the main script. */
(() => {
  const $ = id => document.getElementById(id);
  const modal = $('foodModal');
  if (!modal || !$('foodName')) return;
  const fields = modal.querySelector('.fields');
  const panel = document.createElement('section');
  panel.className = 'usda-panel';
  panel.innerHTML = `<label for="usdaQuery">Search USDA foods</label>
  <div class="usda-row"><input id="usdaQuery" type="search" placeholder="Egg, banana, yogurt..."><button class="secondary" type="button" id="usdaSearch">Search</button></div>
  <div class="usda-row" style="margin-top:8px"><button class="secondary" type="button" id="usdaScan">Scan barcode</button><input id="usdaBarcode" inputmode="numeric" placeholder="Or enter UPC/EAN" aria-label="UPC or EAN barcode"><button class="secondary" type="button" id="usdaLookup">Lookup</button></div>
  <div id="usdaCamera" hidden><video id="usdaVideo" autoplay playsinline muted style="width:100%;max-height:260px;background:#111;border-radius:12px"></video><button class="secondary" type="button" id="usdaStop">Stop camera</button><p class="note">Point camera at a product barcode.</p></div>
  <p class="note" id="usdaStatus" role="status" aria-live="polite"></p><div id="usdaResults"></div>
  <div id="usdaServing" hidden><label for="usdaQuantity">Quantity</label><div class="usda-row"><input id="usdaQuantity" type="number" min="0.01" max="10000" step="any" value="1"><select id="usdaUnit" aria-label="Serving unit"></select></div><p class="note" id="usdaServingNote"></p></div>`;
  const meal = $('meal');
  fields.insertBefore(panel, meal?.previousElementSibling || fields.firstChild);
  const style = document.createElement('style');
  style.textContent = `.usda-panel{border:1px solid var(--line);border-radius:16px;padding:12px;margin:10px 0 18px}.usda-row{display:flex;gap:7px;align-items:center}.usda-row input{flex:1;min-width:0}.usda-row select{max-width:55%;min-width:0}.usda-row button{flex-shrink:0;padding:10px}.usda-result{display:block;width:100%;text-align:left;margin:6px 0;background:var(--bg);color:var(--text);border:1px solid var(--line);font-weight:400}.usda-result strong,.usda-result small{display:block}.usda-result small{color:var(--muted);margin-top:3px}#usdaServing{margin-top:12px}`;
  document.head.append(style);
  let results = [], selected = null, controller = null, stream = null, scanning = false;
  const status = message => $('usdaStatus').textContent = message;
  const round = n => Math.round(n * 10) / 10;
  function options(food) {
    const out = [{label:'grams (g)',grams:1},{label:'ounces (oz)',grams:28.349523125}];
    const size = Number(food.servingSize);
    const unit = String(food.servingUnit || '').toLowerCase();
    if (size > 0 && unit === 'g') out.unshift({label:food.servingDescription || '1 serving (' + size + ' g)',grams:size});
    if (size > 0 && unit === 'ml') $('usdaServingNote').textContent = 'USDA serving is in mL; use grams unless you know the food density.';
    // A generic "piece" cannot be inferred from a food name: USDA needs an explicit portion weight.
    return out;
  }
  function fill() {
    if (!selected) return;
    const qty = Number($('usdaQuantity').value), unit = Number($('usdaUnit').value);
    if (!Number.isFinite(qty) || qty <= 0 || qty > 10000 || !Number.isFinite(unit)) return status('Enter a valid positive quantity.');
    const grams = qty * unit;
    $('foodName').value = [selected.brand,selected.name].filter(Boolean).join(' - ');
    for (const [id,key] of [['foodCalories','calories'],['foodProtein','protein'],['foodCarbs','carbs'],['foodFat','fat']]) {
      const value = selected[key]; $(id).value = value == null ? '' : round(value * grams / 100);
    }
    status('Calculated for ' + round(grams) + ' g. Review nutrition before adding.');
  }
  function choose(index) {
    selected = results[index]; if (!selected) return;
    const units = options(selected); $('usdaUnit').replaceChildren();
    units.forEach(u => {const option=document.createElement('option');option.value=u.grams;option.textContent=u.label;$('usdaUnit').append(option);});
    $('usdaQuantity').value = units[0].grams === 1 ? '100' : '1';
    $('usdaServing').hidden = false;
    $('usdaServingNote').textContent = 'USDA nutrient values are typically per 100 g. Use the food label to verify portions.';
    fill();
  }
  async function lookup(barcode) {
    controller?.abort();controller = new AbortController();
    selected = null;$('usdaServing').hidden=true;$('usdaResults').replaceChildren();
    status('Searching USDA...');
    try {
      const url = barcode ? '/api/food?barcode=' + encodeURIComponent(barcode) : '/api/food?q=' + encodeURIComponent($('usdaQuery').value.trim());
      const response = await fetch(url,{signal:controller.signal});const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'Search failed');
      results = Array.isArray(body.foods) ? body.foods : [];
      status(results.length ? 'Select a food below.' : barcode ? 'No exact USDA barcode match. Try searching by product name.' : 'No results. Try another search.');
      results.forEach((food,i) => {
        const button=document.createElement('button');button.type='button';button.className='usda-result';
        const title=document.createElement('strong');title.textContent=[food.brand,food.name].filter(Boolean).join(' - ');
        const info=document.createElement('small');info.textContent=`${food.calories ?? '?'} kcal · ${food.protein ?? '?'} g protein per 100 g`;
        button.append(title,info);button.addEventListener('click',()=>choose(i));$('usdaResults').append(button);
      });
    } catch(error) {if(error.name !== 'AbortError')status('Search error: '+error.message);}
  }
  function stopCamera() {
    scanning=false;stream?.getTracks().forEach(track=>track.stop());stream=null;
    $('usdaVideo').srcObject=null;$('usdaCamera').hidden=true;
  }
  async function scan() {
    if (scanning) return;
    if (!navigator.mediaDevices?.getUserMedia) return status('Camera unavailable. Enter the barcode manually.');
    if (!('BarcodeDetector' in window)) return status('Automatic scanning is not supported in this browser. Enter the UPC/EAN number manually.');
    try {
      const supported = await BarcodeDetector.getSupportedFormats();
      const formats=['ean_13','ean_8','upc_a','upc_e'].filter(f=>supported.includes(f));
      if (!formats.length) return status('Barcode formats not supported. Enter the number manually.');
      const detector = new BarcodeDetector({formats});
      stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
      $('usdaVideo').srcObject=stream;$('usdaCamera').hidden=false;scanning=true;
      await $('usdaVideo').play();status('Point camera at a barcode.');
      const loop=async()=>{
        if(!scanning)return;
        try {
          const codes=await detector.detect($('usdaVideo'));
          const code=codes.find(c=>/^\d{8,14}$/.test(c.rawValue));
          if(code){$('usdaBarcode').value=code.rawValue;stopCamera();await lookup(code.rawValue);return;}
        } catch(e) {status('Camera scan failed. Enter barcode manually.');stopCamera();return;}
        if(scanning)setTimeout(loop,250);
      };loop();
    } catch(e) {stopCamera();status('Camera unavailable or permission denied. Enter barcode manually.');}
  }
  $('usdaSearch').addEventListener('click',()=>{if($('usdaQuery').value.trim().length<2)return status('Enter at least 2 characters.');lookup('');});
  $('usdaQuery').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();$('usdaSearch').click();}});
  $('usdaLookup').addEventListener('click',()=>{const code=$('usdaBarcode').value.trim();if(!/^\d{8,14}$/.test(code))return status('Enter an 8-14 digit UPC/EAN barcode.');lookup(code);});
  $('usdaScan').addEventListener('click',scan);$('usdaStop').addEventListener('click',stopCamera);
  $('usdaQuantity').addEventListener('input',fill);$('usdaUnit').addEventListener('change',fill);
  new MutationObserver(()=>{if(!modal.classList.contains('open')&&scanning)stopCamera();}).observe(modal,{attributes:true,attributeFilter:['class']});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stopCamera();});
})();
