/* FitTrack upgrades: favorites, recent foods, exact barcode lookup, password visibility,
   and safe modal scrolling. Load after fittrack-usda.js and Fittrack-camera.js. */
(() => {
  const $ = id => document.getElementById(id);
  const modal = $('foodModal');
  if (!modal || !$('foodName')) return;
  const section = document.createElement('section');
  section.className = 'ft-saved';
  section.innerHTML = `<div class="ft-tabs"><button type="button" class="secondary" id="ftRecentTab" aria-expanded="false">Recent</button><button type="button" class="secondary" id="ftFavoritesTab" aria-expanded="false">Favorites</button><button type="button" class="secondary" id="ftSaveFavorite">☆ Save current food</button></div><p class="note" id="ftSavedStatus" role="status" hidden></p><div id="ftSavedList" hidden></div>`;
  modal.querySelector('.fields').insertBefore(section, $('meal').previousElementSibling);
  const style = document.createElement('style');
  style.textContent = `.ft-saved{border:1px solid var(--line);border-radius:16px;padding:12px;margin:10px 0}.ft-tabs{display:flex;flex-wrap:wrap;gap:6px}.ft-tabs button{padding:8px 10px}.ft-saved-item{display:flex;align-items:center;gap:6px;margin-top:7px}.ft-saved-item>button:first-child{flex:1;min-width:0;text-align:left;background:var(--bg);color:var(--text);border:1px solid var(--line)}.ft-saved-item small{display:block;color:var(--muted)}.ft-password-toggle{margin:8px 0;display:inline-flex;align-items:center;gap:7px;font-size:14px;color:var(--text)}#ftSavedList[hidden],#ftSavedStatus[hidden]{display:none!important}.modal-bg.open{overscroll-behavior:contain}.modal-bg .modal{overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;touch-action:pan-y;max-height:90dvh}`;
  document.head.append(style);
  let tab = null, favorites = [], loadedUser = null;
  const note = s => $('ftSavedStatus').textContent = s;
  const user = () => typeof currentUser !== 'undefined' ? currentUser : null;
  const current = () => ({name:$('foodName').value.trim(),calories:Number($('foodCalories').value)||0,protein:Number($('foodProtein').value)||0,carbs:Number($('foodCarbs').value)||0,fat:Number($('foodFat').value)||0});
  function apply(food) {
    for (const [id,key] of [['foodName','name'],['foodCalories','calories'],['foodProtein','protein'],['foodCarbs','carbs'],['foodFat','fat']]) $(id).value = food[key] ?? '';
    note('Food selected. Review nutrition before adding.');
  }
  function recent() {
    if (typeof data === 'undefined') return [];
    const seen = new Set(), items=[];
    Object.keys(data.logs || {}).sort().reverse().forEach(date => {
      [...(data.logs[date]?.foods || [])].reverse().forEach(food => {
        const key = food.name?.trim().toLowerCase();
        if (key && !seen.has(key)) {seen.add(key);items.push(food);}
      });
    });
    return items.slice(0,20);
  }
  function renderSaved() {
    const list=$('ftSavedList'), status=$('ftSavedStatus');
    list.replaceChildren();
    list.hidden = status.hidden = !tab;
    $('ftRecentTab').setAttribute('aria-expanded', String(tab==='recent'));
    $('ftFavoritesTab').setAttribute('aria-expanded', String(tab==='favorites'));
    if (!tab) return;
    const items=tab==='recent'?recent():favorites;
    note(items.length?'Tap a food to fill the form.':'No '+tab+' foods yet.');
    items.forEach(food => {
      const row=document.createElement('div');row.className='ft-saved-item';
      const select=document.createElement('button');select.type='button';
      const name=document.createElement('strong');name.textContent=food.name;
      const info=document.createElement('small');info.textContent=`${food.calories} cal · ${food.protein}g protein`;
      select.append(name,info);select.addEventListener('click',()=>apply(food));row.append(select);
      if(tab==='favorites') {
        const remove=document.createElement('button');remove.type='button';remove.className='danger';remove.textContent='Remove';
        remove.addEventListener('click',()=>removeFavorite(food));row.append(remove);
      }
      list.append(row);
    });
  }
  async function loadFavorites(force=false) {
    const u=user();
    if(!u){favorites=[];loadedUser=null;renderSaved();return;}
    if(!force && loadedUser===u.id)return;
    try {
      const result=await sb.from('favorite_foods').select('id,name,calories,protein,carbs,fat').eq('user_id',u.id).order('created_at',{ascending:false});
      if(result.error)throw result.error;
      favorites=result.data||[];loadedUser=u.id;
      if(tab==='favorites')renderSaved();
    } catch(e) {note('Favorites unavailable: '+e.message);}
  }
  async function saveFavorite() {
    const u=user(),food=current();
    if(!u){tab='favorites';renderSaved();return note('Sign in to save favorites.');}
    if(!food.name){tab='favorites';renderSaved();return note('Select or enter a food first.');}
    const result=await sb.from('favorite_foods').insert({...food,user_id:u.id}).select('id,name,calories,protein,carbs,fat').single();
    if(result.error){tab='favorites';renderSaved();return note('Could not save favorite: '+result.error.message);}
    favorites.unshift(result.data);loadedUser=u.id;tab='favorites';renderSaved();
  }
  async function removeFavorite(food) {
    const u=user();if(!u)return;
    const result=await sb.from('favorite_foods').delete().eq('id',food.id).eq('user_id',u.id);
    if(result.error)return note(result.error.message);
    favorites=favorites.filter(f=>f.id!==food.id);renderSaved();
  }
  $('ftRecentTab').addEventListener('click',()=>{tab=tab==='recent'?null:'recent';renderSaved();});
  $('ftFavoritesTab').addEventListener('click',async()=>{
    tab=tab==='favorites'?null:'favorites';renderSaved();
    if(tab==='favorites')await loadFavorites();
  });
  $('ftSaveFavorite').addEventListener('click',saveFavorite);
  // Reset tabs only when Add Food opens/closes, not on every render.
  new MutationObserver(()=>{
    tab=null;renderSaved();
  }).observe(modal,{attributes:true,attributeFilter:['class']});

  const password=$('accountPassword');
  if(password){
    const toggle=document.createElement('label');toggle.className='ft-password-toggle';
    const checkbox=document.createElement('input');checkbox.type='checkbox';
    toggle.append(checkbox,document.createTextNode(' Show password'));
    password.insertAdjacentElement('afterend',toggle);
    checkbox.addEventListener('change',()=>{password.type=checkbox.checked?'text':'password';});
    const accountModal=$('accountModal');
    if(accountModal)new MutationObserver(()=>{if(!accountModal.classList.contains('open')){checkbox.checked=false;password.type='password';}}).observe(accountModal,{attributes:true,attributeFilter:['class']});
  }

  // Preserve the existing exact-match barcode scanner.
  const scan=$('usdaScan'), camera=$('usdaCamera');
  if(scan && camera){
    const replacement=scan.cloneNode(true);scan.replaceWith(replacement);
    const stop=$('usdaStop'), stopReplacement=stop.cloneNode(true);stop.replaceWith(stopReplacement);
    const video=$('usdaVideo');if(video)video.style.display='none';
    const reader=document.createElement('div');reader.id='ftExactReader';camera.prepend(reader);
    let scanner=null, busy=false, starting=false;
    async function stopCamera(){
      if(starting)return;
      const s=scanner;scanner=null;
      if(s){try{await s.stop();}catch(_){}try{s.clear();}catch(_){}}
      reader.replaceChildren();camera.hidden=true;
    }
    async function exactLookup(code){
      $('usdaBarcode').value=code;
      try{
        const response=await fetch('/api/food?barcode='+encodeURIComponent(code));
        const body=await response.json();
        if(!response.ok)throw Error(body.error||'Lookup failed');
        const food=body.foods?.[0];
        if(!food)return note('No exact USDA match. Try searching by product name.');
        const grams=Number(food.servingSize)>0 && String(food.servingUnit).toLowerCase()==='g' ? Number(food.servingSize):100;
        apply({name:[food.brand,food.name].filter(Boolean).join(' - '),
          calories:Math.round((food.calories??0)*grams/10)/10,
          protein:Math.round((food.protein??0)*grams/10)/10,
          carbs:Math.round((food.carbs??0)*grams/10)/10,
          fat:Math.round((food.fat??0)*grams/10)/10});
        note('Exact barcode match: '+food.name+' ('+grams+'g). Review nutrition before adding.');
      }catch(e){note('Barcode lookup failed: '+e.message);}
    }
    replacement.addEventListener('click',async()=>{
      if(scanner||starting)return;
      if(typeof Html5Qrcode==='undefined')return note('Scanner library unavailable.');
      starting=true;busy=false;camera.hidden=false;
      try{
        scanner=new Html5Qrcode(reader.id,{formatsToSupport:[Html5QrcodeSupportedFormats.UPC_A,Html5QrcodeSupportedFormats.UPC_E,Html5QrcodeSupportedFormats.EAN_13,Html5QrcodeSupportedFormats.EAN_8]});
        await scanner.start({facingMode:'environment'},{fps:10,qrbox:{width:250,height:120}},async text=>{
          if(busy||!/^\d{8,14}$/.test(text))return;
          busy=true;starting=false;await stopCamera();await exactLookup(text);
        },()=>{});
        starting=false;
      }catch(e){starting=false;await stopCamera();note('Camera unavailable: '+String(e));}
    });
    stopReplacement.addEventListener('click',stopCamera);
    new MutationObserver(()=>{if(!modal.classList.contains('open'))stopCamera();}).observe(modal,{attributes:true,attributeFilter:['class']});
    document.addEventListener('visibilitychange',()=>{if(document.hidden)stopCamera();});
  }

  // Lock background scroll on iOS while any modal is open, restore on close.
  let locked=false, savedY=0;
  function updateScrollLock(){
    const open=!!document.querySelector('.modal-bg.open');
    if(open && !locked){
      savedY=window.scrollY;
      document.body.style.position='fixed';
      document.body.style.top=`-${savedY}px`;
      document.body.style.left='0';
      document.body.style.right='0';
      document.body.style.width='100%';
      locked=true;
    } else if(!open && locked){
      document.body.style.position='';document.body.style.top='';
      document.body.style.left='';document.body.style.right='';document.body.style.width='';
      locked=false;window.scrollTo(0,savedY);
    }
  }
  const scrollObserver=new MutationObserver(updateScrollLock);
  document.querySelectorAll('.modal-bg').forEach(el=>scrollObserver.observe(el,{attributes:true,attributeFilter:['class']}));
  renderSaved();updateScrollLock();
})();
