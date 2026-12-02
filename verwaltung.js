// Verwaltung der Gewinnzahlen.
// Mit Server (api.php auf dem Webspace): Anmeldung nötig, Zahlen werden für alle gespeichert.
// Ohne Server (z. B. Vorschau auf GitHub): Demo, Einträge bleiben nur in diesem Browser.
(function () {
  'use strict';

  var SPEICHER = 'rk-gewinnzahlen';
  var $ = function (id) { return document.getElementById(id); };
  var jahrFeld = $('jahr'), tagFeld = $('tag'), loseFeld = $('lose');
  var hilfe = $('hilfe'), vorschau = $('vorschau'), meldung = $('meldung'), tageListe = $('tage');

  var modus = null;      // 'server' oder 'demo'
  var schluessel = '';   // Schutz für schreibende Anfragen, kommt vom Server
  var eingetragen = {};  // Zahlen vom Server bzw. aus dem Browser
  var ziehung = null;    // geheime Liste des gewählten Tages: Losnummer -> {preis, sponsor}, null = nicht geladen

  function zweistellig(n) { return (n < 10 ? '0' : '') + n; }
  function esc(t) {
    return String(t).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function zerlege(text) {
    return (text.match(/\d+/g) || []).filter(function (n, i, a) { return a.indexOf(n) === i; });
  }

  function api(aktion, daten) {
    var optionen = { cache: 'no-store', credentials: 'same-origin' };
    if (daten) {
      optionen.method = 'POST';
      optionen.headers = { 'Content-Type': 'application/json' };
      optionen.body = JSON.stringify(daten);
    }
    return fetch('api.php?aktion=' + aktion, optionen).then(function (r) {
      if ((r.headers.get('content-type') || '').indexOf('application/json') !== 0) throw new Error('kein Server');
      return r.json().then(function (j) {
        if (!r.ok) { var f = new Error(j.fehler || 'Fehler'); f.status = r.status; throw f; }
        return j;
      });
    });
  }

  function alle(jahr) {
    var basis = (window.GEWINNZAHLEN || {})[jahr] || {};
    var e = eingetragen[jahr] || {};
    var d = {};
    Object.keys(basis).forEach(function (t) { d[t] = basis[t]; });
    Object.keys(e).forEach(function (t) { d[t] = e[t]; });
    return d;
  }

  // Ansicht

  function zeige(bereich) {
    $('anmelden').hidden = bereich !== 'anmelden';
    $('bereich').hidden = bereich !== 'bereich';
  }

  for (var t = 1; t <= 24; t++) {
    var o = document.createElement('option');
    o.value = t; o.textContent = zweistellig(t) + '.12.';
    tagFeld.appendChild(o);
  }
  var heute = new Date();
  if (heute.getMonth() === 11 && heute.getDate() <= 24) tagFeld.value = heute.getDate();

  function zeigeVorschau() {
    var nummern = zerlege(loseFeld.value);
    var seltsam = nummern.filter(function (n) { return n.length !== 6; });
    // Nur prüfen, wenn für diesen Tag eine Ziehungsliste mit Einträgen geladen ist
    var mitListe = ziehung && Object.keys(ziehung).length > 0;
    var fehlt = mitListe ? nummern.filter(function (n) { return !ziehung[n]; }) : [];
    vorschau.innerHTML = nummern.map(function (n) {
      var e = mitListe ? ziehung[n] : null;
      var klasse = '', titel = '';
      if (n.length !== 6) { klasse = ' class="ist-ungewoehnlich"'; titel = ' title="Keine sechsstellige Nummer"'; }
      else if (mitListe && !e) { klasse = ' class="ist-ungewoehnlich"'; titel = ' title="Nicht in der Ziehungsliste"'; }
      return '<li' + klasse + titel + '>' + esc(n) +
        (e ? ' <small>' + esc(e.preis) + (e.sponsor ? ' · ' + esc(e.sponsor) : '') + '</small>' : '') + '</li>';
    }).join('');
    hilfe.classList.toggle('ist-warnung', seltsam.length > 0 || fehlt.length > 0);
    var teile = [];
    if (seltsam.length) teile.push(seltsam.length + ' nicht sechsstellig');
    if (fehlt.length) teile.push(fehlt.length + ' nicht in der Ziehungsliste');
    hilfe.textContent = !nummern.length ? 'Noch keine Nummern erkannt.'
      : nummern.length + (nummern.length === 1 ? ' Nummer' : ' Nummern') + ' erkannt' +
        (teile.length ? ', davon ' + teile.join(', ') + '. Bitte prüfen.' : '.');
  }

  // Liste des Tages als Objekt Losnummer -> {preis, sponsor}
  function listeAlsObjekt(eintraege) {
    var o = {};
    (eintraege || []).forEach(function (e) { o[e.los] = { preis: e.preis, sponsor: e.sponsor }; });
    return o;
  }

  function ladeTag() {
    loseFeld.value = (alle(jahrFeld.value)[tagFeld.value] || []).join('\n');
    meldung.textContent = '';
    ziehung = null;
    zeigeVorschau();
    zeichneUeberblick();
    // Ziehungsliste still mitladen (nur Server); Fehler, auch "noch nicht dran", werden ignoriert
    if (modus !== 'server') return;
    var jahr = jahrFeld.value, tag = tagFeld.value;
    api('liste&jahr=' + encodeURIComponent(jahr) + '&tag=' + encodeURIComponent(tag)).then(function (j) {
      if (jahr !== jahrFeld.value || tag !== tagFeld.value) return; // inzwischen anderer Tag gewählt
      ziehung = listeAlsObjekt(j.eintraege);
      zeigeVorschau();
    }).catch(function () {});
  }

  function zeichneUeberblick() {
    var d = alle(jahrFeld.value);
    $('ueberblick-jahr').textContent = jahrFeld.value;
    var html = '';
    for (var t = 1; t <= 24; t++) {
      var n = (d[t] || []).length;
      var klassen = (n ? 'ist-voll' : '') + (String(t) === tagFeld.value ? ' ist-gewaehlt' : '');
      html += '<li><button type="button" class="' + klassen + '" data-tag="' + t + '"><b>' + t + '</b><span>' +
        (n ? n + ' Lose' : 'offen') + '</span></button></li>';
    }
    tageListe.innerHTML = html;
  }

  // Besuche (nur mit Server)

  var statistik = { tage: {}, heute: null };
  var zeitraum = 30;

  function datumListe(bis, anzahl) {
    var liste = [], d = new Date(bis + 'T12:00:00');
    for (var i = anzahl - 1; i >= 0; i--) {
      var x = new Date(d); x.setDate(d.getDate() - i);
      liste.push(x.getFullYear() + '-' + zweistellig(x.getMonth() + 1) + '-' + zweistellig(x.getDate()));
    }
    return liste;
  }
  function kurzDatum(iso) { return iso.slice(8, 10) + '.' + iso.slice(5, 7) + '.'; }
  function zahl(n) { return n.toLocaleString('de-DE'); }

  function zeichneStatistik() {
    var tage = datumListe(statistik.heute, zeitraum);
    var werte = tage.map(function (t) {
      var w = statistik.tage[t] || {};
      return { tag: t, aufrufe: w.aufrufe || 0, besucher: w.besucher || 0, suchen: w.suchen || 0, treffer: w.treffer || 0 };
    });
    var summe = function (k) { return werte.reduce(function (a, w) { return a + w[k]; }, 0); };
    $('kennzahlen').innerHTML = [['Aufrufe', 'aufrufe'], ['Besucher', 'besucher'], ['Losnummer-Suchen', 'suchen'], ['Treffer', 'treffer']]
      .map(function (k) { return '<div><dt>' + k[0] + '</dt><dd>' + zahl(summe(k[1])) + '</dd></div>'; }).join('');

    var max = Math.max.apply(null, werte.map(function (w) { return w.aufrufe; }));
    var spitze = werte.filter(function (w) { return w.aufrufe === max; })[0];
    $('diagramm-spitze').textContent = max ? 'Aufrufe pro Tag · höchster Wert ' + zahl(max) + ' am ' + kurzDatum(spitze.tag) : 'Aufrufe pro Tag · noch keine Aufrufe in diesem Zeitraum';
    $('diagramm-flaeche').innerHTML = werte.map(function (w, i) {
      var h = max ? Math.max(w.aufrufe ? 2 : 0, Math.round(w.aufrufe / max * 100)) : 0;
      return '<div class="v-saeule' + (w.aufrufe ? '' : ' v-saeule--leer') + '" data-i="' + i + '"><span style="height:' + h + '%"></span></div>';
    }).join('');
    var mitte = werte[Math.floor(werte.length / 2)];
    $('diagramm-achse').innerHTML = '<span>' + kurzDatum(werte[0].tag) + '</span><span>' + kurzDatum(mitte.tag) + '</span><span>' + kurzDatum(werte[werte.length - 1].tag) + '</span>';
    $('tabelle').innerHTML = werte.slice().reverse().map(function (w) {
      return '<tr><td>' + kurzDatum(w.tag) + '</td><td>' + w.aufrufe + '</td><td>' + w.besucher + '</td><td>' + w.suchen + '</td><td>' + w.treffer + '</td></tr>';
    }).join('');

    var flaeche = $('diagramm-flaeche'), tipp = $('diagramm-tipp');
    flaeche.onmousemove = function (e) {
      var s = e.target.closest('.v-saeule');
      if (!s) { tipp.hidden = true; return; }
      var w = werte[+s.dataset.i];
      var r = s.getBoundingClientRect(), r0 = $('diagramm').getBoundingClientRect();
      tipp.innerHTML = '<strong>' + kurzDatum(w.tag) + '</strong> ' + w.aufrufe + ' Aufrufe, ' + w.besucher + ' Besucher';
      tipp.style.left = Math.min(Math.max(r.left - r0.left + r.width / 2, 90), r0.width - 90) + 'px';
      tipp.hidden = false;
    };
    flaeche.onmouseleave = function () { tipp.hidden = true; };
    window.onresize = function () { tipp.hidden = true; };
  }

  function ladeStatistik() {
    return api('statistik').then(function (j) {
      statistik = { tage: j.tage || {}, heute: j.heute };
      zeichneStatistik();
    }).catch(function () {
      $('statistik-hinweis').textContent = 'Statistik konnte nicht geladen werden.';
    });
  }

  document.querySelector('.v-zeitraum').addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b || !statistik.heute) return;
    zeitraum = +b.dataset.tage;
    this.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
    zeichneStatistik();
  });

  // Start: Server vorhanden?

  function starteDemo() {
    modus = 'demo';
    try { eingetragen = JSON.parse(localStorage.getItem(SPEICHER) || '{}'); } catch (e) { eingetragen = {}; }
    $('modus-hinweis').textContent = 'Demo der Verwaltung · Einträge werden nur in diesem Browser gespeichert';
    $('statistik-inhalt').hidden = true;
    document.querySelector('.v-zeitraum').hidden = true;
    $('statistik-hinweis').textContent = 'Die Besucherzahlen erscheinen hier, sobald die Seite auf dem IONOS-Webspace läuft. Gezählt wird dann ohne Cookies und ohne Google.';
    zeige('bereich');
    ladeTag();
  }

  var eingabeBehalten = false; // nach abgelaufener Sitzung die getippten Nummern nicht überschreiben

  function starteBereich(name) {
    $('konto').hidden = false;
    $('konto-name').textContent = name;
    $('uebernehmen').hidden = false;
    return api('zahlen').then(function (j) {
      eingetragen = j.zahlen || {};
      zeige('bereich');
      ladeStatistik();
      if (eingabeBehalten) {
        eingabeBehalten = false;
        meldung.textContent = 'Wieder angemeldet. Bitte erneut auf Veröffentlichen tippen.';
        zeichneUeberblick();
      } else {
        ladeTag();
      }
    });
  }

  api('status').then(function (s) {
    modus = 'server';
    schluessel = s.schluessel;
    $('modus-hinweis').textContent = 'Verwaltung · Änderungen sind sofort für alle sichtbar';
    if (s.angemeldet) return starteBereich(s.benutzer);
    zeige('anmelden');
    $('benutzer').focus();
  }).catch(starteDemo);

  // Anmelden und Abmelden

  $('anmelde-formular').addEventListener('submit', function (e) {
    e.preventDefault();
    var knopf = e.target.querySelector('button');
    var hinweis = $('anmelde-meldung');
    hinweis.textContent = '';
    knopf.disabled = true;
    api('anmelden', { benutzer: $('benutzer').value, passwort: $('passwort').value })
      .then(function (s) {
        schluessel = s.schluessel;
        $('passwort').value = '';
        return starteBereich(s.benutzer);
      })
      .catch(function (f) { hinweis.textContent = f.message || 'Anmeldung nicht möglich.'; })
      .then(function () { knopf.disabled = false; });
  });

  $('abmelden').addEventListener('click', function () {
    api('abmelden', { schluessel: schluessel }).catch(function () {}).then(function () { location.reload(); });
  });

  // Eintragen

  tageListe.addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    tagFeld.value = b.dataset.tag;
    ladeTag();
    loseFeld.focus();
  });
  jahrFeld.addEventListener('change', ladeTag);
  tagFeld.addEventListener('change', ladeTag);
  loseFeld.addEventListener('input', zeigeVorschau);

  $('uebernehmen').addEventListener('click', function () {
    var jahr = jahrFeld.value, tag = tagFeld.value;
    meldung.textContent = 'Liste wird geladen …';
    api('liste&jahr=' + encodeURIComponent(jahr) + '&tag=' + encodeURIComponent(tag)).then(function (j) {
      if (jahr !== jahrFeld.value || tag !== tagFeld.value) return;
      var eintraege = j.eintraege || [];
      if (!eintraege.length) {
        meldung.textContent = j.ohne_liste ? 'Für dieses Jahr gibt es keine Ziehungsliste.' : 'Für diesen Tag steht nichts in der Ziehungsliste.';
        return;
      }
      ziehung = listeAlsObjekt(eintraege);
      loseFeld.value = eintraege.map(function (e) { return e.los; }).join('\n');
      zeigeVorschau();
      meldung.textContent = eintraege.length + (eintraege.length === 1 ? ' Nummer' : ' Nummern') +
        ' aus der Liste übernommen. Bitte mit der Ziehung vergleichen und veröffentlichen.';
    }).catch(function (f) {
      meldung.textContent = 'Nicht übernommen: ' + (f.message || 'Verbindung prüfen.');
    });
  });

  function speichere() {
    var nummern = zerlege(loseFeld.value);
    var jahr = jahrFeld.value, tag = tagFeld.value;
    var text = nummern.length
      ? nummern.length + ' Losnummern für den ' + zweistellig(+tag) + '.12.' + jahr.slice(2) + ' veröffentlicht.'
      : 'Tag geleert.';

    if (modus === 'demo') {
      eingetragen[jahr] = eingetragen[jahr] || {};
      eingetragen[jahr][tag] = nummern;
      try { localStorage.setItem(SPEICHER, JSON.stringify(eingetragen)); meldung.textContent = text; }
      catch (e) { meldung.textContent = 'Speichern nicht möglich (privates Fenster?).'; }
      zeichneUeberblick();
      return;
    }

    meldung.textContent = 'Wird gespeichert …';
    api('speichern', { schluessel: schluessel, jahr: +jahr, tag: +tag, lose: nummern })
      .then(function (j) {
        eingetragen = j.zahlen || {};
        meldung.textContent = text;
        if (j.unbekannt && j.unbekannt.length) {
          meldung.textContent += ' Achtung: ' + j.unbekannt.length + (j.unbekannt.length === 1 ? ' Nummer steht' : ' Nummern stehen') +
            ' nicht in der Ziehungsliste, für sie wird kein Preis angezeigt.';
        }
        zeichneUeberblick();
      })
      .catch(function (f) {
        if (f.status === 401 || f.status === 403) {
          eingabeBehalten = true;
          $('anmelde-meldung').textContent = 'Sitzung abgelaufen. Bitte neu anmelden, die Eingabe bleibt erhalten.';
          api('status').then(function (s) { schluessel = s.schluessel; }).catch(function () {});
          zeige('anmelden');
          $('benutzer').focus();
        } else {
          meldung.textContent = 'Nicht gespeichert: ' + (f.message || 'Verbindung prüfen.');
        }
      });
  }

  $('formular').addEventListener('submit', function (e) { e.preventDefault(); speichere(); });
  $('loeschen').addEventListener('click', function () {
    if (!loseFeld.value.trim() || confirm('Alle Losnummern für diesen Tag entfernen?')) {
      loseFeld.value = '';
      zeigeVorschau();
      speichere();
    }
  });
})();
