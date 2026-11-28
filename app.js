(function () {
  'use strict';

  var DEFAULTS = {
    name: 'Kalyan Smile Studio',
    area: 'HRBR Layout & Hennur Main Rd, Bengaluru',
    phone: '919845012345',
    doctor: 'Dr. Ananya Rao, MDS',
    rating: '4.9',
    reviews: '240+',
    maps: ''
  };

  function cleanPhone(raw) {
    var digits = String(raw || '').replace(/\D/g, '');
    if (!digits) return DEFAULTS.phone;
    if (digits.length === 10) return '91' + digits;
    return digits;
  }

  function formatDisplayPhone(digits) {
    if (digits.length === 12 && digits.indexOf('91') === 0) {
      return '+91 ' + digits.slice(2, 7) + ' ' + digits.slice(7);
    }
    return '+' + digits;
  }

  function safeMapsUrl(rawUrl, name, area) {
    if (rawUrl) {
      try {
        var parsed = new URL(rawUrl);
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
          return parsed.toString();
        }
      } catch (_err) {
        // Fall through to search URL
      }
    }
    var query = encodeURIComponent(name + ' ' + area + ' Bengaluru');
    return 'https://www.google.com/maps/search/?api=1&query=' + query;
  }

  function parseQueryConfig() {
    var params = new URLSearchParams(window.location.search);
    var hasNameParam = params.has('name') && params.get('name').trim() !== '';
    var forceDemo = params.get('demo') === '1';

    var name = (params.get('name') || '').trim() || DEFAULTS.name;
    var area = (params.get('area') || '').trim() || DEFAULTS.area;
    var phone = cleanPhone(params.get('phone') || DEFAULTS.phone);
    var doctor = (params.get('doctor') || '').trim() || DEFAULTS.doctor;
    var rating = (params.get('rating') || '').trim() || DEFAULTS.rating;
    var reviews = (params.get('reviews') || '').trim() || DEFAULTS.reviews;
    var rawMaps = (params.get('maps') || '').trim();

    return {
      name: name,
      area: area,
      phone: phone,
      doctor: doctor,
      rating: rating,
      reviews: reviews,
      rawMaps: rawMaps,
      mapsUrl: safeMapsUrl(rawMaps, name, area),
      showCustomizer: !hasNameParam || forceDemo
    };
  }

  // Pure-JS QR Code Encoder (Model 2, Byte Mode, EC Level L, Versions 1..10)
  var QR = (function () {
    var EC_L_CODEWORDS = [
      null,
      { total: 26, ec: 7, blocks: [19] },
      { total: 44, ec: 10, blocks: [34] },
      { total: 70, ec: 15, blocks: [55] },
      { total: 100, ec: 20, blocks: [80] },
      { total: 134, ec: 26, blocks: [108] },
      { total: 172, ec: 18, blocks: [68, 68] },
      { total: 196, ec: 20, blocks: [78, 78] },
      { total: 242, ec: 24, blocks: [97, 97] },
      { total: 292, ec: 30, blocks: [116, 116] },
      { total: 346, ec: 18, blocks: [68, 68, 68, 68] }
    ];

    var ALIGN_POS = [
      null,
      [],
      [6, 18],
      [6, 22],
      [6, 26],
      [6, 30],
      [6, 34],
      [6, 22, 38],
      [6, 24, 42],
      [6, 26, 46],
      [6, 28, 50]
    ];

    var VERSION_BITS = [
      0, 0, 0, 0, 0, 0, 0,
      0x07c94, 0x085bc, 0x09a99, 0x0a4d3
    ];

    var GF_EXP = new Uint8Array(512);
    var GF_LOG = new Uint8Array(256);
    (function initGF() {
      var x = 1;
      for (var i = 0; i < 255; i++) {
        GF_EXP[i] = x;
        GF_LOG[x] = i;
        x <<= 1;
        if (x & 0x100) x ^= 0x11d;
      }
      for (var j = 255; j < 512; j++) {
        GF_EXP[j] = GF_EXP[j - 255];
      }
    })();

    function gfMul(a, b) {
      if (a === 0 || b === 0) return 0;
      return GF_EXP[GF_LOG[a] + GF_LOG[b]];
    }

    function rsGenerator(degree) {
      var poly = [1];
      for (var i = 0; i < degree; i++) {
        var next = new Array(poly.length + 1).fill(0);
        var factor = GF_EXP[i];
        for (var j = 0; j < poly.length; j++) {
          next[j] ^= poly[j];
          next[j + 1] ^= gfMul(poly[j], factor);
        }
        poly = next;
      }
      return poly;
    }

    function rsCompute(data, ecCount) {
      var gen = rsGenerator(ecCount);
      var res = data.slice();
      for (var k = 0; k < ecCount; k++) res.push(0);
      for (var i = 0; i < data.length; i++) {
        var coef = res[i];
        if (coef !== 0) {
          for (var j = 0; j < gen.length; j++) {
            res[i + j] ^= gfMul(gen[j], coef);
          }
        }
      }
      return res.slice(data.length);
    }

    function utf8Bytes(str) {
      if (typeof TextEncoder !== 'undefined') {
        return Array.from(new TextEncoder().encode(str));
      }
      var encoded = unescape(encodeURIComponent(str));
      var out = [];
      for (var i = 0; i < encoded.length; i++) out.push(encoded.charCodeAt(i));
      return out;
    }

    function pickVersion(byteLen) {
      for (var v = 1; v <= 10; v++) {
        var spec = EC_L_CODEWORDS[v];
        var capBytes = spec.blocks.reduce(function (a, b) { return a + b; }, 0);
        var headerBits = 4 + (v >= 10 ? 16 : 8);
        if (headerBits + byteLen * 8 <= capBytes * 8) return v;
      }
      return 10;
    }

    function encodeData(bytes, version) {
      var spec = EC_L_CODEWORDS[version];
      var totalDataBytes = spec.blocks.reduce(function (a, b) { return a + b; }, 0);
      var countBits = version >= 10 ? 16 : 8;
      var maxBytes = Math.floor((totalDataBytes * 8 - 4 - countBits) / 8);
      var payload = bytes.slice(0, maxBytes);

      var bits = [];
      function pushBits(val, len) {
        for (var i = len - 1; i >= 0; i--) {
          bits.push((val >> i) & 1);
        }
      }

      pushBits(4, 4); // Byte mode indicator
      pushBits(payload.length, countBits);
      for (var i = 0; i < payload.length; i++) {
        pushBits(payload[i], 8);
      }

      var maxBits = totalDataBytes * 8;
      var term = Math.min(4, maxBits - bits.length);
      pushBits(0, term);
      while (bits.length % 8 !== 0) bits.push(0);

      var dataBytes = [];
      for (var b = 0; b < bits.length; b += 8) {
        var byteVal = 0;
        for (var bit = 0; bit < 8; bit++) {
          byteVal = (byteVal << 1) | bits[b + bit];
        }
        dataBytes.push(byteVal);
      }

      var pad = [0xec, 0x11];
      var padIdx = 0;
      while (dataBytes.length < totalDataBytes) {
        dataBytes.push(pad[padIdx % 2]);
        padIdx++;
      }

      var blockData = [];
      var blockEc = [];
      var offset = 0;
      for (var bl = 0; bl < spec.blocks.length; bl++) {
        var len = spec.blocks[bl];
        var slice = dataBytes.slice(offset, offset + len);
        offset += len;
        blockData.push(slice);
        blockEc.push(rsCompute(slice, spec.ec));
      }

      var interleaved = [];
      var maxDataLen = Math.max.apply(null, spec.blocks);
      for (var c = 0; c < maxDataLen; c++) {
        for (var r = 0; r < blockData.length; r++) {
          if (c < blockData[r].length) interleaved.push(blockData[r][c]);
        }
      }
      for (var e = 0; e < spec.ec; e++) {
        for (var r2 = 0; r2 < blockEc.length; r2++) {
          interleaved.push(blockEc[r2][e]);
        }
      }
      return interleaved;
    }

    function buildMatrix(version, codewords) {
      var size = version * 4 + 17;
      var grid = Array.from({ length: size }, function () { return new Int8Array(size); });
      var reserved = Array.from({ length: size }, function () { return new Uint8Array(size); });

      function setModule(r, c, dark, isReserved) {
        if (r < 0 || c < 0 || r >= size || c >= size) return;
        grid[r][c] = dark ? 1 : 0;
        if (isReserved) reserved[r][c] = 1;
      }

      function placeFinder(top, left) {
        for (var dr = -1; dr <= 7; dr++) {
          for (var dc = -1; dc <= 7; dc++) {
            var r = top + dr;
            var c = left + dc;
            if (r < 0 || c < 0 || r >= size || c >= size) continue;
            var inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
            var isBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
            var isCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
            setModule(r, c, inOuter && (isBorder || isCenter), true);
          }
        }
      }

      placeFinder(0, 0);
      placeFinder(0, size - 7);
      placeFinder(size - 7, 0);

      for (var i = 8; i < size - 8; i++) {
        setModule(6, i, i % 2 === 0, true);
        setModule(i, 6, i % 2 === 0, true);
      }

      setModule(size - 8, 8, true, true); // Dark module

      var align = ALIGN_POS[version];
      for (var ai = 0; ai < align.length; ai++) {
        for (var aj = 0; aj < align.length; aj++) {
          var ar = align[ai];
          var ac = align[aj];
          if (reserved[ar][ac]) continue;
          for (var dr2 = -2; dr2 <= 2; dr2++) {
            for (var dc2 = -2; dc2 <= 2; dc2++) {
              var dark = Math.max(Math.abs(dr2), Math.abs(dc2)) !== 1;
              setModule(ar + dr2, ac + dc2, dark, true);
            }
          }
        }
      }

      // Reserve format info cells
      for (var f = 0; f < 9; f++) {
        if (!reserved[8][f]) reserved[8][f] = 1;
        if (!reserved[f][8]) reserved[f][8] = 1;
      }
      for (var f2 = 0; f2 < 8; f2++) {
        reserved[8][size - 1 - f2] = 1;
        reserved[size - 1 - f2][8] = 1;
      }

      // Reserve & write version info for >= 7
      if (version >= 7) {
        var vBits = VERSION_BITS[version];
        for (var vi = 0; vi < 18; vi++) {
          var bit = (vBits >> vi) & 1;
          var vr = Math.floor(vi / 3);
          var vc = size - 11 + (vi % 3);
          setModule(vr, vc, bit === 1, true);
          setModule(vc, vr, bit === 1, true);
        }
      }

      // Place data bits (mask 0: (r + c) % 2 === 0)
      var bitIndex = 0;
      var totalBits = codewords.length * 8;
      var up = true;
      for (var col = size - 1; col > 0; col -= 2) {
        if (col === 6) col--;
        for (var rowStep = 0; rowStep < size; rowStep++) {
          var row = up ? size - 1 - rowStep : rowStep;
          for (var dx = 0; dx < 2; dx++) {
            var cIdx = col - dx;
            if (reserved[row][cIdx]) continue;
            var rawBit = 0;
            if (bitIndex < totalBits) {
              rawBit = (codewords[bitIndex >> 3] >> (7 - (bitIndex & 7))) & 1;
              bitIndex++;
            }
            var masked = rawBit ^ ((row + cIdx) % 2 === 0 ? 1 : 0);
            grid[row][cIdx] = masked;
          }
        }
        up = !up;
      }

      // Format info: EC Level L (01) + Mask 0 (000) -> 0x77c4
      var formatBits = 0x77c4;
      for (var k = 0; k < 15; k++) {
        var fBit = (formatBits >> k) & 1;
        if (k < 6) grid[8][k] = fBit;
        else if (k < 8) grid[8][k + 1] = fBit;
        else grid[8][size - 15 + k] = fBit;

        if (k < 8) grid[size - 1 - k][8] = fBit;
        else if (k < 9) grid[7][8] = fBit;
        else grid[14 - k][8] = fBit;
      }

      return grid;
    }

    function renderSvg(text) {
      var bytes = utf8Bytes(text);
      var version = pickVersion(bytes.length);
      var codewords = encodeData(bytes, version);
      var matrix = buildMatrix(version, codewords);
      var size = matrix.length;
      var quiet = 2;
      var total = size + quiet * 2;
      var pathParts = [];

      for (var r = 0; r < size; r++) {
        for (var c = 0; c < size; c++) {
          if (matrix[r][c] === 1) {
            pathParts.push('M' + (c + quiet) + ',' + (r + quiet) + 'h1v1h-1z');
          }
        }
      }

      var svgNs = 'http://www.w3.org/2000/svg';
      var svg = document.createElementNS(svgNs, 'svg');
      svg.setAttribute('viewBox', '0 0 ' + total + ' ' + total);
      svg.setAttribute('role', 'img');
      svg.setAttribute('aria-label', 'QR code for Google Review');

      var bg = document.createElementNS(svgNs, 'rect');
      bg.setAttribute('width', String(total));
      bg.setAttribute('height', String(total));
      bg.setAttribute('fill', '#FFFFFF');
      svg.appendChild(bg);

      var path = document.createElementNS(svgNs, 'path');
      path.setAttribute('d', pathParts.join(''));
      path.setAttribute('fill', '#14211E');
      svg.appendChild(path);

      return svg;
    }

    return { renderSvg: renderSvg };
  })();

  function init() {
    var config = parseQueryConfig();

    // Update page title & all textContent bindings safely
    document.title = config.name + ' — Dental & Implant Care';

    document.querySelectorAll('[data-clinic-name]').forEach(function (el) {
      el.textContent = config.name;
    });
    document.querySelectorAll('[data-clinic-area]').forEach(function (el) {
      el.textContent = config.area;
    });
    document.querySelectorAll('[data-doctor-name]').forEach(function (el) {
      el.textContent = config.doctor;
    });

    var ratingBadge = document.getElementById('ratingBadgeText');
    if (ratingBadge) {
      ratingBadge.textContent = config.rating + ' ★ Google Rated (' + config.reviews + ' Reviews)';
    }

    var telHref = 'tel:+' + config.phone;
    document.querySelectorAll('[data-call-link]').forEach(function (el) {
      el.setAttribute('href', telHref);
    });
    var displayPhoneEl = document.getElementById('displayPhoneText');
    if (displayPhoneEl) {
      displayPhoneEl.textContent = formatDisplayPhone(config.phone);
    }

    var generalWaHref =
      'https://wa.me/' +
      config.phone +
      '?text=' +
      encodeURIComponent('Hi ' + config.name + ', I would like to book an appointment.');
    var heroWa = document.getElementById('heroWhatsappLink');
    var mobileWa = document.getElementById('mobileWhatsappLink');
    if (heroWa) heroWa.setAttribute('href', generalWaHref);
    if (mobileWa) mobileWa.setAttribute('href', generalWaHref);

    var mapsLink = document.getElementById('mapsDirectionLink');
    if (mapsLink) mapsLink.setAttribute('href', config.mapsUrl);

    // Customizer pill visibility
    var desktopPill = document.getElementById('customizeDesktopPill');
    var mobileBtn = document.getElementById('customizeMobileBtn');
    if (config.showCustomizer) {
      if (desktopPill) desktopPill.classList.remove('is-hidden');
      if (mobileBtn) mobileBtn.classList.remove('is-hidden');
    }

    // 15-Second WhatsApp Composer State
    var state = {
      treatment: 'General Checkup',
      day: 'Today',
      slot: '10:00 AM – 1:00 PM',
      patientName: ''
    };

    var previewEl = document.getElementById('whatsappPreviewText');
    var composerWaBtn = document.getElementById('composerWhatsappBtn');
    var patientInput = document.getElementById('patientNameInput');

    function updateComposer() {
      var nameLine = state.patientName.trim() ? '\nPatient Name: ' + state.patientName.trim() : '';
      var msg =
        'Hi ' +
        config.name +
        ', I would like to request an appointment.\n\n' +
        'Treatment: ' +
        state.treatment +
        '\nPreferred Day: ' +
        state.day +
        '\nPreferred Slot: ' +
        state.slot +
        nameLine +
        '\n\nPlease let me know if this slot is available.';

      if (previewEl) previewEl.textContent = msg;
      if (composerWaBtn) {
        composerWaBtn.setAttribute(
          'href',
          'https://wa.me/' + config.phone + '?text=' + encodeURIComponent(msg)
        );
      }
    }

    function bindPillGroup(containerId, attrName, stateKey) {
      var group = document.getElementById(containerId);
      if (!group) return;
      group.addEventListener('click', function (evt) {
        var btn = evt.target.closest('button[' + attrName + ']');
        if (!btn) return;
        group.querySelectorAll('.choice-pill').forEach(function (p) {
          p.classList.remove('is-active');
        });
        btn.classList.add('is-active');
        state[stateKey] = btn.getAttribute(attrName);
        updateComposer();
      });
    }

    bindPillGroup('treatmentPills', 'data-treatment', 'treatment');
    bindPillGroup('dayPills', 'data-day', 'day');
    bindPillGroup('slotPills', 'data-slot', 'slot');

    if (patientInput) {
      patientInput.addEventListener('input', function () {
        state.patientName = patientInput.value;
        updateComposer();
      });
    }

    // Treatment cards "Book This" -> pre-select and scroll to composer
    document.querySelectorAll('.book-treatment-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var chosen = btn.getAttribute('data-book-treatment');
        state.treatment = chosen;

        var treatmentGroup = document.getElementById('treatmentPills');
        if (treatmentGroup) {
          var matched = false;
          treatmentGroup.querySelectorAll('.choice-pill').forEach(function (pill) {
            var isMatch = pill.getAttribute('data-treatment') === chosen;
            pill.classList.toggle('is-active', isMatch);
            if (isMatch) matched = true;
          });
          if (!matched) {
            treatmentGroup.querySelectorAll('.choice-pill').forEach(function (pill) {
              pill.classList.remove('is-active');
            });
          }
        }

        updateComposer();
        var bookSection = document.getElementById('book');
        if (bookSection) {
          bookSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    });

    updateComposer();

    // QR Standee Modal
    var qrModal = document.getElementById('qrModal');
    var qrContainer = document.getElementById('qrSvgContainer');
    var openQrBtn = document.getElementById('openQrModalBtn');
    var closeQrBtn = document.getElementById('closeQrModalBtn');
    var closeQrSecBtn = document.getElementById('closeQrSecondaryBtn');
    var printQrBtn = document.getElementById('printQrBtn');

    function openQrModal() {
      if (!qrModal || !qrContainer) return;
      while (qrContainer.firstChild) qrContainer.removeChild(qrContainer.firstChild);
      qrContainer.appendChild(QR.renderSvg(config.mapsUrl));
      qrModal.hidden = false;
      qrModal.setAttribute('aria-hidden', 'false');
    }

    function closeQrModal() {
      if (!qrModal) return;
      qrModal.hidden = true;
      qrModal.setAttribute('aria-hidden', 'true');
    }

    if (openQrBtn) openQrBtn.addEventListener('click', openQrModal);
    if (closeQrBtn) closeQrBtn.addEventListener('click', closeQrModal);
    if (closeQrSecBtn) closeQrSecBtn.addEventListener('click', closeQrModal);
    if (printQrBtn) {
      printQrBtn.addEventListener('click', function () {
        window.print();
      });
    }
    if (qrModal) {
      qrModal.addEventListener('click', function (evt) {
        if (evt.target === qrModal) closeQrModal();
      });
    }

    // Customizer Slide-Over Modal
    var custModal = document.getElementById('customizerModal');
    var closeCustBtn = document.getElementById('closeCustomizerBtn');
    var custName = document.getElementById('custName');
    var custArea = document.getElementById('custArea');
    var custDoctor = document.getElementById('custDoctor');
    var custPhone = document.getElementById('custPhone');
    var custMaps = document.getElementById('custMaps');
    var generatedUrlText = document.getElementById('generatedUrlText');
    var copyBtn = document.getElementById('copyClientUrlBtn');
    var openClientBtn = document.getElementById('openClientUrlBtn');
    var copyStatus = document.getElementById('copyStatusMsg');

    function buildClientUrl() {
      var base = window.location.origin + window.location.pathname;
      var q = new URLSearchParams();
      q.set('name', (custName.value || '').trim() || DEFAULTS.name);
      q.set('area', (custArea.value || '').trim() || DEFAULTS.area);
      q.set('phone', cleanPhone(custPhone.value));
      q.set('doctor', (custDoctor.value || '').trim() || DEFAULTS.doctor);
      var mapsVal = (custMaps.value || '').trim();
      if (mapsVal) q.set('maps', mapsVal);
      return base + '?' + q.toString();
    }

    function refreshCustomizerUrl() {
      var url = buildClientUrl();
      if (generatedUrlText) generatedUrlText.textContent = url;
      if (openClientBtn) openClientBtn.setAttribute('href', url);
    }

    function openCustomizer() {
      if (!custModal) return;
      custName.value = config.name;
      custArea.value = config.area;
      custDoctor.value = config.doctor;
      custPhone.value = config.phone;
      custMaps.value = config.rawMaps;
      if (copyStatus) copyStatus.textContent = '';
      refreshCustomizerUrl();
      custModal.hidden = false;
      custModal.setAttribute('aria-hidden', 'false');
    }

    function closeCustomizer() {
      if (!custModal) return;
      custModal.hidden = true;
      custModal.setAttribute('aria-hidden', 'true');
    }

    if (desktopPill) desktopPill.addEventListener('click', openCustomizer);
    if (mobileBtn) mobileBtn.addEventListener('click', openCustomizer);
    if (closeCustBtn) closeCustBtn.addEventListener('click', closeCustomizer);
    if (custModal) {
      custModal.addEventListener('click', function (evt) {
        if (evt.target === custModal) closeCustomizer();
      });
    }

    [custName, custArea, custDoctor, custPhone, custMaps].forEach(function (input) {
      if (input) input.addEventListener('input', refreshCustomizerUrl);
    });

    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        var url = buildClientUrl();
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(url).then(
            function () {
              if (copyStatus) copyStatus.textContent = 'Client preview URL copied.';
            },
            function () {
              if (copyStatus) copyStatus.textContent = 'Copy failed — please copy from the box above.';
            }
          );
        } else if (copyStatus) {
          copyStatus.textContent = 'Select and copy the URL from the box above.';
        }
      });
    }

    document.addEventListener('keydown', function (evt) {
      if (evt.key === 'Escape') {
        closeQrModal();
        closeCustomizer();
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
