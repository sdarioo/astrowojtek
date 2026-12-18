/* ============================================================
   Symulacja 3D: Fazy Księżyca
   Słońce, Ziemia i Księżyc z prawdziwymi teksturami (NASA).
   Suwak przesuwa Księżyc po orbicie wokół Ziemi. Światło pada
   zawsze od Słońca, więc oświetlona część Księżyca zmienia się
   sama – tak jak w naturze. Okienko „Widok z Ziemi” pokazuje
   Księżyc oczami obserwatora na Ziemi (półkula północna).
   Biblioteka three.js: assets/js/lib/three.module.min.js
   ============================================================ */
import * as THREE from 'three';

const canvas = document.getElementById('sym-canvas');
const ekran = canvas && canvas.closest('.sym-ekran');
const okienko = document.getElementById('sym-okienko');

if (canvas && ekran && okienko) start();

function start() {
  const TAU = Math.PI * 2;
  const el = (id) => document.getElementById(id);

  // ---------- renderer (bez WebGL – komunikat zamiast sceny) ----------
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  } catch (e) {
    const p = document.createElement('p');
    p.className = 'gra-noscript';
    p.textContent = 'Ta symulacja potrzebuje WebGL, a Twoja przeglądarka go nie obsługuje.';
    ekran.appendChild(p);
    okienko.hidden = true;
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setScissorTest(true);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x02030b);

  // ---------- wymiary sceny (poglądowe, nie w skali!) ----------
  const R_ZIEMI = 2;
  const R_KSIEZYCA = 0.55;
  const R_ORBITY = 7;
  const R_SLONCA = 3.5;
  const POZ_SLONCA = new THREE.Vector3(26, 0, 0);
  const NACHYLENIE_ZIEMI = THREE.MathUtils.degToRad(23.4);
  const DNI_W_MIESIACU = 29.53;   // tyle razy Ziemia obraca się w ciągu jednego cyklu faz
  const CZAS_CYKLU = 24;          // sekund animacji na pełny cykl faz

  // ---------- tekstury ----------
  const loader = new THREE.TextureLoader();
  function tekstura(adres) {
    const t = loader.load(adres);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return t;
  }

  // ---------- światło: Słońce świeci z jednego kierunku ----------
  const swiatlo = new THREE.DirectionalLight(0xffffff, 3.2);
  swiatlo.position.copy(POZ_SLONCA);
  scene.add(swiatlo);
  // słaba poświata, żeby ciemna strona nie była zupełnie czarna (światło popielate)
  scene.add(new THREE.AmbientLight(0x8fa3c8, 0.07));

  // ---------- gwiazdy w tle ----------
  (function gwiazdy() {
    let ziarno = 11;
    const los = () => { ziarno = (ziarno * 16807) % 2147483647; return ziarno / 2147483647; };
    const N = 1400, poz = new Float32Array(N * 3), kol = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const u = los() * 2 - 1, f = los() * TAU, s = Math.sqrt(1 - u * u), r = 400;
      poz.set([r * s * Math.cos(f), r * u, r * s * Math.sin(f)], i * 3);
      const j = 0.35 + los() * 0.65, b = los();
      kol.set([j * (0.85 + 0.15 * b), j * 0.9, j * (0.9 + 0.1 * (1 - b))], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(poz, 3));
    g.setAttribute('color', new THREE.BufferAttribute(kol, 3));
    scene.add(new THREE.Points(g, new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true })));
  })();

  // ---------- Słońce z poświatą ----------
  function gradient(stops) {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    stops.forEach(([o, kolor]) => gr.addColorStop(o, kolor));
    g.fillStyle = gr;
    g.fillRect(0, 0, 256, 256);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  const slonce = new THREE.Mesh(
    new THREE.SphereGeometry(R_SLONCA, 48, 32),
    new THREE.MeshBasicMaterial({ color: 0xfff4cf })
  );
  slonce.position.copy(POZ_SLONCA);
  scene.add(slonce);
  const korona = new THREE.Sprite(new THREE.SpriteMaterial({
    map: gradient([[0, 'rgba(255,240,200,1)'], [0.2, 'rgba(255,214,120,0.7)'], [0.45, 'rgba(255,170,60,0.18)'], [1, 'rgba(255,150,40,0)']]),
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true
  }));
  korona.scale.setScalar(R_SLONCA * 6);
  korona.position.copy(POZ_SLONCA);
  scene.add(korona);
  // Słońce widać tylko w scenie głównej – w okienku „z Ziemi” zasłaniałoby Księżyc przy nowiu
  slonce.layers.set(1);
  korona.layers.set(1);

  // ---------- Ziemia (nachylona oś, obrót dobowy) ----------
  const osZiemi = new THREE.Group();
  osZiemi.rotation.z = NACHYLENIE_ZIEMI;
  scene.add(osZiemi);
  const ziemia = new THREE.Mesh(
    new THREE.SphereGeometry(R_ZIEMI, 96, 64),
    new THREE.MeshStandardMaterial({ map: tekstura(canvas.dataset.ziemia), roughness: 0.75, metalness: 0 })
  );
  osZiemi.add(ziemia);
  // cienka niebieska atmosfera
  const atmosfera = new THREE.Mesh(
    new THREE.SphereGeometry(R_ZIEMI * 1.025, 64, 48),
    new THREE.MeshBasicMaterial({ color: 0x6fb2ff, transparent: true, opacity: 0.12, side: THREE.BackSide, depthWrite: false })
  );
  scene.add(atmosfera);

  // ---------- orbita i Księżyc ----------
  const punkty = [];
  for (let i = 0; i <= 160; i++) {
    const a = i / 160 * TAU;
    punkty.push(new THREE.Vector3(R_ORBITY * Math.cos(a), 0, -R_ORBITY * Math.sin(a)));
  }
  const orbita = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(punkty),
    new THREE.LineBasicMaterial({ color: 0x7f8fb8, transparent: true, opacity: 0.45 })
  );
  orbita.layers.set(1);   // tylko w scenie głównej – w okienku przecinałaby widok
  scene.add(orbita);

  const ksiezyc = new THREE.Mesh(
    new THREE.SphereGeometry(R_KSIEZYCA, 96, 64),
    new THREE.MeshStandardMaterial({ map: tekstura(canvas.dataset.ksiezyc), roughness: 1, metalness: 0 })
  );
  scene.add(ksiezyc);

  // ---------- kamery ----------
  const kamera = new THREE.PerspectiveCamera(40, 4 / 3, 0.1, 1000);
  kamera.layers.enable(1);
  const CEL = new THREE.Vector3(11, 0, 0);       // punkt, wokół którego obracamy widok
  let yaw = -0.3, pitch = 0.6, odl = 44;        // ustawienie kamery głównej
  const kameraZiemi = new THREE.PerspectiveCamera(15, 1, 0.05, 1000);

  // ---------- stan symulacji ----------
  const suwak = el('sym-kat');
  const przycisk = el('sym-start');
  let kat = 0;            // kąt Księżyca na orbicie w stopniach; 0 = nów
  let gra = false;
  let ostatni = 0;

  // Nazwy faz; przedziały w stopniach (fazy główne ±10°)
  const FAZY = [
    { do: 10, nazwa: 'Nów', opis: 'Księżyc jest między Ziemią a Słońcem. Oświetlona strona patrzy na Słońce, więc z Ziemi prawie go nie widać.' },
    { do: 80, nazwa: 'Przybywający sierp', opis: 'Wieczorem po zachodzie Słońca widać cienki sierp, oświetlony z prawej strony.' },
    { do: 100, nazwa: 'Pierwsza kwadra', opis: 'Oświetlona jest prawa połowa tarczy. Księżyc przebył już ćwierć drogi wokół Ziemi.' },
    { do: 170, nazwa: 'Przybywający garb', opis: 'Oświetlona część wciąż rośnie – brakuje już tylko kawałka po lewej stronie.' },
    { do: 190, nazwa: 'Pełnia', opis: 'Ziemia jest między Słońcem a Księżycem. Widzimy całą oświetloną stronę – Księżyc świeci przez całą noc.' },
    { do: 260, nazwa: 'Ubywający garb', opis: 'Po pełni oświetlona część maleje. Ciemny skrawek pojawia się po prawej stronie.' },
    { do: 280, nazwa: 'Ostatnia kwadra', opis: 'Oświetlona jest lewa połowa tarczy. Księżyc wschodzi około północy.' },
    { do: 350, nazwa: 'Ubywający sierp', opis: 'Rano przed wschodem Słońca widać cienki sierp, oświetlony z lewej strony.' },
    { do: 361, nazwa: 'Nów', opis: 'Księżyc znów jest między Ziemią a Słońcem. Zaraz zacznie się nowy cykl.' }
  ];
  function faza(k) { return FAZY.find((f) => k < f.do); }

  const elNazwa = el('sym-faza'), elOpis = el('sym-faza-opis');
  let ostatniaFaza = null;

  function ustawScene() {
    const a = THREE.MathUtils.degToRad(kat);
    // Księżyc krąży przeciwnie do ruchu wskazówek zegara (patrząc z północy)
    ksiezyc.position.set(R_ORBITY * Math.cos(a), 0, -R_ORBITY * Math.sin(a));
    // obrót synchroniczny – do Ziemi zawsze ta sama strona Księżyca
    ksiezyc.rotation.y = a + Math.PI;
    // w czasie jednego cyklu faz Ziemia obraca się ok. 29,5 razy
    ziemia.rotation.y = kat / 360 * DNI_W_MIESIACU * TAU;

    // obserwator na powierzchni Ziemi patrzy na Księżyc, głowa skierowana na północ
    const kier = ksiezyc.position.clone().normalize();
    kameraZiemi.position.copy(kier).multiplyScalar(R_ZIEMI * 1.03);
    kameraZiemi.up.set(0, 1, 0);
    kameraZiemi.lookAt(ksiezyc.position);

    const f = faza(kat);
    if (f !== ostatniaFaza) {
      ostatniaFaza = f;
      elNazwa.textContent = f.nazwa;
      elOpis.textContent = f.opis;
    }
  }

  function ustawKamere() {
    pitch = THREE.MathUtils.clamp(pitch, -1.45, 1.45);
    odl = THREE.MathUtils.clamp(odl, 14, 90);
    kamera.position.set(
      CEL.x + odl * Math.cos(pitch) * Math.sin(yaw),
      CEL.y + odl * Math.sin(pitch),
      CEL.z + odl * Math.cos(pitch) * Math.cos(yaw)
    );
    kamera.lookAt(CEL);
  }

  // ---------- podpisy nad obiektami ----------
  function podpis(tekst) {
    const s = document.createElement('span');
    s.className = 'sym-podpis';
    s.textContent = tekst;
    ekran.appendChild(s);
    return s;
  }
  const podpisy = [
    { el: podpis('Słońce'), obj: slonce, r: R_SLONCA },
    { el: podpis('Ziemia'), obj: ziemia, r: R_ZIEMI },
    { el: podpis('Księżyc'), obj: ksiezyc, r: R_KSIEZYCA }
  ];
  const tmp = new THREE.Vector3();
  function ustawPodpisy(W, H) {
    const ok = okienko.getBoundingClientRect(), ek = canvas.getBoundingClientRect();
    podpisy.forEach((p) => {
      p.obj.getWorldPosition(tmp);
      tmp.y -= p.r * 1.25;   // pod obiektem
      tmp.project(kamera);
      const x = (tmp.x + 1) / 2 * W, y = (1 - tmp.y) / 2 * H;
      const ukryj = tmp.z > 1 ||   // za kamerą albo pod okienkiem „Widok z Ziemi”
        (x > ok.left - ek.left - 30 && x < ok.right - ek.left + 30 && y < ok.bottom - ek.top + 10);
      p.el.style.transform = 'translate(-50%, 0) translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
      p.el.style.opacity = ukryj ? 0 : 1;
    });
  }

  // ---------- rozmiar ----------
  let W = 0, H = 0;
  function rozmiar() {
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    if (!W || !H) return;
    renderer.setSize(W, H, false);
    kamera.aspect = W / H;
    // na wąskim ekranie odsuń kamerę, żeby Słońce się zmieściło
    kamera.fov = W / H < 1.1 ? 52 : 40;
    kamera.updateProjectionMatrix();
  }
  new ResizeObserver(rozmiar).observe(canvas);
  rozmiar();

  // ---------- rysowanie ----------
  function rysuj() {
    if (!W || !H) return;
    ustawKamere();
    ustawScene();

    // scena główna
    renderer.setViewport(0, 0, W, H);
    renderer.setScissor(0, 0, W, H);
    renderer.render(scene, kamera);

    // okienko „Widok z Ziemi” – to samo światło, inna kamera
    const ok = okienko.getBoundingClientRect(), ek = canvas.getBoundingClientRect();
    const x = ok.left - ek.left, w = ok.width, h = ok.height;
    const y = H - (ok.top - ek.top) - h;   // WebGL liczy od dołu
    if (w > 0 && h > 0) {
      kameraZiemi.aspect = w / h;
      kameraZiemi.updateProjectionMatrix();
      renderer.setViewport(x, y, w, h);
      renderer.setScissor(x, y, w, h);
      renderer.render(scene, kameraZiemi);
    }
    ustawPodpisy(W, H);
  }

  function petla(t) {
    if (gra) {
      const dt = Math.min((t - ostatni) / 1000, 0.1);
      kat = (kat + dt * 360 / CZAS_CYKLU) % 360;
      suwak.value = Math.round(kat * 10);
    }
    ostatni = t;
    rysuj();
    requestAnimationFrame(petla);
  }
  requestAnimationFrame(petla);

  // ---------- sterowanie ----------
  function ustawGre(stan) {
    gra = stan;
    przycisk.textContent = gra ? '❚❚ Pauza' : '▶ Start';
    przycisk.setAttribute('aria-pressed', gra ? 'true' : 'false');
  }
  przycisk.addEventListener('click', () => ustawGre(!gra));
  suwak.addEventListener('input', () => {
    ustawGre(false);
    kat = suwak.value / 10;
  });
  document.querySelectorAll('[data-kat]').forEach((b) => {
    b.addEventListener('click', () => {
      ustawGre(false);
      kat = +b.dataset.kat;
      suwak.value = kat * 10;
    });
  });

  // obracanie myszą / palcem, przybliżanie kółkiem lub dwoma palcami
  const wskazniki = new Map();
  let szczypanie = 0;
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    wskazniki.set(e.pointerId, { x: e.clientX, y: e.clientY });
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = wskazniki.get(e.pointerId);
    if (!p) return;
    if (wskazniki.size === 1) {
      yaw -= (e.clientX - p.x) * 0.006;
      pitch += (e.clientY - p.y) * 0.006;
    }
    p.x = e.clientX; p.y = e.clientY;
    if (wskazniki.size === 2) {
      const [a, b] = [...wskazniki.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (szczypanie) odl *= szczypanie / d;
      szczypanie = d;
    }
  });
  const koniec = (e) => { wskazniki.delete(e.pointerId); szczypanie = 0; };
  canvas.addEventListener('pointerup', koniec);
  canvas.addEventListener('pointercancel', koniec);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    odl *= Math.exp(e.deltaY * 0.001);
  }, { passive: false });
  canvas.addEventListener('keydown', (e) => {
    const k = { ArrowLeft: [0.08, 0], ArrowRight: [-0.08, 0], ArrowUp: [0, 0.06], ArrowDown: [0, -0.06] }[e.key];
    if (k) { e.preventDefault(); yaw += k[0]; pitch += k[1]; }
    else if (e.key === '+' || e.key === '=') odl *= 0.9;
    else if (e.key === '-') odl *= 1.1;
  });
}
