// Сайт раздела: фильтры каталога применяются сразу при выборе, расчёт упаковок на странице товара.
// Обработчики через делегирование: страницы меняет ClientRouter без перезагрузки.

// Фильтры: форма GET, отправляем при каждом изменении галочки
// (сортировка в каталоге по образцу Mohawk стоит вне формы и привязана к ней атрибутом form)
document.addEventListener('change', (e) => {
  const input = e.target as HTMLInputElement;
  const form = input.form ?? input.closest<HTMLFormElement>('form');
  if (form?.matches('[data-filters]')) form.requestSubmit();
});

// Каталог по образцу Mohawk (MhCatalog.astro): кнопки, образцы цветов, форма WhatsApp в подвале
document.addEventListener('click', (e) => {
  const target = e.target as HTMLElement;

  // «Раскрыть все фильтры» / «Свернуть все фильтры»
  const expand = target.closest<HTMLButtonElement>('[data-mh-expand]');
  if (expand) {
    const open = expand.getAttribute('aria-expanded') !== 'true';
    expand.setAttribute('aria-expanded', String(open));
    expand.closest('form')?.querySelectorAll<HTMLDetailsElement>('details').forEach((d) => (d.open = open));
    return;
  }

  // «Фильтр» на телефоне открывает и закрывает панель фильтров
  const toggle = target.closest<HTMLElement>('[data-mh-filters-toggle]');
  if (toggle) {
    document.querySelector('.mhcat-body')?.classList.toggle('mh-filters-open');
    return;
  }

  // Образец цвета: меняет фото, цвет и ссылки карточки
  const sw = target.closest<HTMLButtonElement>('.mhc-sw-item');
  if (sw) {
    const card = sw.closest<HTMLElement>('[data-mhc]');
    if (!card) return;
    card.querySelectorAll('.mhc-sw-item').forEach((b) => {
      b.classList.toggle('active', b === sw);
      b.setAttribute('aria-pressed', String(b === sw));
    });
    const { href = '', img = '', name = '', wa = '', alt = '' } = sw.dataset;
    card.querySelectorAll<HTMLAnchorElement>('[data-mhc-link]').forEach((a) => (a.href = href));
    const pic = card.querySelector<HTMLImageElement>('[data-mhc-img]');
    if (pic && img) {
      pic.src = img;
      pic.alt = alt;
    }
    const label = card.querySelector('[data-mhc-name]');
    if (label) label.textContent = name;
    const waLink = card.querySelector<HTMLAnchorElement>('[data-mhc-wa]');
    if (waLink && wa) waLink.href = wa;
    return;
  }

  // Стрелки у ряда образцов: прокрутка на три образца
  const nav = target.closest<HTMLButtonElement>('.mhc-nav');
  if (nav) {
    const list = nav.parentElement?.querySelector<HTMLElement>('[data-sw-list]');
    const item = list?.querySelector<HTMLElement>('li');
    if (list && item) list.scrollBy({ left: Number(nav.dataset.sw) * (item.offsetWidth + 12) * 3, behavior: 'smooth' });
  }
});

// Стрелки неактивны у начала и конца ряда образцов
document.addEventListener(
  'scroll',
  (e) => {
    const list = e.target as HTMLElement;
    if (!(list instanceof HTMLElement) || !list.matches('[data-sw-list]')) return;
    const box = list.parentElement!;
    box.querySelector<HTMLButtonElement>('.mhc-nav--prev')!.disabled = list.scrollLeft <= 1;
    box.querySelector<HTMLButtonElement>('.mhc-nav--next')!.disabled = list.scrollLeft + list.clientWidth >= list.scrollWidth - 1;
  },
  true,
);

// Форма в подвале: имя и вопрос уходят в WhatsApp одним сообщением
document.addEventListener('submit', (e) => {
  const form = e.target as HTMLFormElement;
  if (!form.matches('[data-wa-form]')) return;
  e.preventDefault();
  const data = new FormData(form);
  const name = String(data.get('name') ?? '').trim();
  const text = String(data.get('text') ?? '').trim();
  const message = ['Здравствуйте!', name && `Меня зовут ${name}.`, text].filter(Boolean).join(' ');
  window.open(`${form.action}?text=${encodeURIComponent(message)}`, '_blank', 'noopener');
});

// На телефоне фильтры свёрнуты, пока ни один не выбран (без скрипта — всегда раскрыты)
document.addEventListener('astro:page-load', () => {
  const box = document.querySelector<HTMLDetailsElement>('[data-filters-box]');
  if (box && window.matchMedia('(max-width: 860px)').matches && !box.querySelector('input:checked')) box.open = false;
});

// На компьютере колёсико над фильтрами прокручивает только фильтры, даже когда они уже в конце или помещаются целиком:
// страница с товарами стоит на месте. Над товарами колёсико прокручивает страницу, фильтры при этом закреплены.
document.addEventListener(
  'wheel',
  (e) => {
    const box = (e.target as Element).closest?.<HTMLElement>('[data-filters-box]');
    if (!box || e.ctrlKey || !window.matchMedia('(min-width: 861px)').matches) return;
    e.preventDefault();
    const step = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? box.clientHeight : 1;
    box.scrollTop += e.deltaY * step;
  },
  { passive: false },
);

// Упаковки по площади: площадь × 1,05 (запас на подрезку) / м² в упаковке, вверх до целой.
// Результат попадает в текст сообщения WhatsApp.
const RESERVE = 1.05;
document.addEventListener('input', (e) => {
  const input = e.target as HTMLInputElement;
  const calc = input.closest<HTMLElement>('[data-calc]');
  if (!calc) return;
  const pack = Number(calc.dataset.pack);
  const area = Number(input.value.replace(',', '.'));
  const out = calc.querySelector('[data-calc-out]');
  const wa = document.querySelector<HTMLAnchorElement>('[data-wa]');
  if (!out || !pack) return;
  if (!(area > 0)) {
    out.textContent = `В упаковке ${pack.toLocaleString('ru-RU')} м². Укажите площадь, и мы посчитаем упаковки с запасом 5% на подрезку.`;
    if (wa) wa.href = `https://wa.me/${wa.dataset.waNumber}?text=${encodeURIComponent(wa.dataset.waText ?? '')}`;
    return;
  }
  const packs = Math.ceil((area * RESERVE) / pack);
  const total = Math.round(packs * pack * 100) / 100;
  const word = packs % 10 === 1 && packs % 100 !== 11 ? 'упаковка' : packs % 10 >= 2 && packs % 10 <= 4 && (packs % 100 < 10 || packs % 100 >= 20) ? 'упаковки' : 'упаковок';
  out.textContent = `${packs} ${word}, ${total.toLocaleString('ru-RU')} м² (с запасом 5%).`;
  if (wa) {
    const text = `${wa.dataset.waText} Площадь ${area.toLocaleString('ru-RU')} м², по расчёту ${packs} ${word}.`;
    wa.href = `https://wa.me/${wa.dataset.waNumber}?text=${encodeURIComponent(text)}`;
  }
});

// Блок «Чем клеить» (src/components/GlueOffer.astro): клей по площади с запасом 10% и вёдра, в которых меньше всего
// лишнего клея (при равенстве меньше вёдер). Площадь из калькулятора упаковок товара подставляется в блок сама.
const GLUE_RESERVE = 1.1;
function glueBuckets(kg: number, packs: number[]): [number, number][] {
  const sorted = [...packs].sort((a, b) => b - a);
  let best: { counts: number[]; total: number; n: number } | undefined;
  const walk = (i: number, counts: number[], total: number) => {
    if (total >= kg - 1e-9) {
      const n = counts.reduce((a, b) => a + b, 0);
      if (!best || total < best.total - 1e-9 || (Math.abs(total - best.total) < 1e-9 && n < best.n)) best = { counts: [...counts], total, n };
      return;
    }
    if (i >= sorted.length) return;
    const max = Math.ceil((kg - total) / sorted[i]);
    for (let c = i === sorted.length - 1 ? max : 0; c <= max; c++) {
      counts[i] = c;
      walk(i + 1, counts, total + c * sorted[i]);
      counts[i] = 0;
    }
  };
  walk(0, sorted.map(() => 0), 0);
  return sorted.map((p, i) => [p, best?.counts[i] ?? 0] as [number, number]).filter(([, c]) => c > 0);
}
const bucketWord = (n: number) =>
  n % 10 === 1 && n % 100 !== 11 ? 'ведро' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 'ведра' : 'вёдер';
function updateGlue(box: HTMLElement, raw: string) {
  const out = box.querySelector('[data-glue-out]');
  const wa = box.querySelector<HTMLAnchorElement>('[data-glue-wa]');
  const rate = Number(box.dataset.rate);
  const packs = (box.dataset.packs ?? '').split(',').map(Number).filter((n) => n > 0);
  const area = Number(raw.replace(',', '.'));
  const waBase = box.dataset.waText ?? '';
  const setWa = (text: string) => {
    if (wa && box.dataset.waNumber) wa.href = `https://wa.me/${box.dataset.waNumber}?text=${encodeURIComponent(text)}`;
  };
  if (!out || !rate || !packs.length) return;
  if (!(area > 0)) {
    out.textContent = `Укажите площадь, и мы посчитаем клей и вёдра (${packs.map((p) => p.toLocaleString('ru-RU')).join(', ')} кг) с запасом 10%.`;
    setWa(waBase);
    return;
  }
  const kg = Math.round(area * rate * GLUE_RESERVE * 10) / 10;
  const list = glueBuckets(kg, packs).map(([p, c]) => `${c} ${bucketWord(c)} по ${p.toLocaleString('ru-RU')} кг`).join(' и ');
  out.textContent = `Нужно около ${kg.toLocaleString('ru-RU')} кг с запасом 10%: ${list}.`;
  setWa(`${waBase} Площадь ${area.toLocaleString('ru-RU')} м², по расчёту ${list}.`);
}
document.addEventListener('input', (e) => {
  const input = e.target as HTMLInputElement;
  const own = input.closest<HTMLElement>('[data-glue]');
  if (own) return updateGlue(own, input.value);
  // Площадь из калькулятора упаковок товара: та же площадь в блоке клея
  if (!input.closest('[data-calc]')) return;
  document.querySelectorAll<HTMLElement>('[data-glue]').forEach((box) => {
    const field = box.querySelector<HTMLInputElement>('[data-glue-area]');
    if (field) field.value = input.value;
    updateGlue(box, input.value);
  });
});
