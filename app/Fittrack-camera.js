/* FitTrack camera compatibility upgrade. Load AFTER fittrack-usda.js. */
(() => {
  const $ = id => document.getElementById(id);
  const scanButton = $('usdaScan');
  if (!scanButton) return;
  const oldButton = scanButton.cloneNode(true);
  scanButton.replaceWith(oldButton); // Remove the native BarcodeDetector click listener.
  let scanner = null;
  let starting = false;
  let detected = false;
  const status = message => { $('usdaStatus').textContent = message; };
  const camera = $('usdaCamera');
  const video = $('usdaVideo');
  video.style.display = 'none';
  const reader = document.createElement('div');
  reader.id = 'fittrackBarcodeReader';
  reader.style.cssText = 'width:100%;min-height:180px;margin:8px 0;';
  camera.insertBefore(reader, video);

  async function stop() {
    if (starting) return;
    const instance = scanner;
    scanner = null;
    if (instance) {
      try { await instance.stop(); } catch (_) {}
      try { instance.clear(); } catch (_) {}
    }
    reader.replaceChildren();
    camera.hidden = true;
  }
  async function lookup(code) {
    $('usdaBarcode').value = code;
    status('Barcode found. Searching USDA...');
    try {
      const response = await fetch('/api/food?barcode=' + encodeURIComponent(code));
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'USDA lookup failed');
      const foods = Array.isArray(body.foods) ? body.foods : [];
      if (!foods.length) {
        status('No exact USDA match for ' + code + '. Try searching by product name.');
        return;
      }
      // Existing food-search code owns its result selection state.
      // Populate the existing search input and run its search as a fallback,
      // while showing the exact barcode match for manual selection.
      const f = foods[0];
      $('usdaQuery').value = f.name;
      status('Barcode match: ' + [f.brand, f.name].filter(Boolean).join(' - ') + '. Searching for selection...');
      $('usdaSearch').click();
    } catch (error) { status('Barcode lookup error: ' + error.message); }
  }
  async function start() {
    if (starting || scanner) return;
    if (!window.isSecureContext) return status('Camera requires HTTPS. Open the secure FitTrack site.');
    if (!navigator.mediaDevices?.getUserMedia) return status('Camera unavailable in this browser. Try Safari or enter barcode manually.');
    if (typeof Html5Qrcode === 'undefined') return status('Scanner library did not load. Check your internet connection.');
    starting = true;
    detected = false;
    camera.hidden = false;
    status('Allow camera access, then point at a product barcode.');
    try {
      const formats = [
        Html5QrcodeSupportedFormats.EAN_13,
        Html5QrcodeSupportedFormats.EAN_8,
        Html5QrcodeSupportedFormats.UPC_A,
        Html5QrcodeSupportedFormats.UPC_E
      ];
      const instance = new Html5Qrcode(reader.id, { formatsToSupport: formats, verbose: false });
      scanner = instance;
      await instance.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: (w,h) => ({width: Math.min(280, Math.floor(w*.85)), height: Math.min(140, Math.floor(h*.5))}) },
        async decodedText => {
          const code = String(decodedText).trim();
          if (detected || !/^\d{8,14}$/.test(code)) return;
          detected = true;
          starting = false;
          await stop();
          await lookup(code);
        },
        () => {}
      );
      starting = false;
    } catch (error) {
      starting = false;
      await stop();
      status('Could not open camera: ' + String(error) + '. Check camera permissions or enter barcode manually.');
    }
  }
  oldButton.addEventListener('click', start);
  const stopButton = $('usdaStop').cloneNode(true);
  $('usdaStop').replaceWith(stopButton);
  stopButton.addEventListener('click', stop);
  const modal = $('foodModal');
  new MutationObserver(() => { if (!modal.classList.contains('open')) stop(); }).observe(modal, {attributes:true,attributeFilter:['class']});
  document.addEventListener('visibilitychange', () => {if(document.hidden) stop();});
})();
