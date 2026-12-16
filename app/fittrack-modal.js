/* FitTrack Pro: collapsed Recent/Favorites and iPhone-safe modal scrolling.
   Load after fittrack-upgrades.js. No database changes required. */
(() => {
  const $ = id => document.getElementById(id);
  const foodModal = $('foodModal');
  const list = $('ftSavedList');
  const recent = $('ftRecentTab');
  const favorites = $('ftFavoritesTab');
  if (!foodModal || !list || !recent || !favorites) {
    console.warn('FitTrack modal fix: favorites UI not found');
    return;
  }

  const style = document.createElement('style');
  style.textContent = `
    #ftSavedList[data-collapsed="true"],
    #ftSavedStatus[data-collapsed="true"] { display: none !important; }
    .modal-bg.open { overscroll-behavior: contain; touch-action: none; }
    .modal-bg .modal {
      overflow-y: auto;
      overscroll-behavior: contain;
      -webkit-overflow-scrolling: touch;
      touch-action: pan-y;
      max-height: min(92dvh, calc(100dvh - 24px));
    }
    .modal-bg { padding-bottom: max(12px, env(safe-area-inset-bottom)); }
  `;
  document.head.append(style);

  const savedStatus = $('ftSavedStatus');
  let selected = null;
  function collapse() {
    selected = null;
    list.dataset.collapsed = 'true';
    if (savedStatus) savedStatus.dataset.collapsed = 'true';
    recent.setAttribute('aria-expanded', 'false');
    favorites.setAttribute('aria-expanded', 'false');
  }
  function toggle(which) {
    if (selected === which) {
      collapse();
      return;
    }
    selected = which;
    list.dataset.collapsed = 'false';
    if (savedStatus) savedStatus.dataset.collapsed = 'false';
    recent.setAttribute('aria-expanded', String(which === 'recent'));
    favorites.setAttribute('aria-expanded', String(which === 'favorites'));
  }
  // Existing handlers still populate the list and retrieve Supabase favorites.
  // This additional listener only controls whether the list is visible.
  recent.addEventListener('click', () => toggle('recent'));
  favorites.addEventListener('click', () => toggle('favorites'));
  $('ftSaveFavorite')?.addEventListener('click', () => {
    // Saving favorites in the existing script switches to Favorites.
    selected = 'favorites';
    list.dataset.collapsed = 'false';
    if (savedStatus) savedStatus.dataset.collapsed = 'false';
    recent.setAttribute('aria-expanded', 'false');
    favorites.setAttribute('aria-expanded', 'true');
  });
  collapse();

  // Freeze the background at its exact scroll position while any modal is open.
  let scrollY = 0;
  let locked = false;
  function lock() {
    if (locked) return;
    scrollY = window.scrollY;
    document.body.style.position = 'fixed';
    document.body.style.top = `-${scrollY}px`;
    document.body.style.left = '0';
    document.body.style.right = '0';
    document.body.style.width = '100%';
    document.documentElement.style.overflow = 'hidden';
    locked = true;
  }
  function unlock() {
    if (!locked) return;
    document.body.style.position = '';
    document.body.style.top = '';
    document.body.style.left = '';
    document.body.style.right = '';
    document.body.style.width = '';
    document.documentElement.style.overflow = '';
    locked = false;
    window.scrollTo(0, scrollY);
  }
  function update() {
    const anyOpen = !!document.querySelector('.modal-bg.open');
    if (anyOpen) lock(); else unlock();
    if (!foodModal.classList.contains('open')) collapse();
  }
  const observer = new MutationObserver(update);
  document.querySelectorAll('.modal-bg').forEach(modal => {
    observer.observe(modal, { attributes: true, attributeFilter: ['class'] });
  });
  update();
})();
