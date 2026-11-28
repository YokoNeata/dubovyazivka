// Логіка сайту. Дані (routeStops, extraActivities, FORM_CONFIG) беруться з data.js

// Резервне SVG-зображення, якщо фото за посиланням недоступне
function createFallbackSvg(title, categoryLabel) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500" viewBox="0 0 800 500">
        <defs>
            <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stop-color="#1F3B2C"/>
                <stop offset="100%" stop-color="#2A4E3B"/>
            </linearGradient>
        </defs>
        <rect width="800" height="500" fill="url(#bg)"/>
        <circle cx="680" cy="110" r="160" fill="#C87D32" opacity="0.18"/>
        <circle cx="140" cy="410" r="130" fill="#E6EFEA" opacity="0.08"/>
        <rect x="48" y="340" width="200" height="30" rx="8" fill="#C87D32"/>
        <text x="148" y="360" font-family="sans-serif" font-size="14" font-weight="bold" fill="#FFFFFF" text-anchor="middle">${categoryLabel}</text>
        <text x="48" y="410" font-family="sans-serif" font-size="26" font-weight="bold" fill="#FFFFFF">${title}</text>
        <text x="48" y="442" font-family="sans-serif" font-size="16" fill="#E6EFEA" opacity="0.8">Дубов’язівська громада • Сумщина</text>
    </svg>`;
    return 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg);
}

function handleImgError(imgEl, title, category) {
    imgEl.onerror = null;
    imgEl.src = createFallbackSvg(title, category);
}

// Локації без фото отримують ілюстрацію-заглушку (її можна замінити, додавши фото в data.js)
routeStops.forEach(st => {
    if (!st.gallery || !st.gallery.length) {
        st.noPhotos = true;
        st.gallery = [{ url: createFallbackSvg(st.name, st.badge), caption: 'Фото цієї локації буде додано найближчим часом', placeholder: true }];
    }
    (st.museumsAndSights || []).forEach(sg => {
        if (!sg.image) sg.image = createFallbackSvg(st.name, sg.type);
    });
});

// ---------- Паспорт мандрівника (позначки зберігаються в браузері) ----------
const PASSPORT_KEY = 'dbv-passport-v1';
const visitedStops = new Set();
try {
    const raw = localStorage.getItem(PASSPORT_KEY);
    if (raw) JSON.parse(raw).forEach(id => { if (routeStops.some(s => s.id === id)) visitedStops.add(id); });
} catch (err) { /* сховище недоступне — паспорт працюватиме до перезавантаження */ }

let activeStopId = 1;
let currentFilter = 'all';
let drawerStopId = 1;
let lastFocusedEl = null;
let toastTimer;
let currentGalleryIndex = 0;

document.addEventListener('DOMContentLoaded', () => {
    lucide.createIcons();
    renderStopsList();
    renderStopDetail(activeStopId);
    renderPlannerChecklist();
    setupFilters();
    setupMapInteractions();
    setupForm();
    renderGalleryFilters();
    renderGallery();
    setupLightbox();
    setupPageExtras();
    renderPassport();
    setupPassport();
    lucide.createIcons();

    document.addEventListener('keydown', (e) => {
        const drawer = document.getElementById('location-drawer');
        if (drawer.classList.contains('hidden')) return;

        if (e.key === 'Escape') closeLocationMenu();
        if (e.key === 'ArrowRight') stepGalleryPhoto(1);
        if (e.key === 'ArrowLeft') stepGalleryPhoto(-1);
        if (e.key === 'Tab') {
            const f = Array.from(drawer.querySelectorAll('button, a[href], input, select, textarea')).filter(el => !el.disabled);
            if (!f.length) return;
            const first = f[0], last = f[f.length - 1];
            if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
            else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
    });
});

function esc(str) {
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ---------- Галерея ----------
let galleryFilter = 'all';
let galleryList = [];
let lbIndex = 0;
let lbLastFocus = null;

function getGalleryItems() {
    return routeStops
        .filter(st => galleryFilter === 'all' || String(st.id) === galleryFilter)
        .flatMap(st => st.gallery.filter(g => !g.placeholder).map(g => ({ url: g.url, caption: g.caption, stopName: st.name, badge: st.badge })));
}

function renderGalleryFilters() {
    const box = document.getElementById('gallery-filters');
    const items = [{ id: 'all', label: 'Усі фото' }].concat(routeStops.filter(st => !st.noPhotos).map(st => ({ id: String(st.id), label: `${st.id}. ${st.name}` })));
    box.innerHTML = items.map(it => `
        <button type="button" data-g="${it.id}" aria-pressed="${it.id === galleryFilter}"
            class="gallery-filter px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors">${esc(it.label)}</button>
    `).join('');
    const paint = () => box.querySelectorAll('.gallery-filter').forEach(b => {
        const on = b.getAttribute('data-g') === galleryFilter;
        b.setAttribute('aria-pressed', String(on));
        b.className = 'gallery-filter px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors ' +
            (on ? 'bg-forest-800 text-white border-forest-800' : 'bg-white text-stone-600 border-stone-200 hover:border-forest-700');
    });
    paint();
    box.addEventListener('click', (e) => {
        const b = e.target.closest('.gallery-filter');
        if (!b) return;
        galleryFilter = b.getAttribute('data-g');
        paint();
        renderGallery();
    });
}

function renderGallery() {
    galleryList = getGalleryItems();
    const grid = document.getElementById('gallery-grid');
    grid.innerHTML = galleryList.map((g, i) => `
        <button type="button" class="gallery-item" data-index="${i}" aria-label="Відкрити фото: ${esc(g.caption)}">
            <img loading="lazy" decoding="async" referrerpolicy="no-referrer" src="${esc(g.url)}" alt="${esc(g.caption)}" onerror="this.closest('.gallery-item').remove()">
            <span class="cap">${esc(g.caption)}</span>
        </button>
    `).join('');
}

function setupLightbox() {
    const lb = document.getElementById('lightbox');
    document.getElementById('gallery-grid').addEventListener('click', (e) => {
        const item = e.target.closest('.gallery-item');
        if (item) openLightbox(parseInt(item.getAttribute('data-index')));
    });
    document.getElementById('lb-close').addEventListener('click', closeLightbox);
    document.getElementById('lb-prev').addEventListener('click', () => stepLightbox(-1));
    document.getElementById('lb-next').addEventListener('click', () => stepLightbox(1));
    lb.addEventListener('click', (e) => { if (e.target === lb) closeLightbox(); });

    let touchX = null;
    lb.addEventListener('touchstart', (e) => { touchX = e.touches[0].clientX; }, { passive: true });
    lb.addEventListener('touchend', (e) => {
        if (touchX === null) return;
        const dx = e.changedTouches[0].clientX - touchX;
        touchX = null;
        if (Math.abs(dx) > 50) stepLightbox(dx < 0 ? 1 : -1);
    });

    document.addEventListener('keydown', (e) => {
        if (lb.classList.contains('hidden')) return;
        if (e.key === 'Escape') closeLightbox();
        if (e.key === 'ArrowRight') stepLightbox(1);
        if (e.key === 'ArrowLeft') stepLightbox(-1);
        if (e.key === 'Tab') {
            const f = Array.from(lb.querySelectorAll('button'));
            const first = f[0], last = f[f.length - 1];
            if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
            else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
    });
}

function showLightboxPhoto() {
    const g = galleryList[lbIndex];
    if (!g) return;
    const img = document.getElementById('lb-img');
    img.onerror = () => { img.onerror = null; img.src = createFallbackSvg(g.stopName, g.badge); };
    img.src = g.url;
    img.alt = g.caption;
    document.getElementById('lb-stop').textContent = g.stopName;
    document.getElementById('lb-cap').textContent = g.caption;
    document.getElementById('lb-count').textContent = `${lbIndex + 1} / ${galleryList.length}`;
}

function openLightbox(i) {
    lbIndex = i;
    lbLastFocus = document.activeElement;
    showLightboxPhoto();
    document.getElementById('lightbox').classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    document.getElementById('lb-close').focus({ preventScroll: true });
}

function stepLightbox(d) {
    if (!galleryList.length) return;
    lbIndex = (lbIndex + d + galleryList.length) % galleryList.length;
    showLightboxPhoto();
}

function closeLightbox() {
    document.getElementById('lightbox').classList.add('hidden');
    document.body.style.overflow = '';
    if (lbLastFocus && lbLastFocus.focus) lbLastFocus.focus({ preventScroll: true });
}

// ---------- Прогрес прокрутки та кнопка «нагору» ----------
function setupPageExtras() {
    const bar = document.getElementById('scroll-progress');
    const top = document.getElementById('to-top');
    const onScroll = () => {
        const h = document.documentElement;
        const max = h.scrollHeight - h.clientHeight;
        bar.style.transform = `scaleX(${max > 0 ? h.scrollTop / max : 0})`;
        const show = h.scrollTop > 600;
        top.classList.toggle('opacity-0', !show);
        top.classList.toggle('pointer-events-none', !show);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    top.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));

    if (!('IntersectionObserver' in window)) return;

    // Підсвічування активного розділу в меню
    const links = Array.from(document.querySelectorAll('.nav-link'));
    const spy = new IntersectionObserver((entries) => {
        entries.forEach(en => {
            if (!en.isIntersecting) return;
            links.forEach(l => l.classList.toggle('active', l.getAttribute('href') === '#' + en.target.id));
        });
    }, { rootMargin: '-40% 0px -55% 0px' });
    ['route', 'passport', 'gallery', 'gastro', 'planner'].forEach(id => {
        const sec = document.getElementById(id);
        if (sec) spy.observe(sec);
    });

    // Плавна поява блоків під час прокрутки
    document.documentElement.classList.add('js');
    const reveal = new IntersectionObserver((entries) => {
        entries.forEach(en => {
            if (en.isIntersecting) { en.target.classList.add('in'); reveal.unobserve(en.target); }
        });
    }, { threshold: 0.08 });
    document.querySelectorAll('section[id] > *').forEach(el => { el.classList.add('reveal'); reveal.observe(el); });
}

function savePassport() {
    try { localStorage.setItem(PASSPORT_KEY, JSON.stringify(Array.from(visitedStops))); } catch (err) { /* ігноруємо */ }
}

function toggleVisited(id) {
    const stop = routeStops.find(s => s.id === id);
    if (!stop) return;
    if (visitedStops.has(id)) {
        visitedStops.delete(id);
    } else {
        visitedStops.add(id);
        const total = routeStops.length;
        const mainLeft = routeStops.filter(s => !s.optional && !visitedStops.has(s.id)).length;
        if (visitedStops.size === total) showToast('Вітаємо! Усі штампи зібрано 🎉');
        else if (!stop.optional && mainLeft === 0) showToast('Основний маршрут пройдено! 🎉');
        else showToast(`Штамп «${stop.name}» отримано`);
    }
    savePassport();
    renderPassport();
    renderStopsList();
}

function getPassportRank(n, total) {
    if (n === 0) return 'Мандрівник-початківець';
    if (n === total) return 'Хранитель стежок';
    if (n >= 5) return 'Дослідник громади';
    if (n >= 3) return 'Подорожній';
    return 'Перші кроки';
}

function renderPassport() {
    const total = routeStops.length;
    const n = visitedStops.size;
    const set = (id, fn) => { const el = document.getElementById(id); if (el) fn(el); };

    set('passport-count', el => { el.textContent = `${n} з ${total}`; });
    set('passport-rank', el => { el.textContent = getPassportRank(n, total); });
    set('passport-fill', el => { el.style.width = `${Math.round(n / total * 100)}%`; });
    set('passport-bar', el => { el.setAttribute('aria-valuemax', String(total)); el.setAttribute('aria-valuenow', String(n)); });
    set('passport-msg', el => {
        const nextMain = routeStops.find(s => !s.optional && !visitedStops.has(s.id));
        const extrasLeft = routeStops.filter(s => s.optional && !visitedStops.has(s.id)).length;
        if (n === 0) el.textContent = 'Поки що порожньо. Оберіть зупинку на карті, вирушайте в дорогу й збирайте штампи!';
        else if (n === total) el.textContent = 'Усі локації відвідано — ви справжній знавець громади!';
        else if (nextMain) el.textContent = `Далі за маршрутом: ${nextMain.name}.`;
        else el.textContent = `Основний маршрут пройдено! Залишилось додаткових заїздів: ${extrasLeft}.`;
    });
    set('passport-stamps', el => {
        el.innerHTML = routeStops.map(s => {
            const v = visitedStops.has(s.id);
            const tilt = s.id % 2 ? -7 : 6;
            return `
                <button type="button" class="stamp ${v ? 'visited' : ''}" data-id="${s.id}" style="--tilt:${tilt}deg" aria-label="${esc(s.name)}: ${v ? 'відвідано' : 'ще не відвідано'}">
                    <span class="stamp-ring">${s.id}</span>
                    <span class="stamp-name">${esc(s.name)}</span>
                    <span class="stamp-state">${v ? 'Відвідано' : 'Ще не був'}</span>
                    ${s.optional ? '<span class="stamp-extra">додатково</span>' : ''}
                </button>`;
        }).join('');
    });
    document.querySelectorAll('.map-node').forEach(node => {
        node.classList.toggle('visited', visitedStops.has(parseInt(node.getAttribute('data-id'))));
    });
}

function setupPassport() {
    document.getElementById('passport-stamps').addEventListener('click', (e) => {
        const b = e.target.closest('.stamp');
        if (b) { const id = parseInt(b.getAttribute('data-id')); selectStop(id); openLocationMenu(id); }
    });
    document.getElementById('passport-reset').addEventListener('click', () => {
        if (!visitedStops.size) return;
        if (!confirm('Скинути всі позначки в паспорті?')) return;
        visitedStops.clear();
        savePassport();
        renderPassport();
        renderStopsList();
        showToast('Паспорт очищено');
    });
}

// ---------- Друк маршруту ----------
function printRoute() {
    const checked = Array.from(document.querySelectorAll('.planner-checkbox:checked'));
    if (!checked.length) { showToast('Спочатку оберіть хоча б один пункт'); return; }
    const duration = document.getElementById('total-duration').textContent;
    const items = checked.map(cb => {
        const m = cb.value.match(/^(\d+)\.\s/);
        return { label: cb.value, mins: cb.getAttribute('data-mins'), stop: m ? routeStops.find(s => s.id === parseInt(m[1])) : null };
    });
    document.getElementById('print-sheet').innerHTML = `
        <h1>Мій маршрут «Стежками дубів та в’язів»</h1>
        <p class="ps-meta">Орієнтовний час: ${esc(duration)} (разом із переїздами) • Пунктів: ${items.length}</p>
        <ol>${items.map(it => `
            <li>
                <div class="ps-title">${esc(it.label)}<span>≈ ${esc(it.mins)} хв</span></div>
                ${it.stop ? `<p>${esc(it.stop.subtitle)}</p><p><b>Як дістатися:</b> ${esc(it.stop.howToGet)}</p><p><b>Порада:</b> ${esc(it.stop.tip)}</p>` : ''}
            </li>`).join('')}
        </ol>
        <div class="ps-note">Перед виїздом перевірте актуальну безпекову ситуацію в регіоні (повітряні тривоги, повідомлення обласної військової адміністрації) та заздалегідь домовтеся про відвідини з місцевими старостами.</div>
        <p class="ps-foot">Дубов’язівська селищна громада • Матеріали підготовлено за відкритими джерелами • ${new Date().toLocaleDateString('uk-UA')}</p>`;
    window.print();
}

document.getElementById('print-route-btn').addEventListener('click', printRoute);

function showToast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.remove('opacity-0');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.add('opacity-0'), 3000);
}

function toggleMobileMenu(force) {
    const menu = document.getElementById('mobile-menu');
    const btn = document.getElementById('menu-btn');
    const open = typeof force === 'boolean' ? force : menu.classList.contains('hidden');
    menu.classList.toggle('hidden', !open);
    btn.setAttribute('aria-expanded', String(open));
    btn.setAttribute('aria-label', open ? 'Закрити меню' : 'Відкрити меню');
    btn.innerHTML = `<i data-lucide="${open ? 'x' : 'menu'}" class="w-5 h-5"></i>`;
    lucide.createIcons();
}

function mapsUrl(stop) {
    if (stop.mapQuery) return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(stop.mapQuery)}`;
    const m = stop.coords.match(/(\d+\.\d+)\D+(\d+\.\d+)/);
    return m
        ? `https://www.google.com/maps/search/?api=1&query=${m[1]},${m[2]}`
        : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(stop.name + ' Конотопський район Сумська область')}`;
}

function findPlannerCheckbox(stop) {
    return Array.from(document.querySelectorAll('.planner-checkbox')).find(c => c.value.startsWith(`${stop.id}.`));
}

function renderStopsList() {
    const listContainer = document.getElementById('stops-list');
    listContainer.innerHTML = '';

    const filteredStops = routeStops.filter(stop => {
        if (currentFilter === 'all') return true;
        return stop.categories.includes(currentFilter);
    });

    if (filteredStops.length === 0) {
        listContainer.innerHTML = `<p class="text-sm text-stone-500 p-4 bg-white rounded-2xl border border-stone-200">За обраним фільтром зупинок не знайдено.</p>`;
        return;
    }

    filteredStops.forEach(stop => {
        const isActive = stop.id === activeStopId;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `w-full text-left p-3.5 sm:p-4 rounded-2xl border transition-all flex items-center justify-between gap-3 ${
            isActive 
            ? 'bg-forest-800 text-white border-forest-800 shadow-md' 
            : 'bg-white text-forest-900 border-stone-200/90 hover:border-amberOak-500'
        }`;

        btn.innerHTML = `
            <div class="flex items-center gap-3.5">
                <span class="w-8 h-8 rounded-xl flex items-center justify-center font-heading font-bold text-sm shrink-0 ${
                    isActive ? 'bg-amberOak-500 text-white' : 'bg-forest-50 text-forest-800'
                }">${stop.id}</span>
                <div>
                    <div class="font-heading font-bold text-sm sm:text-base">${stop.name}${stop.optional ? `<span class="ml-2 align-middle px-1.5 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wide ${isActive ? 'bg-amberOak-500 text-white' : 'bg-amberOak-100 text-amberOak-600'}">додатково</span>` : ''}${visitedStops.has(stop.id) ? '<span class="ml-1.5" title="Відвідано" aria-label="Відвідано">✓</span>' : ''}</div>
                    <div class="text-xs ${isActive ? 'text-forest-100/80' : 'text-stone-500'}">${stop.subtitle}</div>
                </div>
            </div>
            <span class="text-xs font-medium px-2.5 py-1 rounded-lg shrink-0 ${
                isActive ? 'bg-forest-700 text-amberOak-100' : 'bg-stone-100 text-stone-600'
            }">${stop.durationText}</span>
        `;

        btn.addEventListener('click', () => {
            selectStop(stop.id);
            if (window.matchMedia('(max-width: 1023px)').matches) {
                document.getElementById('stop-detail-card').scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        });

        listContainer.appendChild(btn);
    });
}

function selectStop(id) {
    activeStopId = id;
    
    document.querySelectorAll('.map-node').forEach(node => {
        const nodeId = parseInt(node.getAttribute('data-id'));
        const pulse = document.getElementById(`pulse-${nodeId}`);
        const mainCircle = node.querySelectorAll('circle')[1];
        
        if (nodeId === id) {
            node.classList.add('active');
            if (pulse) pulse.classList.remove('hidden');
            if (mainCircle) mainCircle.setAttribute('fill', '#C87D32');
        } else {
            node.classList.remove('active');
            if (pulse) pulse.classList.add('hidden');
            if (mainCircle) mainCircle.setAttribute('fill', '#2A4E3B');
        }
    });

    renderStopsList();
    renderStopDetail(id);
}

function renderStopDetail(id) {
    const stop = routeStops.find(s => s.id === id);
    if (!stop) return;

    const card = document.getElementById('stop-detail-card');
    card.classList.remove('fade-in');
    void card.offsetWidth;
    card.classList.add('fade-in');

    const highlightsHTML = stop.highlights.map(item => `
        <li class="flex items-start gap-2.5 text-sm text-stone-700">
            <i data-lucide="check-circle" class="w-4 h-4 text-amberOak-500 shrink-0 mt-0.5"></i>
            <span>${item}</span>
        </li>
    `).join('');

    const transportHTML = stop.transport.map(t => `
        <span class="px-2.5 py-1 rounded-lg bg-stone-100 text-stone-700 text-xs font-medium">${t}</span>
    `).join('');

    card.innerHTML = `
        <div onclick="openLocationMenu(${stop.id})" class="relative h-52 sm:h-60 bg-forest-900 cursor-pointer group overflow-hidden">
            <img loading="lazy" decoding="async" src="${stop.gallery[0].url}" alt="${stop.name}" onerror="handleImgError(this, '${stop.name}', '${stop.badge}')" class="w-full h-full object-cover opacity-90 group-hover:scale-105 group-hover:opacity-100 transition-all duration-500">
            <div class="absolute inset-0 bg-gradient-to-t from-forest-900 via-forest-900/40 to-transparent"></div>
            
            <div class="absolute top-4 left-5 right-5 flex items-center justify-between gap-2">
                <span class="px-3 py-1 rounded-full bg-amberOak-500 text-white text-xs font-bold shadow-sm">
                    Зупинка #${stop.id} • ${stop.badge}
                </span>
                <span class="px-3 py-1 rounded-full bg-black/55 backdrop-blur-sm text-white text-xs font-semibold flex items-center gap-1.5 group-hover:bg-amberOak-500 transition-colors">
                    <i data-lucide="camera" class="w-3.5 h-3.5"></i>
                    <span>${stop.noPhotos ? 'Фото скоро' : stop.gallery.length + ' фото'}</span>
                </span>
            </div>

            <div class="absolute bottom-4 left-6 right-6 text-white">
                <h3 class="font-heading font-extrabold text-2xl sm:text-3xl mb-0.5">${stop.name}</h3>
                <p class="text-forest-100/95 text-xs sm:text-sm">${stop.subtitle}</p>
            </div>
        </div>

        <div class="p-6 sm:p-7 space-y-6">
            <div>
                <h4 class="font-heading font-bold text-xs uppercase tracking-wider text-stone-400 mb-2">Історична довідка</h4>
                <p class="text-stone-700 text-sm sm:text-base leading-relaxed">
                    ${stop.historyNote}
                </p>
            </div>

            <div>
                <h4 class="font-heading font-bold text-xs uppercase tracking-wider text-stone-400 mb-3">Що подивитися та чим зайнятись</h4>
                <ul class="space-y-2.5">
                    ${highlightsHTML}
                </ul>
            </div>

            <div class="p-4 rounded-2xl bg-amberOak-100/50 border border-amberOak-500/20 flex items-start gap-3">
                <i data-lucide="lightbulb" class="w-5 h-5 text-amberOak-600 shrink-0 mt-0.5"></i>
                <div>
                    <p class="text-xs sm:text-sm text-stone-700"><strong class="text-forest-900">Порада для мандрівників:</strong> ${stop.tip}</p>
                    <a href="${mapsUrl(stop)}" target="_blank" rel="noopener" class="mt-2.5 inline-flex items-center gap-1.5 text-xs font-semibold text-forest-700 hover:text-amberOak-600 transition-colors">
                        <i data-lucide="map-pin" class="w-4 h-4"></i>
                        <span>Відкрити на Google Maps</span>
                    </a>
                </div>
            </div>

            <div class="pt-4 border-t border-stone-100 flex flex-wrap items-center justify-between gap-3">
                <div class="flex items-center gap-2">
                    <span class="text-xs text-stone-500">Доступність:</span>
                    ${transportHTML}
                </div>
                <div class="flex items-center gap-2">
                    <button type="button" onclick="openLocationMenu(${stop.id})" class="px-4 py-2.5 rounded-xl bg-amberOak-500 hover:bg-amberOak-600 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-colors">
                        <i data-lucide="images" class="w-4 h-4"></i>
                        <span>Відкрити галерею</span>
                    </button>
                    <button type="button" onclick="prevStop()" class="p-2.5 rounded-xl border border-stone-200 hover:bg-stone-50 text-stone-700" title="Попередня зупинка">
                        <i data-lucide="chevron-left" class="w-4 h-4"></i>
                    </button>
                    <button type="button" onclick="nextStop()" class="p-2.5 rounded-xl bg-forest-50 hover:bg-forest-100 text-forest-800 text-xs font-bold flex items-center gap-1" title="Наступна зупинка">
                        <i data-lucide="chevron-right" class="w-4 h-4"></i>
                    </button>
                </div>
            </div>
        </div>
    `;

    lucide.createIcons();
}

function nextStop() {
    const nextId = activeStopId < routeStops.length ? activeStopId + 1 : 1;
    selectStop(nextId);
}

function prevStop() {
    const prevId = activeStopId > 1 ? activeStopId - 1 : routeStops.length;
    selectStop(prevId);
}

function setupMapInteractions() {
    document.querySelectorAll('.map-node').forEach(node => {
        const id = parseInt(node.getAttribute('data-id'));
        const stop = routeStops.find(x => x.id === id);
        node.setAttribute('role', 'button');
        node.setAttribute('tabindex', '0');
        node.setAttribute('aria-label', `Зупинка ${id}: ${stop ? stop.name : ''}`);
        const activate = () => { selectStop(id); openLocationMenu(id); };
        node.addEventListener('click', activate);
        node.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(); }
        });
    });
}

function openLocationMenu(id) {
    const stop = routeStops.find(s => s.id === id);
    if (!stop) return;

    drawerStopId = id;
    currentGalleryIndex = 0;
    selectStop(id);
    renderDrawerContent(stop);

    const drawer = document.getElementById('location-drawer');
    const backdrop = document.getElementById('drawer-backdrop');
    const panel = document.getElementById('drawer-panel');

    if (drawer.classList.contains('hidden')) lastFocusedEl = document.activeElement;
    drawer.classList.remove('hidden');
    document.body.style.overflow = 'hidden';

    requestAnimationFrame(() => {
        backdrop.classList.remove('opacity-0');
        panel.classList.remove('translate-x-full');
        document.getElementById('drawer-close-btn').focus({ preventScroll: true });
    });
}

function closeLocationMenu() {
    const drawer = document.getElementById('location-drawer');
    if (drawer.classList.contains('hidden')) return;

    const backdrop = document.getElementById('drawer-backdrop');
    const panel = document.getElementById('drawer-panel');

    backdrop.classList.add('opacity-0');
    panel.classList.add('translate-x-full');
    document.body.style.overflow = '';

    setTimeout(() => {
        drawer.classList.add('hidden');
        if (lastFocusedEl && lastFocusedEl.focus) lastFocusedEl.focus({ preventScroll: true });
    }, 320);
}

function navigateDrawer(direction) {
    let nextId = drawerStopId + direction;
    if (nextId > routeStops.length) nextId = 1;
    if (nextId < 1) nextId = routeStops.length;
    
    drawerStopId = nextId;
    currentGalleryIndex = 0;
    selectStop(nextId);
    const stop = routeStops.find(s => s.id === nextId);
    renderDrawerContent(stop);
    document.getElementById('drawer-content').scrollTop = 0;
}

function stepGalleryPhoto(direction) {
    const stop = routeStops.find(s => s.id === drawerStopId);
    if (!stop) return;

    let newIdx = currentGalleryIndex + direction;
    if (newIdx >= stop.gallery.length) newIdx = 0;
    if (newIdx < 0) newIdx = stop.gallery.length - 1;
    setDrawerPhoto(newIdx);
}

function setDrawerPhoto(index) {
    const stop = routeStops.find(s => s.id === drawerStopId);
    if (!stop || !stop.gallery[index]) return;

    currentGalleryIndex = index;
    const mainImg = document.getElementById('drawer-main-photo');
    const mainCaption = document.getElementById('drawer-main-caption');
    const counterEl = document.getElementById('drawer-photo-counter');
    
    mainImg.src = stop.gallery[index].url;
    mainImg.alt = stop.gallery[index].caption;
    mainImg.onerror = () => handleImgError(mainImg, stop.name, stop.badge);
    mainCaption.textContent = stop.gallery[index].caption;
    if (counterEl) counterEl.textContent = stop.noPhotos ? '' : `${index + 1} / ${stop.gallery.length}`;

    document.querySelectorAll('.drawer-thumb').forEach((thumb, idx) => {
        if (idx === index) {
            thumb.classList.add('ring-2', 'ring-amberOak-500', 'opacity-100');
            thumb.classList.remove('opacity-65');
        } else {
            thumb.classList.remove('ring-2', 'ring-amberOak-500', 'opacity-100');
            thumb.classList.add('opacity-65');
        }
    });
}

function renderDrawerContent(stop) {
    document.getElementById('drawer-stop-badge').textContent = `Зупинка #${stop.id} • ${stop.badge}`;
    document.getElementById('drawer-coords').textContent = `📍 ${stop.coords}`;
    document.getElementById('drawer-footer-title').textContent = stop.name;
    document.getElementById('drawer-footer-time').textContent = `Рекомендований час огляду: ${stop.durationText}`;

    const addBtn = document.getElementById('drawer-add-route-btn');
    const syncAddBtn = () => {
        const cb = findPlannerCheckbox(stop);
        addBtn.querySelector('span').textContent = cb && cb.checked ? 'Уже в маршруті — прибрати' : 'Додати до мого маршруту';
    };
    syncAddBtn();
    addBtn.onclick = () => {
        const cb = findPlannerCheckbox(stop);
        if (!cb) return;
        cb.checked = !cb.checked;
        calculateDuration();
        syncAddBtn();
        showToast(cb.checked ? `«${stop.name}» додано до вашого маршруту` : `«${stop.name}» прибрано з маршруту`);
    };

    const visBtn = document.getElementById('drawer-visited-btn');
    const syncVisBtn = () => {
        const v = visitedStops.has(stop.id);
        visBtn.querySelector('span').textContent = v ? 'Відвідано — скасувати' : 'Я тут був';
        visBtn.classList.toggle('bg-forest-800', v);
        visBtn.classList.toggle('text-white', v);
        visBtn.classList.toggle('text-forest-800', !v);
    };
    syncVisBtn();
    visBtn.onclick = () => { toggleVisited(stop.id); syncVisBtn(); };

    const galleryThumbsHTML = stop.gallery.map((img, idx) => `
        <button type="button" onclick="setDrawerPhoto(${idx})" class="drawer-thumb relative h-16 sm:h-20 rounded-xl overflow-hidden bg-forest-900 border border-stone-200 ${idx === 0 ? 'ring-2 ring-amberOak-500 opacity-100' : 'opacity-65 hover:opacity-100'} transition-all">
            <img loading="lazy" decoding="async" src="${img.url}" alt="${img.caption}" onerror="handleImgError(this, '${stop.name}', 'Фото')" class="w-full h-full object-cover">
        </button>
    `).join('');

    const sightsHTML = stop.museumsAndSights.map((sight, idx) => `
        <div class="bg-white rounded-2xl border border-stone-200/90 overflow-hidden shadow-sm hover:shadow-md transition-all flex flex-col sm:flex-row group">
            <div onclick="previewSightPhoto(${stop.id}, ${idx})" class="sm:w-44 h-44 sm:h-auto shrink-0 relative bg-forest-900 cursor-pointer overflow-hidden" title="Натисніть, щоб відкрити фото у галереї">
                <img loading="lazy" decoding="async" src="${sight.image}" alt="${sight.title}" onerror="handleImgError(this, '${sight.title.replace(/'/g, '')}', '${sight.type}')" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300">
                <span class="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-forest-900/85 backdrop-blur-sm text-amberOak-100 text-[11px] font-semibold">
                    ${sight.type}
                </span>
                <span class="absolute bottom-2 right-2 p-1.5 rounded-lg bg-black/55 text-white opacity-90 group-hover:bg-amberOak-500 transition-colors">
                    <i data-lucide="maximize-2" class="w-3.5 h-3.5"></i>
                </span>
            </div>
            <div class="p-4 sm:p-5 flex flex-col justify-between flex-1">
                <div>
                    <h4 class="font-heading font-bold text-base text-forest-900 mb-1.5">${sight.title}</h4>
                    <p class="text-xs sm:text-sm text-stone-600 leading-relaxed mb-3">${sight.desc}</p>
                </div>
                <div class="flex flex-wrap items-center gap-3 pt-2 border-t border-stone-100">
                    <button type="button" onclick="previewSightPhoto(${stop.id}, ${idx})" class="text-xs font-semibold text-forest-800 hover:text-amberOak-600 flex items-center gap-1 transition-colors">
                        <i data-lucide="image" class="w-3.5 h-3.5"></i>
                        <span>Дивитись велике фото</span>
                    </button>
                    <a href="https://www.google.com/search?tbm=isch&q=${encodeURIComponent(sight.title + ' ' + stop.name + ' Конотопський район')}" target="_blank" rel="noopener noreferrer" class="text-xs font-semibold text-amberOak-600 hover:text-amberOak-700 flex items-center gap-1 transition-colors ml-auto">
                        <span>Ще фото в Google</span>
                        <i data-lucide="external-link" class="w-3 h-3"></i>
                    </a>
                </div>
            </div>
        </div>
    `).join('');

    const contentContainer = document.getElementById('drawer-content');
    contentContainer.innerHTML = `
        <div>
            <h2 class="font-heading font-extrabold text-2xl sm:text-3xl text-forest-900 mb-1">${stop.name}</h2>
            <p class="text-stone-600 text-sm sm:text-base">${stop.subtitle}</p>
        </div>

        <div class="space-y-2.5">
            <div class="relative h-60 sm:h-80 rounded-2xl overflow-hidden bg-forest-900 shadow-sm group">
                <img id="drawer-main-photo" src="${stop.gallery[0].url}" alt="${stop.name}" onerror="handleImgError(this, '${stop.name}', '${stop.badge}')" class="w-full h-full object-cover transition-all duration-300">
                
                <span id="drawer-photo-counter" class="absolute top-3 right-3 px-2.5 py-1 rounded-lg bg-black/60 backdrop-blur-sm text-white text-xs font-semibold">
                    ${stop.noPhotos ? '' : '1 / ' + stop.gallery.length}
                </span>

                <button type="button" onclick="stepGalleryPhoto(-1)" class="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/50 hover:bg-amberOak-500 text-white flex items-center justify-center backdrop-blur-sm transition-colors" title="Попереднє фото">
                    <i data-lucide="chevron-left" class="w-5 h-5"></i>
                </button>
                <button type="button" onclick="stepGalleryPhoto(1)" class="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/50 hover:bg-amberOak-500 text-white flex items-center justify-center backdrop-blur-sm transition-colors" title="Наступне фото">
                    <i data-lucide="chevron-right" class="w-5 h-5"></i>
                </button>

                <div class="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-4 pt-10">
                    <p id="drawer-main-caption" class="text-white text-xs sm:text-sm font-medium">${stop.gallery[0].caption}</p>
                </div>
            </div>

            <div class="grid grid-cols-3 gap-2.5">
                ${galleryThumbsHTML}
            </div>
        </div>

        <div class="bg-white rounded-2xl p-5 border border-stone-200/80">
            <h3 class="font-heading font-bold text-xs uppercase tracking-wider text-amberOak-600 mb-2 flex items-center gap-1.5">
                <i data-lucide="book-open" class="w-4 h-4"></i>
                <span>Історія та атмосфера локації</span>
            </h3>
            <p class="text-stone-700 text-sm leading-relaxed">${stop.historyNote}</p>
        </div>

        <div class="space-y-3.5">
            <div class="flex items-center justify-between">
                <h3 class="font-heading font-extrabold text-lg sm:text-xl text-forest-900 flex items-center gap-2">
                    <i data-lucide="landmark" class="w-5 h-5 text-amberOak-500"></i>
                    <span>Музеї, пам’ятки та цікаві місця</span>
                </h3>
                <span class="text-xs font-semibold text-stone-500">${stop.museumsAndSights.length} об’єкти</span>
            </div>
            <div class="space-y-3.5">
                ${sightsHTML}
            </div>
        </div>

        <div class="bg-forest-50 rounded-2xl p-5 border border-forest-100 space-y-3">
            <div class="flex items-start gap-2.5 text-xs sm:text-sm text-forest-900">
                <i data-lucide="navigation" class="w-4 h-4 text-forest-700 shrink-0 mt-0.5"></i>
                <div>
                    <strong>Як дістатися:</strong> <span class="text-stone-700">${stop.howToGet}</span>
                </div>
            </div>
            <div class="flex items-start gap-2.5 text-xs sm:text-sm text-forest-900">
                <i data-lucide="lightbulb" class="w-4 h-4 text-amberOak-600 shrink-0 mt-0.5"></i>
                <div>
                    <strong>Порада мандрівнику:</strong> <span class="text-stone-700">${stop.tip}</span>
                </div>
            </div>
        </div>
    `;

    lucide.createIcons();
}

function previewSightPhoto(stopId, sightIdx) {
    const stop = routeStops.find(s => s.id === stopId);
    if (!stop || !stop.museumsAndSights[sightIdx]) return;

    const sight = stop.museumsAndSights[sightIdx];
    const mainImg = document.getElementById('drawer-main-photo');
    const mainCaption = document.getElementById('drawer-main-caption');
    const counterEl = document.getElementById('drawer-photo-counter');

    mainImg.src = sight.image;
    mainImg.alt = sight.title;
    mainImg.onerror = () => handleImgError(mainImg, sight.title, sight.type);
    mainCaption.textContent = `${sight.type}: ${sight.title}`;
    if (counterEl) counterEl.textContent = sight.type;

    document.querySelectorAll('.drawer-thumb').forEach(thumb => {
        thumb.classList.remove('ring-2', 'ring-amberOak-500', 'opacity-100');
        thumb.classList.add('opacity-65');
    });

    document.getElementById('drawer-content').scrollTo({ top: 0, behavior: 'smooth' });
}

function setupFilters() {
    const allBtn = document.querySelector('.filter-btn[data-filter="all"]');
    if (allBtn) allBtn.textContent = `Усі локації (${routeStops.length})`;
    const buttons = document.querySelectorAll('.filter-btn');
    buttons.forEach(b => b.setAttribute('aria-pressed', String(b.classList.contains('active'))));
    buttons.forEach(btn => {
        btn.addEventListener('click', () => {
            buttons.forEach(b => {
                b.classList.remove('bg-forest-800', 'text-white');
                b.classList.add('bg-white', 'text-stone-700', 'border', 'border-stone-200');
            });
            btn.classList.remove('bg-white', 'text-stone-700', 'border', 'border-stone-200');
            btn.classList.add('bg-forest-800', 'text-white');

            buttons.forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
            currentFilter = btn.getAttribute('data-filter');
            renderStopsList();

            const matching = routeStops.filter(s => currentFilter === 'all' || s.categories.includes(currentFilter));
            if (matching.length > 0 && !matching.some(s => s.id === activeStopId)) {
                selectStop(matching[0].id);
            }
        });
    });
}

function renderPlannerChecklist() {
    const container = document.getElementById('planner-checklist');
    const allItems = [
        ...routeStops.map(s => ({ id: `stop-${s.id}`, name: `${s.id}. ${s.name}`, durationMinutes: s.durationMinutes, isExtra: false, isOptional: !!s.optional })),
        ...extraActivities
    ];

    container.innerHTML = allItems.map(item => `
        <label class="flex items-center justify-between p-3 rounded-2xl border border-stone-100 hover:bg-forest-50/60 cursor-pointer transition-colors">
            <div class="flex items-center gap-3">
                <input type="checkbox" value="${item.name}" data-mins="${item.durationMinutes}" ${item.isOptional ? '' : 'checked'} 
                       class="planner-checkbox w-5 h-5 rounded-md accent-forest-800 cursor-pointer">
                <span class="text-sm font-medium text-stone-800">${item.name}</span>
            </div>
            <span class="text-xs font-semibold px-2.5 py-1 rounded-lg ${item.isExtra ? 'bg-amberOak-100 text-amberOak-600' : 'bg-stone-100 text-stone-600'}">
                +${item.durationMinutes} хв
            </span>
        </label>
    `).join('');

    const checkboxes = document.querySelectorAll('.planner-checkbox');
    checkboxes.forEach(cb => cb.addEventListener('change', calculateDuration));
    calculateDuration();
}

function calculateDuration() {
    const checkboxes = document.querySelectorAll('.planner-checkbox:checked');
    let totalMins = 0;
    checkboxes.forEach(cb => {
        totalMins += parseInt(cb.getAttribute('data-mins'));
    });

    if (checkboxes.length > 1) {
        totalMins += 45;
    }

    const hours = Math.floor(totalMins / 60);
    const mins = totalMins % 60;

    document.getElementById('selected-count').textContent = checkboxes.length;
    document.getElementById('total-duration').textContent = 
        totalMins === 0 ? '0 хв' : `${hours > 0 ? hours + ' год ' : ''}${mins > 0 ? mins + ' хв' : ''}`;
}

document.getElementById('transfer-to-form-btn').addEventListener('click', () => {
    const selected = Array.from(document.querySelectorAll('.planner-checkbox:checked')).map(cb => cb.value);
    const msgField = document.getElementById('userMessage');
    const durationText = document.getElementById('total-duration').textContent;

    msgField.value = `Мій обраний маршрут (${durationText}):\n— ` + selected.join('\n— ');
    document.getElementById('booking').scrollIntoView({ behavior: 'smooth' });
});

document.getElementById('copy-route-btn').addEventListener('click', async () => {
    const selected = Array.from(document.querySelectorAll('.planner-checkbox:checked')).map(cb => cb.value);
    if (!selected.length) { showToast('Спочатку оберіть хоча б один пункт'); return; }
    const duration = document.getElementById('total-duration').textContent;
    const text = `Мій маршрут «Стежками дубів та в’язів» (орієнтовно ${duration}):\n` + selected.map(v => '— ' + v).join('\n');
    try {
        await navigator.clipboard.writeText(text);
    } catch (err) {
        const ta = document.createElement('textarea');
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
    }
    showToast('Маршрут скопійовано — можна надіслати друзям');
});

function setupForm() {
    const form = document.getElementById('tour-form');
    const successBox = document.getElementById('form-success-msg');
    const successDetails = document.getElementById('success-details');
    const submitBtn = document.getElementById('submit-btn');

    const done = (text) => {
        successDetails.textContent = text;
        successBox.classList.remove('hidden');
        form.reset();
    };

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const data = {
            type: document.querySelector('input[name="requestType"]:checked').value,
            name: document.getElementById('userName').value.trim(),
            contact: document.getElementById('userContact').value.trim(),
            transport: document.getElementById('transportSelect').value,
            message: document.getElementById('userMessage').value.trim()
        };
        const summary = `${data.name}, ваш запит («${data.type}», формат: ${data.transport}) передано координаторам маршруту. Ми зв’яжемось за контактом: ${data.contact}.`;

        if (FORM_CONFIG.endpoint) {
            submitBtn.disabled = true;
            try {
                const res = await fetch(FORM_CONFIG.endpoint, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
                    body: JSON.stringify(data)
                });
                if (!res.ok) throw new Error('HTTP ' + res.status);
                done(summary);
            } catch (err) {
                showToast('Не вдалося надіслати заявку. Спробуйте ще раз трохи пізніше.');
            } finally {
                submitBtn.disabled = false;
            }
            return;
        }

        if (FORM_CONFIG.email) {
            const body = `Тип: ${data.type}\nІм’я: ${data.name}\nКонтакт: ${data.contact}\nТранспорт: ${data.transport}\n\n${data.message}`;
            window.location.href = `mailto:${FORM_CONFIG.email}?subject=${encodeURIComponent('Заявка: ' + data.type)}&body=${encodeURIComponent(body)}`;
            done('Відкрилась ваша поштова програма — натисніть «Надіслати», щоб завершити заявку.');
            return;
        }

        console.info('Заявка (демо-режим, ендпоїнт не налаштовано):', data);
        done(summary);
    });
}
