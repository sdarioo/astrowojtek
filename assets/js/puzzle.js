/* ==================================================
   KOSMICZNE PUZZLE (Canvas 2D)
   Puzzle z 12 elementów (siatka 4×3), których obrazkiem
   jest Astronomiczne Zdjęcie Dnia NASA (APOD).

   - Zdjęcia: kanał RSS NASA (bez klucza API, ostatnie 30 dni).
   - Po ułożeniu: opis zdjęcia przetłumaczony maszynowo
     na polski (MyMemory, bez klucza API). Gdy tłumaczenie
     się nie uda, pokazujemy oryginał po angielsku.
   - Tekst z zewnątrz wstawiamy tylko przez textContent.

   Sterowanie: przeciągnij element myszą lub palcem.
   Element wskakuje na miejsce, gdy upuścisz go blisko.
   ================================================== */
(function () {
  'use strict';

  var canvas = document.getElementById('pz-canvas');
  if (!canvas || !canvas.getContext) return;
  var ctx = canvas.getContext('2d');

  // Rozdzielczość logiczna; obraz skaluje się do strony.
  var W = 1152;
  var H = 648;
  var S = 1; // piksele canvasa / jednostki logiczne

  var FONT = '"Exo 2", "Segoe UI", system-ui, sans-serif';

  var KANAL = 'https://science.nasa.gov/feed/apod-basic/';
  var NS_APOD = 'https://science.nasa.gov/apod/';
  var TLUMACZ = 'https://api.mymemory.translated.net/get';
  var KLUCZ_KANAL = 'pz-kanal';
  var KLUCZ_REKORD = 'pz-rekord';
  var KLUCZ_TLUM = 'pz-tlum-';

  // Plansza: 4 kolumny × 3 rzędy, element 135×135.
  var KOLUMNY = 4;
  var RZEDY = 3;
  var BOK = 135;
  var MARGINES = Math.ceil(BOK * 0.3);   // miejsce na wypustki
  var PLANSZA = { x: 572, y: 150, w: KOLUMNY * BOK, h: RZEDY * BOK };
  var PRZYCIAGANIE = 28;                  // odległość „wskoczenia” na miejsce
  var JAKOSC = 2;                         // rozdzielczość elementów (×)

  // Elementy strony
  var ekran = document.getElementById('pz-ekran');
  var przyciskNowa = document.getElementById('pz-od-nowa');
  var przyciskPonow = document.getElementById('pz-ponow');
  var przyciskPelny = document.getElementById('pz-pelny-ekran');
  var galeria = document.getElementById('pz-galeria');
  var info = document.getElementById('pz-info');
  var infoTytul = document.getElementById('pz-tytul');
  var infoOryginal = document.getElementById('pz-oryginal');
  var infoData = document.getElementById('pz-data');
  var infoAutor = document.getElementById('pz-autor');
  var infoOpis = document.getElementById('pz-opis');
  var infoNotka = document.getElementById('pz-notka');
  var infoLink = document.getElementById('pz-link');

  // Stan gry
  var stan = 'ladowanie';      // ladowanie | blad | gra | wygrana
  var komunikatBledu = '';
  var zdjecia = [];            // lista z kanału
  var wybrane = null;          // aktualne zdjęcie
  var obraz = null;            // załadowany <img>
  var wycinek = null;          // {sx, sy, sw, sh} – środek zdjęcia 4:3
  var elementy = [];
  var kolejnosc = [];          // kolejność rysowania (ostatni = na wierzchu)
  var ciagniety = null;
  var chwyt = { dx: 0, dy: 0 };
  var start = 0;
  var koniec = 0;
  var rekord = 0;
  var nowyRekord = false;
  var numerLadowania = 0;

  try { rekord = parseInt(window.localStorage.getItem(KLUCZ_REKORD), 10) || 0; } catch (e) { rekord = 0; }

  // Gwiazdy w tle (stałe)
  var gwiazdy = [];
  for (var g = 0; g < 140; g++) {
    gwiazdy.push({ x: Math.random() * W, y: Math.random() * H, r: Math.random() * 1.2 + 0.3, a: Math.random() * 0.6 + 0.2 });
  }

  // ==================================================
  // POMOCNICZE
  // ==================================================

  function tekstZHtml(html) {
    if (!html) return '';
    var dok = new DOMParser().parseFromString(html, 'text/html');
    return (dok.body.textContent || '').replace(/\s+/g, ' ').trim();
  }

  function pole(item, nazwa) {
    var el = item.getElementsByTagNameNS(NS_APOD, nazwa)[0] || item.getElementsByTagName('apod:' + nazwa)[0];
    return el ? el.textContent : '';
  }

  function zwykle(item, nazwa) {
    var el = item.getElementsByTagName(nazwa)[0];
    return el ? el.textContent.trim() : '';
  }

  // Zmniejszona wersja zdjęcia z serwera NASA (pełne mają nawet kilka MB).
  function pomniejszone(url, szerokosc) {
    if (url.indexOf('/content/dam/') === -1) return url;
    return url.replace('/content/dam/', '/dynamicimage/assets/') + '?w=' + szerokosc;
  }

  function formatCzasu(sekundy) {
    var m = Math.floor(sekundy / 60);
    var s = Math.floor(sekundy % 60);
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  function formatDaty(data) {
    try {
      return data.toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' });
    } catch (e) {
      return data.toISOString().slice(0, 10);
    }
  }

  function tasuj(tab) {
    for (var i = tab.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = tab[i]; tab[i] = tab[j]; tab[j] = t;
    }
    return tab;
  }

  // ==================================================
  // KANAŁ NASA
  // ==================================================

  // Sam opis zdjęcia: bez „Explanation:” i bez dopisków po <br><br>
  // (np. „Tomorrow's picture: …”, „Watch: …”).
  function glownyOpis(html) {
    var czesci = html.split(/<br\s*\/?>\s*<br\s*\/?>/i);
    var tekst = tekstZHtml(czesci[0]) || tekstZHtml(html);
    return tekst.replace(/^Explanation:\s*/i, '');
  }

  function przetworzKanal(xml) {
    var dok = new DOMParser().parseFromString(xml, 'application/xml');
    var pozycje = dok.getElementsByTagName('item');
    var lista = [];
    for (var i = 0; i < pozycje.length; i++) {
      var item = pozycje[i];
      var hd = pole(item, 'hdurl').trim();
      if (!/\.(jpe?g|png)$/i.test(hd)) continue;   // np. dzień z filmem bez kadru
      var data = new Date(zwykle(item, 'pubDate'));
      if (isNaN(data.getTime())) continue;
      var autor = tekstZHtml(pole(item, 'copyright')) || tekstZHtml(pole(item, 'credit'));
      lista.push({
        tytul: zwykle(item, 'title'),
        data: data.toISOString().slice(0, 10),
        dataTekst: formatDaty(data),
        pelne: hd,
        obraz: pomniejszone(hd, 1200),
        miniatura: pomniejszone(hd, 240),
        opis: glownyOpis(pole(item, 'explanation')),
        autor: autor,
        link: zwykle(item, 'link')
      });
    }
    return lista;
  }

  function pobierzKanal() {
    try {
      var zapis = JSON.parse(window.sessionStorage.getItem(KLUCZ_KANAL) || 'null');
      if (zapis && zapis.lista && zapis.lista.length && Date.now() - zapis.czas < 3600 * 1000) {
        return Promise.resolve(zapis.lista);
      }
    } catch (e) { /* nic */ }

    return fetch(KANAL).then(function (odp) {
      if (!odp.ok) throw new Error('HTTP ' + odp.status);
      return odp.text();
    }).then(function (xml) {
      var lista = przetworzKanal(xml);
      if (!lista.length) throw new Error('Pusty kanał');
      try {
        window.sessionStorage.setItem(KLUCZ_KANAL, JSON.stringify({ czas: Date.now(), lista: lista }));
      } catch (e) { /* nic */ }
      return lista;
    });
  }

  function start_() {
    stan = 'ladowanie';
    przyciskPonow.hidden = true;
    pobierzKanal().then(function (lista) {
      zdjecia = lista;
      zbudujGalerie();
      wybierz(zdjecia[0]);
    }).catch(function () {
      pokazBlad('Nie udało się pobrać zdjęć z NASA. Sprawdź internet i spróbuj ponownie.');
    });
  }

  function pokazBlad(tekst) {
    stan = 'blad';
    komunikatBledu = tekst;
    przyciskPonow.hidden = false;
  }

  // ==================================================
  // GALERIA
  // ==================================================

  function zbudujGalerie() {
    if (!galeria) return;
    galeria.textContent = '';
    zdjecia.forEach(function (z, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'pz-miniatura';
      b.title = z.dataTekst + ' – ' + z.tytul;
      b.setAttribute('aria-pressed', 'false');
      var img = document.createElement('img');
      img.src = z.miniatura;
      img.alt = z.tytul;
      img.loading = 'lazy';
      img.width = 120;
      img.height = 90;
      var podpis = document.createElement('span');
      podpis.textContent = i === 0 ? 'Dzisiaj' : z.dataTekst;
      b.appendChild(img);
      b.appendChild(podpis);
      b.addEventListener('click', function () {
        wybierz(z);
        ekran.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
      galeria.appendChild(b);
    });
  }

  function zaznaczWGalerii() {
    if (!galeria) return;
    var przyciski = galeria.querySelectorAll('.pz-miniatura');
    for (var i = 0; i < przyciski.length; i++) {
      przyciski[i].setAttribute('aria-pressed', zdjecia[i] === wybrane ? 'true' : 'false');
    }
  }

  // ==================================================
  // ŁADOWANIE ZDJĘCIA
  // ==================================================

  function wybierz(z) {
    wybrane = z;
    info.hidden = true;
    zaznaczWGalerii();
    stan = 'ladowanie';
    przyciskPonow.hidden = true;
    var numer = ++numerLadowania;

    function zaladuj(url, zapasowy) {
      var img = new Image();
      img.crossOrigin = 'anonymous';   // NASA wysyła CORS – canvas nie będzie „skażony”
      img.onload = function () {
        if (numer !== numerLadowania) return;
        obraz = img;
        nowaGra();
      };
      img.onerror = function () {
        if (numer !== numerLadowania) return;
        if (zapasowy) zaladuj(zapasowy, null);
        else pokazBlad('Nie udało się wczytać zdjęcia. Spróbuj ponownie albo wybierz inne.');
      };
      img.src = url;
    }
    zaladuj(z.obraz, z.pelne !== z.obraz ? z.pelne : null);
  }

  // ==================================================
  // KSZTAŁTY ELEMENTÓW
  // ==================================================

  // Krawędź z wypustką: punkty (u – wzdłuż krawędzi, v – w bok),
  // v dodatnie = przesunięcie w kierunku normalnej.
  var KRZYWA = [
    [0.35, 0, 0.40, 0.03, 0.37, 0.10],
    [0.32, 0.20, 0.40, 0.26, 0.50, 0.26],
    [0.60, 0.26, 0.68, 0.20, 0.63, 0.10],
    [0.60, 0.03, 0.65, 0, 1, 0]
  ];

  function krawedz(sciezka, x0, y0, x1, y1, nx, ny, znak) {
    if (!znak) { sciezka.lineTo(x1, y1); return; }
    var dx = x1 - x0, dy = y1 - y0;
    function px(u, v) { return x0 + u * dx + v * BOK * znak * nx; }
    function py(u, v) { return y0 + u * dy + v * BOK * znak * ny; }
    for (var i = 0; i < KRZYWA.length; i++) {
      var k = KRZYWA[i];
      sciezka.bezierCurveTo(px(k[0], k[1]), py(k[0], k[1]), px(k[2], k[3]), py(k[2], k[3]), px(k[4], k[5]), py(k[4], k[5]));
    }
  }

  // poziome[r][c] – krawędź nad rzędem r; pionowe[r][c] – krawędź na lewo od kolumny c.
  // +1: wypustka w dół / w prawo, -1: w górę / w lewo, 0: brzeg.
  function losujKrawedzie() {
    var poziome = [], pionowe = [];
    for (var r = 0; r <= RZEDY; r++) {
      poziome.push([]);
      pionowe.push([]);
      for (var c = 0; c <= KOLUMNY; c++) {
        poziome[r].push(r > 0 && r < RZEDY ? (Math.random() < 0.5 ? 1 : -1) : 0);
        pionowe[r].push(c > 0 && c < KOLUMNY ? (Math.random() < 0.5 ? 1 : -1) : 0);
      }
    }
    return { poziome: poziome, pionowe: pionowe };
  }

  function sciezkaElementu(r, c, k) {
    var p = new Path2D();
    p.moveTo(0, 0);
    krawedz(p, 0, 0, BOK, 0, 0, 1, k.poziome[r][c]);              // góra
    krawedz(p, BOK, 0, BOK, BOK, 1, 0, k.pionowe[r][c + 1]);      // prawo
    krawedz(p, BOK, BOK, 0, BOK, 0, 1, k.poziome[r + 1][c]);      // dół
    krawedz(p, 0, BOK, 0, 0, 1, 0, k.pionowe[r][c]);              // lewo
    p.closePath();
    return p;
  }

  function policzWycinek(img) {
    var w = img.naturalWidth, h = img.naturalHeight;
    var proporcja = KOLUMNY / RZEDY;
    if (w / h > proporcja) {
      return { sx: (w - h * proporcja) / 2, sy: 0, sw: h * proporcja, sh: h };
    }
    return { sx: 0, sy: (h - w / proporcja) / 2, sw: w, sh: w / proporcja };
  }

  function narysujElement(el) {
    var rozmiar = BOK + 2 * MARGINES;
    var off = document.createElement('canvas');
    off.width = off.height = Math.round(rozmiar * JAKOSC);
    var o = off.getContext('2d');
    o.scale(JAKOSC, JAKOSC);
    o.translate(MARGINES, MARGINES);
    o.save();
    o.clip(el.sciezka);
    o.drawImage(obraz, wycinek.sx, wycinek.sy, wycinek.sw, wycinek.sh,
      -el.c * BOK, -el.r * BOK, KOLUMNY * BOK, RZEDY * BOK);
    o.restore();
    o.lineWidth = 2.5;
    o.strokeStyle = 'rgba(0,0,0,0.45)';
    o.stroke(el.sciezka);
    o.lineWidth = 1;
    o.strokeStyle = 'rgba(255,255,255,0.55)';
    o.stroke(el.sciezka);
    return off;
  }

  // ==================================================
  // NOWA GRA
  // ==================================================

  function nowaGra() {
    if (!obraz) return;
    wycinek = policzWycinek(obraz);
    var k = losujKrawedzie();
    elementy = [];
    for (var r = 0; r < RZEDY; r++) {
      for (var c = 0; c < KOLUMNY; c++) {
        var el = {
          r: r, c: c,
          cx: PLANSZA.x + c * BOK, cy: PLANSZA.y + r * BOK,
          x: 0, y: 0, naMiejscu: false
        };
        el.sciezka = sciezkaElementu(r, c, k);
        el.obraz = narysujElement(el);
        elementy.push(el);
      }
    }

    // Rozrzucamy elementy po lewej stronie (3 kolumny × 4 rzędy, z drgnięciem).
    var miejsca = [];
    for (var i = 0; i < 12; i++) {
      miejsca.push({ x: 40 + (i % 3) * 163, y: 60 + Math.floor(i / 3) * 138 });
    }
    tasuj(miejsca);
    elementy.forEach(function (el, i) {
      el.x = miejsca[i].x + (Math.random() * 16 - 8);
      el.y = miejsca[i].y + (Math.random() * 12 - 6);
    });

    kolejnosc = tasuj(elementy.slice());
    ciagniety = null;
    start = 0;
    koniec = 0;
    nowyRekord = false;
    stan = 'gra';
  }

  function ulozone() {
    var n = 0;
    for (var i = 0; i < elementy.length; i++) if (elementy[i].naMiejscu) n++;
    return n;
  }

  function wygrana() {
    stan = 'wygrana';
    koniec = performance.now();
    var czas = Math.max(1, Math.round((koniec - start) / 1000));
    if (!rekord || czas < rekord) {
      rekord = czas;
      nowyRekord = true;
      try { window.localStorage.setItem(KLUCZ_REKORD, String(rekord)); } catch (e) { /* nic */ }
    }
    pokazInformacje(wybrane);
  }

  // ==================================================
  // STEROWANIE (mysz i dotyk)
  // ==================================================

  function logiczne(e) {
    var rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) / rect.width * W,
      y: (e.clientY - rect.top) / rect.height * H
    };
  }

  function trafiony(p) {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    var wynik = null;
    for (var i = kolejnosc.length - 1; i >= 0; i--) {
      var el = kolejnosc[i];
      if (el.naMiejscu) continue;
      if (ctx.isPointInPath(el.sciezka, p.x - el.x, p.y - el.y)) { wynik = el; break; }
    }
    ctx.restore();
    return wynik;
  }

  canvas.addEventListener('pointerdown', function (e) {
    if (stan !== 'gra') return;
    var p = logiczne(e);
    var el = trafiony(p);
    if (!el) return;
    e.preventDefault();
    ciagniety = el;
    chwyt.dx = p.x - el.x;
    chwyt.dy = p.y - el.y;
    kolejnosc.splice(kolejnosc.indexOf(el), 1);
    kolejnosc.push(el);
    if (!start) start = performance.now();
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* nic */ }
    canvas.style.cursor = 'grabbing';
  });

  canvas.addEventListener('pointermove', function (e) {
    var p = logiczne(e);
    if (ciagniety) {
      ciagniety.x = Math.max(-BOK / 2, Math.min(W - BOK / 2, p.x - chwyt.dx));
      ciagniety.y = Math.max(-BOK / 2, Math.min(H - BOK / 2, p.y - chwyt.dy));
      return;
    }
    if (stan === 'gra') canvas.style.cursor = trafiony(p) ? 'grab' : 'default';
    else canvas.style.cursor = 'default';
  });

  function upusc() {
    if (!ciagniety) return;
    var el = ciagniety;
    ciagniety = null;
    canvas.style.cursor = 'grab';
    var dx = el.x - el.cx, dy = el.y - el.cy;
    if (dx * dx + dy * dy <= PRZYCIAGANIE * PRZYCIAGANIE) {
      el.x = el.cx;
      el.y = el.cy;
      el.naMiejscu = true;
      // ułożone elementy rysujemy pod luźnymi
      kolejnosc.splice(kolejnosc.indexOf(el), 1);
      kolejnosc.unshift(el);
      if (ulozone() === elementy.length) wygrana();
    }
  }
  canvas.addEventListener('pointerup', upusc);
  canvas.addEventListener('pointercancel', upusc);

  // ==================================================
  // RYSOWANIE
  // ==================================================

  function tlo() {
    var gr = ctx.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, '#070b1f');
    gr.addColorStop(1, '#03040f');
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fff';
    for (var i = 0; i < gwiazdy.length; i++) {
      var s = gwiazdy[i];
      ctx.globalAlpha = s.a;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function napis(tekst, x, y, rozmiar, kolor, wyrownanie, waga) {
    ctx.font = (waga || '600') + ' ' + rozmiar + 'px ' + FONT;
    ctx.textAlign = wyrownanie || 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = kolor;
    ctx.fillText(tekst, x, y);
  }

  function przytnij(tekst, maks) {
    if (ctx.measureText(tekst).width <= maks) return tekst;
    while (tekst.length > 1 && ctx.measureText(tekst + '…').width > maks) tekst = tekst.slice(0, -1);
    return tekst + '…';
  }

  function rysujPlansze() {
    // ramka i podgląd
    ctx.fillStyle = 'rgba(20,27,54,0.85)';
    ctx.fillRect(PLANSZA.x, PLANSZA.y, PLANSZA.w, PLANSZA.h);
    if (obraz && wycinek) {
      ctx.globalAlpha = stan === 'wygrana' ? 1 : 0.16;
      ctx.drawImage(obraz, wycinek.sx, wycinek.sy, wycinek.sw, wycinek.sh, PLANSZA.x, PLANSZA.y, PLANSZA.w, PLANSZA.h);
      ctx.globalAlpha = 1;
    }
    if (stan === 'gra') {
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      for (var i = 0; i < elementy.length; i++) {
        var el = elementy[i];
        ctx.save();
        ctx.translate(el.cx, el.cy);
        ctx.stroke(el.sciezka);
        ctx.restore();
      }
    }
    ctx.lineWidth = 2;
    ctx.strokeStyle = stan === 'wygrana' ? '#f3b54a' : '#232c52';
    ctx.strokeRect(PLANSZA.x - 1, PLANSZA.y - 1, PLANSZA.w + 2, PLANSZA.h + 2);
  }

  function rysujElementy() {
    var rozmiar = BOK + 2 * MARGINES;
    for (var i = 0; i < kolejnosc.length; i++) {
      var el = kolejnosc[i];
      ctx.save();
      if (!el.naMiejscu) {
        ctx.shadowColor = 'rgba(0,0,0,0.6)';
        ctx.shadowBlur = (el === ciagniety ? 18 : 8) * S;
        ctx.shadowOffsetY = (el === ciagniety ? 6 : 3) * S;
      }
      ctx.drawImage(el.obraz, el.x - MARGINES, el.y - MARGINES, rozmiar, rozmiar);
      ctx.restore();
    }
  }

  function rysujPasek() {
    var x = PLANSZA.x;
    if (wybrane) {
      ctx.font = '700 22px ' + FONT;
      napis(przytnij(wybrane.tytul, PLANSZA.w), x, 52, 22, '#f6d28f', 'left', '700');
      napis('Zdjęcie dnia NASA · ' + wybrane.dataTekst, x, 82, 15, '#8b95bb', 'left', '500');
    }
    var czas = 0;
    if (start) czas = ((stan === 'wygrana' ? koniec : performance.now()) - start) / 1000;
    napis('Ułożone: ' + ulozone() + ' / ' + elementy.length, x, 122, 17, '#dfe4f5', 'left');
    napis('Czas: ' + formatCzasu(czas), x + PLANSZA.w / 2, 122, 17, '#dfe4f5', 'center');
    napis('Rekord: ' + (rekord ? formatCzasu(rekord) : '–'), x + PLANSZA.w, 122, 17, '#dfe4f5', 'right');
  }

  function rysujWygrana() {
    var y = PLANSZA.y + PLANSZA.h + 40;
    var czas = formatCzasu((koniec - start) / 1000);
    napis('Brawo! Ułożone w ' + czas + (nowyRekord ? ' – nowy rekord!' : ''), PLANSZA.x + PLANSZA.w / 2, y, 24, '#f3b54a', 'center', '700');
    napis('Przewiń w dół, aby dowiedzieć się, co jest na zdjęciu', PLANSZA.x + PLANSZA.w / 2, y + 30, 15, '#dfe4f5', 'center', '500');
    // podpowiedź po lewej
    napis('Wybierz inne zdjęcie', 270, H / 2 - 16, 22, '#dfe4f5', 'center', '700');
    napis('z galerii pod grą albo kliknij', 270, H / 2 + 14, 16, '#8b95bb', 'center', '500');
    napis('„Ułóż od nowa”', 270, H / 2 + 38, 16, '#8b95bb', 'center', '500');
  }

  function rysujKomunikat(tekst, kolor) {
    ctx.font = '600 22px ' + FONT;
    var linie = [];
    var slowa = tekst.split(' ');
    var linia = '';
    for (var i = 0; i < slowa.length; i++) {
      var proba = linia ? linia + ' ' + slowa[i] : slowa[i];
      if (ctx.measureText(proba).width > 700 && linia) { linie.push(linia); linia = slowa[i]; }
      else linia = proba;
    }
    linie.push(linia);
    for (var j = 0; j < linie.length; j++) {
      napis(linie[j], W / 2, H / 2 + (j - (linie.length - 1) / 2) * 32, 22, kolor, 'center');
    }
  }

  function render() {
    ctx.setTransform(S, 0, 0, S, 0, 0);
    ctx.globalAlpha = 1;
    tlo();
    if (stan === 'ladowanie') {
      rysujKomunikat('Ładowanie zdjęcia…', '#dfe4f5');
    } else if (stan === 'blad') {
      rysujKomunikat(komunikatBledu, '#f6d28f');
    } else {
      rysujPlansze();
      if (stan === 'gra') rysujElementy();
      rysujPasek();
      if (stan === 'wygrana') rysujWygrana();
    }
  }

  // ==================================================
  // INFORMACJE O ZDJĘCIU I TŁUMACZENIE
  // ==================================================

  // Dzieli tekst na porcje < 450 znaków (granice zdań).
  function porcje(tekst) {
    var zdania = tekst.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g) || [tekst];
    var wynik = [];
    var biezaca = '';
    zdania.forEach(function (z) {
      while (z.length > 450) {          // bardzo długie zdanie – tniemy na siłę
        var ciecie = z.lastIndexOf(' ', 450);
        if (ciecie < 100) ciecie = 450;
        if (biezaca) { wynik.push(biezaca.trim()); biezaca = ''; }
        wynik.push(z.slice(0, ciecie).trim());
        z = z.slice(ciecie);
      }
      if ((biezaca + z).length > 450) { wynik.push(biezaca.trim()); biezaca = ''; }
      biezaca += z;
    });
    if (biezaca.trim()) wynik.push(biezaca.trim());
    return wynik;
  }

  function przetlumacz(tekst) {
    var url = TLUMACZ + '?langpair=en|pl&q=' + encodeURIComponent(tekst);
    return fetch(url).then(function (odp) {
      if (!odp.ok) throw new Error('HTTP ' + odp.status);
      return odp.json();
    }).then(function (dane) {
      var t = dane && dane.responseData && dane.responseData.translatedText;
      if (!t || dane.quotaFinished || Number(dane.responseStatus) !== 200 || /MYMEMORY WARNING/i.test(t)) {
        throw new Error('Brak tłumaczenia');
      }
      return tekstZHtml(t);   // odkodowanie encji HTML
    });
  }

  function przetlumaczWszystko(z) {
    var klucz = KLUCZ_TLUM + z.data;
    try {
      var zapis = JSON.parse(window.localStorage.getItem(klucz) || 'null');
      if (zapis && zapis.opis) return Promise.resolve(zapis);
    } catch (e) { /* nic */ }

    var kawalki = porcje(z.opis);
    var wynik = { tytul: '', opis: '' };
    var p = przetlumacz(z.tytul).then(function (t) { wynik.tytul = t; });
    kawalki.forEach(function (kawalek) {
      p = p.then(function () {
        return przetlumacz(kawalek).then(function (t) { wynik.opis += (wynik.opis ? ' ' : '') + t; });
      });
    });
    return p.then(function () {
      try { window.localStorage.setItem(klucz, JSON.stringify(wynik)); } catch (e) { /* nic */ }
      return wynik;
    });
  }

  function pokazInformacje(z) {
    infoTytul.textContent = z.tytul;
    infoOryginal.textContent = '';
    infoData.textContent = z.dataTekst;
    infoAutor.textContent = z.autor || 'NASA';
    infoOpis.textContent = 'Tłumaczę opis na polski…';
    infoNotka.textContent = '';
    infoLink.href = z.link;
    info.hidden = false;

    przetlumaczWszystko(z).then(function (t) {
      if (wybrane !== z) return;
      infoTytul.textContent = t.tytul || z.tytul;
      infoOryginal.textContent = t.tytul ? 'ang. „' + z.tytul + '”' : '';
      infoOpis.textContent = t.opis;
      infoNotka.textContent = 'Opis przetłumaczony maszynowo z angielskiego – może zawierać drobne błędy.';
    }).catch(function () {
      if (wybrane !== z) return;
      infoOpis.textContent = z.opis;
      infoNotka.textContent = 'Nie udało się przetłumaczyć opisu, więc pokazujemy oryginał po angielsku.';
    });
  }

  // ==================================================
  // ROZMIAR CANVASA, PRZYCISKI I PĘTLA
  // ==================================================

  function resize() {
    var rect = canvas.getBoundingClientRect();
    var dpr = window.devicePixelRatio || 1;
    var w = Math.max(1, Math.round(rect.width * dpr));
    var h = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    S = canvas.width / W;
  }

  function klatka() {
    render();
    window.requestAnimationFrame(klatka);
  }

  przyciskNowa.addEventListener('click', function () {
    if (stan === 'gra' || stan === 'wygrana') nowaGra();
  });
  przyciskPonow.addEventListener('click', function () {
    if (zdjecia.length && wybrane) wybierz(wybrane);
    else start_();
  });

  if (przyciskPelny && ekran && ekran.requestFullscreen) {
    przyciskPelny.hidden = false;
    przyciskPelny.addEventListener('click', function () {
      if (document.fullscreenElement) document.exitFullscreen();
      else ekran.requestFullscreen().catch(function () { /* nic */ });
    });
  }

  if (window.ResizeObserver) {
    new ResizeObserver(resize).observe(canvas);
  }
  window.addEventListener('resize', resize);

  resize();
  start_();
  window.requestAnimationFrame(klatka);
})();
