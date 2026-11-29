/**
 * Generates the universal, zero-dependency, XSS-safe VZ Ads embed script (/sdk/ads.js).
 * All creative fields are rendered via DOM textContent and validated https/http URLs — never innerHTML.
 */
export function buildAdsSdkScript(apiOrigin: string): string {
  const safeOrigin = apiOrigin.replace(/\/+$/, '');
  return `(function (window, document) {
  'use strict';
  if (window.__VZ_ADS_INITIALIZED__) return;
  window.__VZ_ADS_INITIALIZED__ = true;

  var API_ORIGIN = ${JSON.stringify(safeOrigin)};

  function isSafeUrl(url) {
    try {
      var parsed = new URL(String(url || ''));
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch (e) {
      return false;
    }
  }

  function detectDark(el) {
    var attr = (el.getAttribute('data-vz-theme') || 'auto').toLowerCase();
    if (attr === 'dark') return true;
    if (attr === 'light') return false;
    return (
      document.documentElement.classList.contains('dark') ||
      (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches)
    );
  }

  function sendEvent(endpoint, token, eventType) {
    try {
      var target = endpoint.indexOf('http') === 0 ? endpoint : API_ORIGIN + endpoint;
      var payload = JSON.stringify({ trackingToken: token, eventType: eventType });
      if (navigator.sendBeacon) {
        var blob = new Blob([payload], { type: 'application/json' });
        navigator.sendBeacon(target, blob);
      } else {
        fetch(target, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payload,
          keepalive: true
        }).catch(function () {});
      }
    } catch (e) {}
  }

  function renderSafeAd(container, ad) {
    while (container.firstChild) container.removeChild(container.firstChild);

    var dark = detectDark(container);
    var lang = (container.getAttribute('data-vz-lang') || document.documentElement.lang || 'id').toLowerCase().indexOf('en') === 0 ? 'en' : 'id';
    var card = document.createElement('aside');
    card.setAttribute('role', 'complementary');
    card.setAttribute('aria-label', lang === 'en' ? 'Sponsored by VZ Ads' : 'Sponsor oleh VZ Ads');
    card.style.fontFamily = "'DM Sans', -apple-system, BlinkMacSystemFont, sans-serif";
    card.style.boxSizing = 'border-box';
    card.style.borderRadius = '10px';
    card.style.border = dark ? '1px solid #232732' : '1px solid #E2E8F0';
    card.style.background = dark ? '#13161C' : '#FFFFFF';
    card.style.color = dark ? '#F1F5F9' : '#0F172A';
    card.style.padding = ad.format === 'utility_ribbon' ? '10px 14px' : '14px 16px';
    card.style.display = 'flex';
    card.style.flexDirection = ad.format === 'display_banner' && ad.size === '728x90' ? 'row' : 'column';
    card.style.alignItems = ad.format === 'display_banner' && ad.size === '728x90' ? 'center' : 'stretch';
    card.style.justifyContent = 'space-between';
    card.style.gap = '10px';
    card.style.width = '100%';

    var metaRow = document.createElement('div');
    metaRow.style.display = 'flex';
    metaRow.style.alignItems = 'center';
    metaRow.style.justifyContent = 'space-between';
    metaRow.style.gap = '8px';
    metaRow.style.fontSize = '11px';
    metaRow.style.color = dark ? '#94A3B8' : '#64748B';

    var metaLeft = document.createElement('span');
    metaLeft.textContent = (ad.disclosure && ad.disclosure[lang] ? ad.disclosure[lang] : 'Sponsored · VZ Ads') + ' · ' + ad.creative.sponsorName;
    metaRow.appendChild(metaLeft);

    if (isSafeUrl(ad.reportUrl)) {
      var infoLink = document.createElement('a');
      infoLink.href = ad.reportUrl;
      infoLink.target = '_blank';
      infoLink.rel = 'noopener noreferrer nofollow';
      infoLink.textContent = 'ads.vz.gay';
      infoLink.style.color = 'inherit';
      infoLink.style.textDecoration = 'none';
      metaRow.appendChild(infoLink);
    }

    var bodyWrap = document.createElement('div');
    bodyWrap.style.flex = '1';
    bodyWrap.style.minWidth = '0';

    var title = document.createElement('div');
    title.textContent = ad.creative.headline;
    title.style.fontWeight = '600';
    title.style.fontSize = ad.format === 'utility_ribbon' ? '13px' : '15px';
    title.style.lineHeight = '1.35';
    bodyWrap.appendChild(title);

    if (ad.format !== 'utility_ribbon') {
      var desc = document.createElement('div');
      desc.textContent = ad.creative.description;
      desc.style.fontSize = '13px';
      desc.style.lineHeight = '1.5';
      desc.style.marginTop = '4px';
      desc.style.color = dark ? '#CBD5E1' : '#475569';
      bodyWrap.appendChild(desc);
    }

    var ctaWrap = document.createElement('div');
    ctaWrap.style.display = 'flex';
    ctaWrap.style.alignItems = 'center';
    ctaWrap.style.justifyContent = 'space-between';
    ctaWrap.style.gap = '10px';
    ctaWrap.style.flexShrink = '0';

    var destUrl = isSafeUrl(ad.creative.destinationUrl) ? ad.creative.destinationUrl : 'https://vz.gay';
    var cta = document.createElement('a');
    cta.href = destUrl;
    cta.target = '_blank';
    cta.rel = 'noopener noreferrer sponsored';
    cta.textContent = ad.creative.ctaLabel || 'Open';
    cta.style.display = 'inline-flex';
    cta.style.alignItems = 'center';
    cta.style.padding = '7px 14px';
    cta.style.borderRadius = '8px';
    cta.style.fontSize = '12px';
    cta.style.fontWeight = '600';
    cta.style.textDecoration = 'none';
    cta.style.whiteSpace = 'nowrap';
    cta.style.color = '#FFFFFF';
    cta.style.background = /^#[0-9a-fA-F]{6}$/.test(ad.creative.accentHex || '') ? ad.creative.accentHex : '#2563EB';
    cta.addEventListener('click', function () {
      sendEvent(ad.eventEndpoint || '/api/v1/event', ad.trackingToken, 'click');
    });

    ctaWrap.appendChild(cta);

    if (ad.format === 'display_banner' && ad.size === '728x90') {
      var leftCol = document.createElement('div');
      leftCol.style.flex = '1';
      leftCol.style.minWidth = '0';
      leftCol.appendChild(metaRow);
      leftCol.appendChild(bodyWrap);
      card.appendChild(leftCol);
      card.appendChild(ctaWrap);
    } else {
      card.appendChild(metaRow);
      card.appendChild(bodyWrap);
      card.appendChild(ctaWrap);
    }

    container.appendChild(card);
    sendEvent(ad.eventEndpoint || '/api/v1/event', ad.trackingToken, 'impression');
  }

  function hydrateSlot(el) {
    if (el.getAttribute('data-vz-loaded') === '1') return;
    el.setAttribute('data-vz-loaded', '1');

    var params = new URLSearchParams();
    var unitId = el.getAttribute('data-vz-ad-unit');
    var site = el.getAttribute('data-vz-site') || window.location.hostname;
    var format = el.getAttribute('data-vz-format') || '';
    var size = el.getAttribute('data-vz-size') || '';
    var query = el.getAttribute('data-vz-query') || '';
    if (unitId) params.set('unitId', unitId);
    if (site) params.set('siteDomain', site);
    if (format) params.set('format', format);
    if (size) params.set('size', size);
    if (query) params.set('q', query);

    fetch(API_ORIGIN + '/api/v1/serve?' + params.toString(), {
      method: 'GET',
      credentials: 'omit'
    })
      .then(function (res) {
        if (!res.ok) return null;
        return res.json();
      })
      .then(function (data) {
        if (data && data.ad) {
          renderSafeAd(el, data.ad);
        }
      })
      .catch(function () {});
  }

  function scanSlots() {
    var nodes = document.querySelectorAll('[data-vz-ad-unit], [data-vz-format]');
    for (var i = 0; i < nodes.length; i++) {
      hydrateSlot(nodes[i]);
    }
  }

  window.VZAds = {
    refresh: function () {
      var nodes = document.querySelectorAll('[data-vz-ad-unit], [data-vz-format]');
      for (var i = 0; i < nodes.length; i++) {
        nodes[i].removeAttribute('data-vz-loaded');
      }
      scanSlots();
    },
    version: '1.0'
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', scanSlots);
  } else {
    scanSlots();
  }
})(window, document);
`;
}
