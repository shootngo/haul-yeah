/* Haul Yeah Android bridge. Loaded only in the bundled native app copies. */
(function () {
  'use strict';

  var Cap = window.Capacitor;
  if (!Cap || !Cap.isNativePlatform || !Cap.isNativePlatform()) return;

  window.HAUL_YEAH_NATIVE = true;

  function plugin(name) {
    return Cap.Plugins && Cap.Plugins[name];
  }

  var Native = plugin('HaulYeahNative');
  var GoogleAuth = plugin('HaulYeahGoogleAuth');
  var Speech = plugin('HaulYeahSpeech');
  var App = plugin('App');
  var StatusBar = plugin('StatusBar');

  if (StatusBar && StatusBar.setBackgroundColor) {
    StatusBar.setBackgroundColor({ color: '#FF8200' }).catch(function () {});
    if (StatusBar.setStyle) StatusBar.setStyle({ style: 'LIGHT' }).catch(function () {});
  }

  /* Keep blob: URLs alive long enough for the download handler. The web app
     revokes them immediately after a.click(). */
  var blobUrls = {};
  var origCreate = URL.createObjectURL.bind(URL);
  var origRevoke = URL.revokeObjectURL.bind(URL);
  URL.createObjectURL = function (obj) {
    var url = origCreate(obj);
    if (obj instanceof Blob) blobUrls[url] = obj;
    return url;
  };
  URL.revokeObjectURL = function (url) {
    setTimeout(function () {
      delete blobUrls[url];
      try { origRevoke(url); } catch (e) {}
    }, 60000);
  };

  function blobToBase64(blob) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        var s = String(reader.result || '');
        var comma = s.indexOf(',');
        resolve(comma >= 0 ? s.slice(comma + 1) : s);
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  function saveBlob(blob, filename) {
    if (!Native || !Native.saveAndShare) return Promise.resolve(false);
    return blobToBase64(blob).then(function (b64) {
      return Native.saveAndShare({
        filename: filename || 'haul-yeah-file',
        mimeType: blob.type || 'application/octet-stream',
        base64: b64
      });
    }).then(function () { return true; }).catch(function (err) {
      console.warn('[HaulYeah] save failed', err);
      return false;
    });
  }

  document.addEventListener('click', function (ev) {
    var a = ev.target && ev.target.closest ? ev.target.closest('a') : null;
    if (!a) return;
    var href = a.getAttribute('href') || '';
    var download = a.getAttribute('download');
    if (download != null && href.indexOf('blob:') === 0) {
      ev.preventDefault();
      ev.stopPropagation();
      var blob = blobUrls[href];
      var name = download || 'haul-yeah-file';
      if (blob) saveBlob(blob, name);
      else fetch(href).then(function (r) { return r.blob(); }).then(function (b) { saveBlob(b, name); });
      return;
    }
    if (/^(mailto:|tel:|geo:|sms:)/i.test(href) && Native && Native.openUrl) {
      ev.preventDefault();
      Native.openUrl({ url: a.href || href });
    }
  }, true);

  var origOpen = window.open;
  window.open = function (url, target, features) {
    if (!url) return origOpen ? origOpen.call(window, url, target, features) : null;
    try {
      var u = new URL(url, location.href);
      if (u.origin === location.origin) {
        location.href = u.href;
        return window;
      }
      if (Native && Native.openUrl) {
        Native.openUrl({ url: u.href });
        return window;
      }
    } catch (e) {}
    return origOpen ? origOpen.call(window, url, target, features) : null;
  };

  if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia && Native && Native.requestCamera) {
    var origGum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = function (constraints) {
      return Native.requestCamera().then(function () {
        return origGum(constraints);
      });
    };
  }

  /* Google Identity Services cannot run inside a WebView. Present the same
     token-client API that ndsync.js expects, backed by native Play Services. */
  function gisError(cb, type) {
    if (typeof cb === 'function') cb({ type: type || 'popup_failed_to_open' });
  }

  window.google = window.google || {};
  window.google.accounts = window.google.accounts || {};
  window.google.accounts.oauth2 = {
    initTokenClient: function (config) {
      config = config || {};
      return {
        requestAccessToken: function (opts) {
          opts = opts || {};
          if (!GoogleAuth || !GoogleAuth.authorize) {
            gisError(config.error_callback, 'popup_failed_to_open');
            return;
          }
          GoogleAuth.authorize({
            scopes: config.scope || '',
            loginHint: opts.login_hint || config.login_hint || '',
            forcePicker: opts.prompt === 'select_account'
          }).then(function (result) {
            if (typeof config.callback === 'function') {
              config.callback({
                access_token: result.accessToken,
                expires_in: result.expiresIn || 3600,
                token_type: 'Bearer',
                scope: config.scope || ''
              });
            }
          }).catch(function (err) {
            var msg = (err && (err.message || err.errorMessage)) || '';
            if (/cancel|closed|12501/i.test(msg)) gisError(config.error_callback, 'popup_closed');
            else gisError(config.error_callback, 'popup_failed_to_open');
          });
        }
      };
    },
    revoke: function (token, done) {
      var finish = function () { if (typeof done === 'function') done(); };
      if (GoogleAuth && GoogleAuth.revoke) {
        GoogleAuth.revoke({ token: token || '' }).then(finish, finish);
      } else {
        finish();
      }
    }
  };

  /* Voice input: Android WebView has no Web Speech API. */
  if (!window.SpeechRecognition && !window.webkitSpeechRecognition && Speech && Speech.listen) {
    function NativeSpeechRecognition() {
      this.lang = 'en-US';
      this.interimResults = false;
      this.maxAlternatives = 1;
      this.onstart = null;
      this.onresult = null;
      this.onerror = null;
      this.onend = null;
      this._stopped = false;
    }
    NativeSpeechRecognition.prototype.start = function () {
      var self = this;
      self._stopped = false;
      if (typeof self.onstart === 'function') self.onstart();
      Speech.listen({ language: self.lang || 'en-US' }).then(function (res) {
        if (self._stopped) return;
        var text = (res && res.transcript) || '';
        if (typeof self.onresult === 'function') {
          self.onresult({ results: [[{ transcript: text }]] });
        }
        if (typeof self.onend === 'function') self.onend();
      }).catch(function (err) {
        var msg = (err && (err.message || err.errorMessage)) || '';
        if (typeof self.onerror === 'function') {
          self.onerror({ error: /permission|denied|not-allowed/i.test(msg) ? 'not-allowed' : 'aborted' });
        }
        if (typeof self.onend === 'function') self.onend();
      });
    };
    NativeSpeechRecognition.prototype.stop = function () {
      this._stopped = true;
      if (Speech.stop) Speech.stop().catch(function () {});
      if (typeof this.onend === 'function') this.onend();
    };
    window.SpeechRecognition = NativeSpeechRecognition;
    window.webkitSpeechRecognition = NativeSpeechRecognition;
  }

  if (App && App.addListener) {
    App.addListener('backButton', function (ev) {
      if (ev && ev.canGoBack) window.history.back();
      else if (App.minimizeApp) App.minimizeApp();
    });
  }
})();
