// Rotary Adventskalender Kulmbach · Gestaltungsvorschlag HWA
(function () {
  'use strict';

  var SPEICHER = 'rk-gewinnzahlen';
  var bewegungAus = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Gewinnzahlen: feste Daten (Vorjahr) plus eingetragene Zahlen.
  // Mit Server (api.php) kommen die Einträge von dort, sonst aus der Demo-Verwaltung im Browser.
  function zusammenfuehren(basis, eigen) {
    var daten = JSON.parse(JSON.stringify(basis || {}));
    Object.keys(eigen || {}).forEach(function (jahr) {
      daten[jahr] = daten[jahr] || {};
      Object.keys(eigen[jahr]).forEach(function (tag) { daten[jahr][tag] = eigen[jahr][tag]; });
    });
    return daten;
  }

  function demoDaten() {
    try { return JSON.parse(localStorage.getItem(SPEICHER) || '{}'); } catch (e) { return {}; }
  }

  function ladeDaten(fertig) {
    var abbruch = window.AbortController ? new AbortController() : null;
    var zeit = setTimeout(function () { if (abbruch) abbruch.abort(); }, 5000);
    fetch('api.php?aktion=zahlen', { cache: 'no-store', signal: abbruch && abbruch.signal })
      .then(function (r) {
        if (!r.ok || (r.headers.get('content-type') || '').indexOf('application/json') !== 0) throw new Error('kein Server');
        return r.json();
      })
      .then(function (j) { preise = j.preise || {}; fertig(zusammenfuehren(window.GEWINNZAHLEN, j.zahlen || {})); })
      .catch(function () { preise = {}; fertig(zusammenfuehren(window.GEWINNZAHLEN, demoDaten())); })
      .then(function () { clearTimeout(zeit); });
  }

  function anzahl(jahrDaten) {
    return Object.keys(jahrDaten || {}).filter(function (t) { return (jahrDaten[t] || []).length; }).length;
  }

  function zweistellig(n) { return (n < 10 ? '0' : '') + n; }

  // Texte aus den Preisdaten nie unbehandelt in HTML einsetzen
  function esc(t) {
    return String(t).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // Betrag und € nie trennen
  function preisText(t) { return esc(t).replace(/(\d) €/g, '$1\u00a0€'); }

  // Preis einer veröffentlichten Losnummer im laufenden Jahr, sonst null
  function preisVon(tag, nr) {
    var e = ((preise[aktuellesJahr] || {})[tag] || {})[nr];
    return e && e.preis ? e : null;
  }

  // Satz zum heutigen Türchen (nur 1.–24.12. des laufenden Jahres)
  function heuteHinweis(jahrDaten) {
    var d = new Date();
    if (String(d.getFullYear()) !== aktuellesJahr || d.getMonth() !== 11 || d.getDate() > 24) return '';
    var datum = zweistellig(d.getDate()) + '.12.';
    if ((jahrDaten[d.getDate()] || []).length) return 'Die Gewinnzahlen von heute (' + datum + ') sind da. ';
    return d.getHours() >= 10
      ? 'Die Gewinnzahlen von heute (' + datum + ') folgen in Kürze. '
      : 'Die Gewinnzahlen von heute (' + datum + ') erscheinen zwischen 07.30 und 10.00 Uhr. ';
  }

  // Tag, an dem eine Losnummer im laufenden Jahr gewonnen hat, sonst null
  function gewinnTag(nr) {
    var jd = daten[aktuellesJahr] || {}, tag = null;
    Object.keys(jd).some(function (t) {
      if ((jd[t] || []).indexOf(nr) > -1) { tag = Number(t); return true; }
      return false;
    });
    return tag;
  }

  // Türchen
  var liste = document.getElementById('tuerchen');
  var status = document.getElementById('gewinn-status');
  var reiter = Array.prototype.slice.call(document.querySelectorAll('.jahre__knopf'));
  var daten = zusammenfuehren(window.GEWINNZAHLEN, {});
  var preise = {}; // veröffentlichte Preise: Jahr -> Tag -> Losnummer -> {preis, sponsor}
  var heute = new Date();
  var aktuellesJahr = '2026';
  // Immer mit dem laufenden Jahr starten; Gewinne zählen nur für dieses Jahr
  var gewaehlt = aktuellesJahr;
  var treffer = []; // Losnummern, die im Raster hervorgehoben werden
  var fluegelBeobachter = null;

  function zeichne(jahr) {
    gewaehlt = jahr;
    reiter.forEach(function (r) { r.setAttribute('aria-pressed', String(r.dataset.jahr === jahr)); });

    var jahrDaten = daten[jahr] || {};
    var kurz = jahr.slice(2);
    var offenAnzahl = anzahl(jahrDaten);
    if (jahr === aktuellesJahr && !offenAnzahl) {
      status.textContent = 'Die Gewinnzahlen 2026 erscheinen ab dem 01.12.26.';
    } else if (jahr === aktuellesJahr) {
      status.textContent = heuteHinweis(jahrDaten) + offenAnzahl + ' von 24 Türchen geöffnet.';
      var heuteTag = heute.getDate();
      if (String(heute.getFullYear()) === aktuellesJahr && heute.getMonth() === 11 && (jahrDaten[heuteTag] || []).length) {
        var sprung = document.createElement('a');
        sprung.href = '#tuer-' + heuteTag;
        sprung.className = 'gewinn__sprung';
        sprung.textContent = 'Zu den Zahlen von heute';
        status.appendChild(document.createTextNode(' '));
        status.appendChild(sprung);
      }
    } else {
      status.textContent = 'Gewinnzahlen der Verlosung ' + jahr + ' (Vorjahr). Sie gelten nicht für den Kalender ' + aktuellesJahr + '.';
    }

    var html = '';
    for (var tag = 1; tag <= 24; tag++) {
      var lose = jahrDaten[tag] || [];
      var datum = zweistellig(tag) + '.12.' + kurz;
      var istHeute = jahr === String(heute.getFullYear()) && heute.getMonth() === 11 && heute.getDate() === tag;
      if (lose.length) {
        html += '<li class="tuer" id="tuer-' + tag + '" data-tag="' + tag + '">' +
          '<div class="tuer__kopf"><span class="tuer__tag">' + tag + '</span><span class="tuer__datum">' + datum + '</span></div>' +
          '<ul class="tuer__lose" aria-label="Gewinnzahlen vom ' + datum + '">' +
          lose.map(function (n) {
            return '<li' + (jahr === aktuellesJahr && treffer.indexOf(n) > -1 ? ' class="ist-treffer"' : '') + '>' + n + '</li>';
          }).join('') +
          '</ul>' + (jahr === aktuellesJahr ? preiseListe(tag, lose) : '') + '</li>';
      } else {
        // Geschlossenes Türchen: Ausschnitt vom Kalendermotiv, Text bleibt für Screenreader darunter
        var deckel = jahr === aktuellesJahr
          ? '<span class="tuer__deckel" aria-hidden="true" data-tag="' + tag + '">' +
            '<span class="tuer__schild">' + (istHeute ? (heute.getHours() >= 10 ? 'Heute, folgt in Kürze' : 'Heute ab 07.30 Uhr') : zweistellig(tag) + '.12.') + '</span></span>'
          : '';
        html += '<li class="tuer tuer--zu' + (istHeute ? ' tuer--heute' : '') + (deckel ? ' tuer--deckel' : '') + '" data-tag="' + tag + '">' +
          '<div class="tuer__kopf"><span class="tuer__tag">' + tag + '</span><span class="tuer__datum">' + datum + '</span></div>' +
          '<p class="tuer__zu">' + (istHeute ? 'Heute zwischen 07.30 und 10.00 Uhr' : 'Noch nicht gezogen') + '</p>' + deckel + '</li>';
      }
    }
    liste.innerHTML = html;
    if (treffer.length) markiereTreffer();
    deckelZeichnen();
    fluegel();
  }

  var HOTLINE = '<span class="gewinn-kontakt">Wo Sie Ihren Preis abholen können, erfahren Sie unter der Hotline:</span>' +
    '<a class="knopf knopf--gold anruf" href="tel:+49922195730">' +
    '<svg class="anruf__symbol" viewBox="0 0 24 24" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/></svg>' +
    '<span class="nur-vorlesen">Anrufen: </span>09221\u00a0/\u00a095730</a>';

  // Karte mit Preis und Sponsor, leer solange kein Preis veröffentlicht ist
  function gewinnKarte(tag, nr) {
    var e = preisVon(tag, nr);
    return e ? ' <span class="gewinn-karte" data-los="' + esc(nr) + '"><span class="gewinn-karte__preis">' + preisText(e.preis) + '</span>' +
      (e.sponsor ? '<span class="gewinn-karte__sponsor">von ' + esc(e.sponsor) + '</span>' : '') + '</span>' : '';
  }

  function gewinnMeldung(nummern, anfang) {
    return '<span class="gewinn-meldung' + (nummern.length > 1 ? ' gewinn-meldung--mehrere' : '') + '"><strong>Gewonnen!</strong> ' +
      nummern.map(function (nr) {
        var tag = gewinnTag(nr);
        return '<span class="gewinn-text">' + anfang + nr + ' ist unter den Gewinnzahlen vom ' +
          zweistellig(tag) + '.12.' + aktuellesJahr.slice(2) + '.</span>' + gewinnKarte(tag, nr);
      }).join(' ') + '<span class="gewinn-hotline">' + HOTLINE + '</span></span>';
  }

  // Aufklappbare Preisliste unter den Gewinnzahlen, nur wenn für den Tag Preise veröffentlicht sind
  function preiseListe(tag, lose) {
    var zeilen = lose.filter(function (n) { return preisVon(tag, n); }).sort(function (a, b) {
      return (preisVon(tag, a).nr || 0) - (preisVon(tag, b).nr || 0);
    }).map(function (n) {
      var e = preisVon(tag, n);
      return '<li' + (treffer.indexOf(n) > -1 ? ' class="ist-treffer"' : '') + '><span class="tuer__preis-los">' +
        (e.nr ? '<span class="tuer__preis-nr"><span class="nur-vorlesen">Preis </span>' + esc(e.nr) + '</span> ' : '') + esc(n) + '</span>' +
        '<span class="tuer__preis-text">' + preisText(e.preis) + '</span>' +
        (e.sponsor ? '<span class="tuer__preis-sponsor">' + esc(e.sponsor) + '</span>' : '') + '</li>';
    });
    return zeilen.length ? '<details class="tuer__preise"><summary><span class="wenn-zu">Preise ansehen</span><span class="wenn-auf">Preise schließen</span></summary><ul>' + zeilen.join('') +
      '</ul><button class="tuer__preise-zu" type="button">Preise schließen</button></details>' : '';
  }

  // Immer höchstens eine Preisliste offen (null schließt alle)
  function oeffnePreise(d) {
    liste.querySelectorAll('.tuer__preise[open]').forEach(function (x) { if (x !== d) x.open = false; });
    if (d) d.open = true;
  }

  // Der angetippte Punkt bleibt an seiner Stelle, auch wenn weiter oben eine Liste zuklappt
  function ohneSprung(punkt, aenderung) {
    var wurzel = document.documentElement;
    wurzel.style.overflowAnchor = 'none'; // sonst gleicht der Browser zusätzlich aus
    var vorher = punkt.getBoundingClientRect().top;
    aenderung();
    window.scrollBy({ top: punkt.getBoundingClientRect().top - vorher, behavior: 'instant' });
    requestAnimationFrame(function () {
      requestAnimationFrame(function () { wurzel.style.overflowAnchor = ''; });
    });
  }

  liste.addEventListener('click', function (e) {
    var zu = e.target.closest('.tuer__preise-zu');
    var kopf = e.target.closest('.tuer__preise > summary');
    if (!zu && !kopf) return;
    e.preventDefault();
    var d = (zu || kopf).parentNode;
    if (kopf) {
      ohneSprung(kopf, function () { oeffnePreise(d.open ? null : d); });
      return;
    }
    oeffnePreise(null);
    var tuer = d.closest('.tuer');
    if (tuer.getBoundingClientRect().top < 90) tuer.scrollIntoView({ block: 'start', behavior: 'instant' });
    d.querySelector('summary').focus({ preventScroll: true });
  });

  // „Zu den Zahlen von heute“ klappt die Preise gleich mit auf, danach springt der Link wie gewohnt
  status.addEventListener('click', function (e) {
    var a = e.target.closest('.gewinn__sprung');
    var d = a && liste.querySelector(a.getAttribute('href') + ' .tuer__preise');
    if (d) oeffnePreise(d);
  });

  // toggle steigt nicht auf, deshalb in der Fangphase (auch wenn die Seitensuche des Browsers eine Liste öffnet)
  liste.addEventListener('toggle', function (e) {
    if (e.target.open) oeffnePreise(e.target);
    deckelZeichnen();
  }, true);

  function deckelZeichnen() {
    liste.querySelectorAll('.tuer__deckel').forEach(function (d) { motivAusschnitt(d, Number(d.dataset.tag)); });
  }

  var groesseZeit = null;
  window.addEventListener('resize', function () {
    clearTimeout(groesseZeit);
    groesseZeit = setTimeout(deckelZeichnen, 150);
  });

  // Lage der 24 Türchen auf dem Kalendermotiv 2026 (x, y, Kantenlänge in Pixeln bei 1268 × 896),
  // ermittelt aus den Stanzlinien der Druckvorlage
  var MOTIV = { breite: 1268, hoehe: 896, bild: 'bilder/kalender-2026-900.webp' };
  var TUEREN = {
    1: [1100, 730, 135], 2: [898, 137, 135], 3: [472, 450, 135], 4: [64, 694, 135],
    5: [1098, 410, 135], 6: [192, 214, 135], 7: [660, 700, 135], 8: [692, 244, 135],
    9: [1104, 67, 135], 10: [426, 676, 135], 11: [832, 530, 135], 12: [22, 294, 135],
    13: [1084, 247, 135], 14: [272, 50, 135], 15: [250, 732, 135], 16: [665, 446, 135],
    17: [877, 330, 135], 18: [1014, 570, 135], 19: [477, 76, 135], 20: [26, 502, 135],
    21: [411, 250, 135], 22: [856, 732, 135], 23: [721, 59, 135], 24: [214, 422, 204]
  };

  // Türflügel zeigt den Ausschnitt des echten Kalendertürchens
  function motivAusschnitt(fluegelEl, tag, bild) {
    var t = TUEREN[tag];
    if (!t) return;
    var b = fluegelEl.offsetWidth, h = fluegelEl.offsetHeight;
    // leicht nach innen versetzt, damit die Stanzlinien nicht mit ins Bild kommen
    t = [t[0] + t[2] * 0.06, t[1] + t[2] * 0.06, t[2] * 0.88];
    var massstab = Math.max(b, h) / t[2];
    fluegelEl.style.backgroundImage = 'url(' + (bild || MOTIV.bild) + ')';
    fluegelEl.style.backgroundSize = Math.round(MOTIV.breite * massstab) + 'px auto';
    fluegelEl.style.backgroundPosition =
      Math.round(-t[0] * massstab - (t[2] * massstab - b) / 2) + 'px ' +
      Math.round(-t[1] * massstab - (t[2] * massstab - h) / 2) + 'px';
  }

  // Ein Türflügel je geöffnetem Tag, der beim ersten Sichtkontakt aufschwingt
  function fluegel() {
    if (fluegelBeobachter) fluegelBeobachter.disconnect();
    if (bewegungAus || !('IntersectionObserver' in window)) return;
    var tueren = liste.querySelectorAll('.tuer:not(.tuer--zu)');
    var jahrIstMotiv = gewaehlt === aktuellesJahr;
    tueren.forEach(function (t) {
      var f = document.createElement('span');
      f.className = 'tuer__fluegel';
      f.setAttribute('aria-hidden', 'true');
      t.appendChild(f);
      if (jahrIstMotiv) motivAusschnitt(f, Number(t.dataset.tag));
      else f.textContent = t.dataset.tag;
    });
    fluegelBeobachter = new IntersectionObserver(function (eintraege) {
      var verzoegerung = 0;
      eintraege.forEach(function (e) {
        if (!e.isIntersecting) return;
        var t = e.target;
        fluegelBeobachter.unobserve(t);
        var fl = t.querySelector('.tuer__fluegel');
        if (fl && jahrIstMotiv) motivAusschnitt(fl, Number(t.dataset.tag));
        setTimeout(function () { t.classList.add('ist-offen'); }, verzoegerung);
        verzoegerung += 70;
      });
    }, { threshold: 0.35 });
    tueren.forEach(function (t) { fluegelBeobachter.observe(t); });
  }

  function markiereTreffer() {
    liste.querySelectorAll('.tuer').forEach(function (t) {
      var hat = !!t.querySelector('.tuer__lose li.ist-treffer');
      t.classList.toggle('ist-treffer', hat);
    });
  }

  reiter.forEach(function (r) {
    r.addEventListener('click', function () { zeichne(r.dataset.jahr); });
  });

  // Losnummer prüfen
  var suche = document.getElementById('suche');
  var feld = document.getElementById('losnummer');
  var ergebnis = document.getElementById('suche-ergebnis');

  feld.addEventListener('input', function () {
    feld.value = feld.value.replace(/\D/g, '');
  });

  suche.addEventListener('submit', function (e) {
    e.preventDefault();
    var nr = feld.value.trim();
    var jd = daten[aktuellesJahr] || {};
    if (nr.length >= 4 && window.rkZaehlen) window.rkZaehlen('suche');
    ergebnis.classList.remove('ist-treffer', 'ist-neu');
    treffer = gemerkteGewinne();
    if (nr.length >= 4 && merkenFeld.checked) { merke(nr); zeigeGemerkte(); }

    if (nr.length < 4) {
      ergebnis.textContent = 'Bitte geben Sie die Los-Nummer von der Vorderseite Ihres Kalenders ein.';
      zeichne(aktuellesJahr);
      return;
    }
    if (!anzahl(jd)) {
      ergebnis.textContent = 'Die Gewinnzahlen 2026 erscheinen ab dem 01.12.26, täglich zwischen 07.30 und 10.00 Uhr.';
      zeichne(aktuellesJahr);
      return;
    }

    // Nur die Gewinnzahlen des laufenden Jahres zählen
    var tag = gewinnTag(nr);

    if (!tag) {
      ergebnis.textContent = 'Die Losnummer ' + nr + ' ist bisher nicht unter den Gewinnzahlen 2026. Alle Zahlen sind ohne Gewähr!';
      zeichne(aktuellesJahr);
      return;
    }

    if (treffer.indexOf(nr) < 0) treffer.push(nr);
    if (window.rkZaehlen) window.rkZaehlen('treffer');
    var gewinn = preisVon(tag, nr);
    feld.blur(); // Handytastatur schließen, sie würde die Meldung verdecken
    ergebnis.innerHTML = gewinnMeldung([nr], 'Die Losnummer ');
    zeichne(aktuellesJahr);
    var tuer = liste.querySelector('.tuer[data-tag="' + tag + '"]');
    if (!tuer) return;
    tuer.classList.add('ist-offen');
    var preisListe = tuer.querySelector('.tuer__preise');
    if (gewinn && preisListe) oeffnePreise(preisListe);
    // Ergebnis einblenden (Neustart der Animation auch bei erneuter Suche)
    void ergebnis.offsetWidth;
    ergebnis.classList.add('ist-treffer', 'ist-neu');
    if (bewegungAus) return;
    // Erst an der Meldung feiern, dann zum Türchen, das sich kurz hebt
    var meldungSichtbar = ergebnis.getBoundingClientRect();
    if (meldungSichtbar.top < 0 || meldungSichtbar.bottom > window.innerHeight) ergebnis.scrollIntoView({ block: 'center' });
    if (gewinn) feiere(ergebnis.querySelector('.gewinn-karte'), tag, false); else goldregen(ergebnis);
    setTimeout(function () {
      var r = tuer.getBoundingClientRect();
      if (r.top >= 80 && r.bottom <= window.innerHeight) { heben(tuer); return; }
      if (gewinn) return; // Gewinnkarte und Anruf-Knopf stehen lassen, nicht wegscrollen
      tuer.scrollIntoView({ behavior: 'smooth', block: 'center' });
      warteAufRuhe(function () { heben(tuer); });
    }, 1300);
  });

  // Wartet, bis das sanfte Scrollen zur Ruhe gekommen ist
  function warteAufRuhe(fertig) {
    var letzte = window.scrollY, ruhig = 0, erledigt = false;
    function einmal() { if (!erledigt) { erledigt = true; fertig(); } }
    setTimeout(einmal, 1200);
    (function pruefe() {
      if (erledigt) return;
      ruhig = window.scrollY === letzte ? ruhig + 1 : 0;
      letzte = window.scrollY;
      if (ruhig > 6) einmal(); else requestAnimationFrame(pruefe);
    })();
  }

  // Das Türchen im Raster hebt sich kurz
  function heben(tuer) {
    tuer.classList.remove('ist-gewinn');
    void tuer.offsetWidth;
    tuer.classList.add('ist-gewinn');
  }

  // Gewinn: Das echte Kalendertürchen des Tages wackelt, schwingt auf und gibt den Preis frei
  var GROSS = 'bilder/kalender-2026.webp';
  var KURVE = 'cubic-bezier(.22, .61, .21, 1)';

  function feiere(karte, tag, wennSichtbar) {
    if (bewegungAus || !karte || !karte.animate || karte.querySelector('.gewinn-tuer')) return;
    var tuer = document.createElement('span');
    tuer.className = 'gewinn-tuer';
    tuer.setAttribute('aria-hidden', 'true');
    tuer.innerHTML = '<span class="gewinn-tuer__vorn"></span><span class="gewinn-tuer__hinten">' + tag + '</span>';
    var licht = document.createElement('span');
    licht.className = 'gewinn-licht';
    licht.setAttribute('aria-hidden', 'true');
    licht.innerHTML = '<span></span>';
    karte.appendChild(licht);
    karte.appendChild(tuer);
    motivAusschnitt(tuer.firstChild, tag);

    var los = false;
    function start() {
      if (los || !karte.isConnected) return;
      los = true;
      ablauf(karte, tuer, licht);
    }
    // Kurz auf das scharfe Motiv warten, bei langsamem Netz reicht das kleine
    function laden() {
      var bild = new Image();
      bild.onload = function () {
        if (!los) motivAusschnitt(tuer.firstChild, tag, GROSS);
        start();
      };
      bild.onerror = start;
      bild.src = GROSS;
      setTimeout(start, 700);
    }
    if (!wennSichtbar || !('IntersectionObserver' in window)) { laden(); return; }
    // Gemerkte Gewinne liegen oft unterhalb des Bildschirms: Türchen bleibt zu, bis es zu sehen ist
    var io = new IntersectionObserver(function (e) {
      if (!e.some(function (x) { return x.isIntersecting; })) return;
      io.disconnect();
      laden();
    }, { threshold: .35 });
    io.observe(karte);
  }

  function ablauf(karte, tuer, licht) {
    function dreh(grad) { return 'perspective(900px) rotateY(' + grad + 'deg)'; }
    var preis = karte.querySelector('.gewinn-karte__preis');
    var sponsor = karte.querySelector('.gewinn-karte__sponsor');
    tuer.animate([
      { transform: dreh(0) }, { transform: dreh(-10), offset: .25 }, { transform: dreh(0), offset: .45 },
      { transform: dreh(-16), offset: .75 }, { transform: dreh(-6) }
    ], { duration: 800, delay: 250, easing: 'ease-in-out', fill: 'both' });
    licht.animate([{ opacity: 0 }, { opacity: 1, offset: .25 }, { opacity: 1, offset: .7 }, { opacity: 0 }],
      { duration: 2800, delay: 900, fill: 'both' });
    licht.firstChild.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(70deg)' }], { duration: 2800, delay: 900, easing: 'ease-out', fill: 'both' });
    var auf = tuer.animate([
      { transform: dreh(-6), opacity: 1, easing: 'ease-in' }, { transform: dreh(-90), opacity: 1, offset: .3, easing: 'ease-out' },
      { transform: dreh(-132), opacity: 1, offset: .55 },
      { transform: dreh(-114), opacity: 1, offset: .78 }, { transform: dreh(-118), opacity: 0 }
    ], { duration: 1900, delay: 1050, fill: 'forwards' });
    // Ab 90 Grad ist die weiße Rückseite zu sehen (Safari blendet Rückseiten sonst falsch ein)
    tuer.lastChild.animate([
      { opacity: 0 }, { opacity: 0, offset: .3 }, { opacity: 1, offset: .3 }, { opacity: 1 }
    ], { duration: 1900, delay: 1050, fill: 'both' });
    preis.animate([
      { opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'scale(1.1)', offset: .6 }, { opacity: 1, transform: 'none' }
    ], { duration: 750, delay: 1500, easing: KURVE, fill: 'backwards' });
    if (sponsor) sponsor.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 500, delay: 1950, easing: KURVE, fill: 'backwards' });
    setTimeout(function () { if (karte.isConnected) goldregen(karte); }, 1500);
    auf.onfinish = function () { tuer.remove(); };
    setTimeout(function () { tuer.remove(); licht.remove(); }, 4200); // falls das Gerät Animationen aussetzt
  }

  // Goldflitter auf einer Zeichenfläche über der Seite, danach wird sie entfernt
  function goldregen(ziel) {
    if (bewegungAus) return;
    var alt = document.querySelectorAll('.goldregen');
    if (alt.length > 1) alt[0].remove();
    var flaeche = document.createElement('canvas');
    var stift = flaeche.getContext && flaeche.getContext('2d');
    if (!stift) return;
    var b = window.innerWidth, h = window.innerHeight, dichte = Math.min(window.devicePixelRatio || 1, 2);
    flaeche.className = 'goldregen';
    flaeche.setAttribute('aria-hidden', 'true');
    flaeche.width = b * dichte; flaeche.height = h * dichte;
    document.body.appendChild(flaeche);
    stift.scale(dichte, dichte);
    var r = ziel.getBoundingClientRect();
    var farben = ['#F7A81B', '#FFE2A3', '#C98412', '#FFFFFF', '#F7A81B'];
    var teile = [], anzahlTeile = b < 700 ? 90 : 150;
    for (var i = 0; i < anzahlTeile; i++) {
      var winkel = -Math.PI / 2 + (Math.random() - .5) * 2.3;
      var tempo = 220 + Math.random() * Math.min(520, h * .75);
      teile.push({
        x: r.left + r.width * (.15 + Math.random() * .7), y: r.top + r.height * .5,
        vx: Math.cos(winkel) * tempo, vy: Math.sin(winkel) * tempo,
        g: 5 + Math.random() * 6, dreh: Math.random() * 6, dv: (Math.random() - .5) * 8,
        kipp: Math.random() * 6, kv: 4 + Math.random() * 8,
        farbe: farben[i % farben.length], stern: i % 5 === 0, leben: 2.2 + Math.random() * 1.3
      });
    }
    var zuletzt = 0, zeit = 0;
    function bild(t) {
      var dt = zuletzt ? Math.min((t - zuletzt) / 1000, .05) : .016;
      zuletzt = t; zeit += dt;
      stift.clearRect(0, 0, b, h);
      var lebt = false;
      teile.forEach(function (p) {
        if (zeit > p.leben) return;
        lebt = true;
        p.vx *= 1 - 1.3 * dt; p.vy = p.vy * (1 - 1.3 * dt) + 520 * dt;
        p.x += (p.vx + Math.sin(zeit * 3 + p.kipp) * 22) * dt; p.y += p.vy * dt;
        p.dreh += p.dv * dt; p.kipp += p.kv * dt;
        stift.save();
        stift.globalAlpha = Math.min(1, (p.leben - zeit) * 2);
        stift.fillStyle = p.farbe;
        stift.translate(p.x, p.y);
        stift.rotate(p.dreh);
        if (p.stern) {
          stift.beginPath();
          for (var k = 0; k < 8; k++) {
            var w = k * Math.PI / 4, l = k % 2 ? p.g * .28 : p.g * .95;
            stift.lineTo(Math.cos(w) * l, Math.sin(w) * l);
          }
          stift.fill();
        } else {
          stift.scale(1, Math.cos(p.kipp));
          stift.fillRect(-p.g / 2, -p.g / 3, p.g, p.g * .66);
        }
        stift.restore();
      });
      if (lebt && flaeche.isConnected) requestAnimationFrame(bild); else flaeche.remove();
    }
    requestAnimationFrame(bild);
    setTimeout(function () { flaeche.remove(); }, 6000);
  }

  // Gemerkte Lose: nur im Browser (localStorage), gelten nur für das laufende Jahr
  var MERKEN = 'rk-meine-lose';
  var merkenFeld = document.getElementById('merken');
  var meineBox = document.getElementById('meine-lose');
  var meineListe = document.getElementById('meine-liste');

  function gemerkt() {
    try {
      var g = JSON.parse(localStorage.getItem(MERKEN) || 'null');
      if (g && g.jahr === aktuellesJahr && Array.isArray(g.lose)) {
        return g.lose.filter(function (n) { return /^\d{4,8}$/.test(n); }).slice(0, 20);
      }
    } catch (e) {}
    return [];
  }

  function speichere(lose) {
    try {
      if (lose.length) localStorage.setItem(MERKEN, JSON.stringify({ jahr: aktuellesJahr, lose: lose }));
      else localStorage.removeItem(MERKEN);
    } catch (e) {}
  }

  function merke(nr) {
    var lose = gemerkt();
    if (lose.indexOf(nr) < 0) lose.push(nr);
    speichere(lose.slice(-20));
  }

  function gemerkteGewinne() {
    return gemerkt().filter(function (n) { return gewinnTag(n); });
  }

  function zeigeGemerkte() {
    var lose = gemerkt();
    meineBox.hidden = !lose.length;
    if (lose.length) merkenFeld.checked = true;
    var gezogen = anzahl(daten[aktuellesJahr]) > 0;
    meineListe.innerHTML = lose.map(function (n) {
      var tag = gewinnTag(n);
      var stand = tag
        ? '<span class="meine__stand meine__stand--gewonnen">Gewonnen am ' + zweistellig(tag) + '.12.!</span>'
        : '<span class="meine__stand">' + (gezogen ? 'Bisher kein Gewinn' : 'Ziehung ab 01.12.') + '</span>';
      return '<li><span class="meine__nr">' + n + '</span>' + stand +
        '<button class="meine__weg" type="button" data-nr="' + n + '" aria-label="Losnummer ' + n + ' entfernen">Entfernen</button></li>';
    }).join('');
  }

  meineListe.addEventListener('click', function (e) {
    var knopf = e.target.closest('.meine__weg');
    if (!knopf) return;
    speichere(gemerkt().filter(function (n) { return n !== knopf.dataset.nr; }));
    // Gewinnmeldung zu dieser Nummer nicht stehen lassen
    if (ergebnis.textContent.indexOf(knopf.dataset.nr) > -1) {
      ergebnis.classList.remove('ist-treffer', 'ist-neu');
      ergebnis.textContent = '';
    }
    treffer = gemerkteGewinne();
    zeigeGemerkte();
    if (!ergebnis.textContent) pruefeGemerkte(); // übrige Gewinne wieder zeigen
    zeichne(gewaehlt);
  });

  // Nach dem Laden: gemerkte Lose automatisch prüfen und Gewinne melden
  function pruefeGemerkte() {
    zeigeGemerkte();
    treffer = gemerkteGewinne();
    if (!treffer.length) return;
    ergebnis.classList.add('ist-treffer');
    ergebnis.innerHTML = gewinnMeldung(treffer, 'Ihre gemerkte Losnummer ');
    treffer.forEach(function (nr) {
      var karte = ergebnis.querySelector('.gewinn-karte[data-los="' + nr + '"]');
      if (karte) feiere(karte, gewinnTag(nr), true);
    });
  }

  zeichne(gewaehlt);
  zeigeGemerkte();
  ladeDaten(function (neu) {
    daten = neu;
    pruefeGemerkte();
    zeichne(gewaehlt);
  });
})();
