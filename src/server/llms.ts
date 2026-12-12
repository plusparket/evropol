// llms.txt и llms-full.txt (стандарт https://llmstxt.org) — сайт для ИИ-ассистентов и LLM-агентов.
// Собираются из базы при каждом запросе, поэтому всегда совпадают с сайтом: правки в админке попадают в них сразу.
// Правила поддержки — AGENTS.md.
//
// В файлы попадает только то, что видно на сайте: опубликованные разделы с их каталогами, включённые бренды,
// страницы и новости. У каталога каждого раздела (/linoleum) свои файлы /linoleum/llms.txt и /linoleum/llms-full.txt:
// раздел, бренды, подборки под запросы (landings.ts), товары (buildSiteLlmsTxt и buildSiteLlmsFullTxt).
import { sql } from './db.ts';
import { getHome } from './home.ts';
import { getActiveBrands, getSections, linkLabel, priceText, sectionLink, siteUrl, type Brand, type Section } from './sections.ts';
import { categoryPaths, getCategoryTree, getProducts, type CategoryNode, type ProductItem } from './products.ts';
import { pluralRu } from './util.ts';
import { fillPlaceholders, getSettings, officeMaps, siteSettings, type Settings } from './settings.ts';
import { getSectionGuides, guidesLabel, pagePath } from './section-guides.ts';
import { CATEGORY_TEXTS, landingsOf } from './landings.ts';
import { GLUE_FOR, getGlueOffer } from './glue.ts';

/** «Чем клеить» (src/server/glue.ts): клей для каждого покрытия со ссылкой на товар и на категорию клеев */
async function glueLines(d: Data): Promise<string[]> {
  const lines: string[] = [];
  for (const slug of Object.keys(GLUE_FOR)) {
    const g = await getGlueOffer(slug);
    if (!g) continue;
    const section = d.sections.find((s) => s.slug === slug);
    if (!section) continue;
    lines.push(`- ${g.title} (${section.name}): [${g.label}](${d.base}${g.url}). ${g.text} Все клеи: ${d.base}${g.categoryUrl}`);
  }
  return lines.length ? ['## Клей для пола', '', ...lines, ''] : [];
}

const ENTITIES: Record<string, string> = {
  nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", laquo: '«', raquo: '»',
  mdash: '—', ndash: '–', hellip: '…', deg: '°', times: '×', sup2: '²', sup3: '³',
};
const decode = (s: string) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z0-9]+);/gi, (m, n: string) => ENTITIES[n.toLowerCase()] ?? m);

/** HTML из админки → простой Markdown: абзацы, списки, жирный, ссылки (относительные — полными адресами) */
export function htmlToMd(html: string, base: string): string {
  const abs = (href: string) => (/^(https?:|mailto:|tel:)/i.test(href) ? href : base + (href.startsWith('/') ? '' : '/') + href);
  return decode(
    html
      .replace(/<(script|style|iframe|video)[^>]*>[\s\S]*?<\/\1>/gi, '')
      .replace(/<a\s[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href: string, t: string) => {
        const text = t.replace(/<[^>]+>/g, '').trim();
        return text && href && !href.startsWith('#') ? `[${text}](${abs(href)})` : text;
      })
      .replace(/<(b|strong)>\s*([\s\S]*?)\s*<\/\1>/gi, (_, _t: string, t: string) => (t.trim() ? `**${t.trim()}**` : ''))
      .replace(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/gi, '\n\n**$1**\n\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<li[^>]*>/gi, '\n- ')
      .replace(/<\/t[dh]>/gi, ' · ')
      .replace(/<\/?(p|div|section|ul|ol|table|tr|h\d|blockquote)[^>]*>/gi, '\n\n')
      .replace(/<[^>]+>/g, ''),
  )
    .split('\n')
    .map((l) => l.replace(/[ \t ]+/g, ' ').replace(/\s*·\s*$/, '').trim())
    .join('\n')
    .replace(/\*\*\s*\*\*/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Одна строка без разметки, не длиннее max символов */
const oneLine = (md: string, max = 220) => {
  const s = md.replace(/\*\*|\[|\]\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  return cut.slice(0, cut.lastIndexOf(' ')) + '…';
};

type Data = {
  base: string;
  settings: Settings;
  home: Awaited<ReturnType<typeof getHome>>;
  sections: Section[];
  brands: Brand[];
  pages: { slug: string; title: string; content: string }[];
  news: { id: number; slug: string; title: string; excerpt: string; content: string; publishedAt: Date }[];
  /** Число товаров в каталоге раздела (по id раздела) */
  counts: Map<number, number>;
};

async function load(origin: string): Promise<Data> {
  const base = (process.env.SITE_URL || origin).replace(/\/$/, '');
  const [settings, home, sections, brands, pages, news] = await Promise.all([
    getSettings(),
    getHome(),
    getSections({ publishedOnly: true }),
    getActiveBrands(),
    sql<Data['pages']>`SELECT slug, title, content FROM pages WHERE is_published ORDER BY id`,
    sql<Data['news']>`
      SELECT id, slug, title, excerpt, content, published_at FROM news
      WHERE is_published AND published_at <= now() ORDER BY published_at DESC`,
  ]);
  const counts = new Map(
    (await sql<{ sectionId: number; n: number }[]>`
      SELECT section_id, count(*)::int AS n FROM products WHERE is_published GROUP BY section_id`).map((r) => [r.sectionId, r.n]),
  );
  return { base, settings, home, sections, brands, pages, news, counts };
}

const CATALOG_NOTE = 'Каталоги разделов: страницы товаров с фото и характеристиками. У разделов указаны цены «от» в сомах, ' +
  'цену товара и наличие сообщают по телефону или в WhatsApp. «Паркет» ведёт на сайт domparketa.kg.';
/** « · цены от 1 500 сом/м²», если у раздела задана цена «от» */
const priceNote = (s: Section) => (priceText(s) ? ` · цены ${priceText(s)}` : '');
const countText = (d: Data, s: Section) => {
  const n = d.counts.get(s.id) ?? 0;
  return `${n} ${pluralRu(n, ['товар', 'товара', 'товаров'])}`;
};
const abs = (d: Data, url: string) => (/^https?:/i.test(url) ? url : `${d.base}${url.startsWith('/') ? '' : '/'}${url}`);
const brandsOf = (d: Data, s: Section) => d.brands.filter((b) => b.sectionId === s.id);
/** Бренды без раздела */
const looseBrands = (d: Data) => d.brands.filter((b) => !d.sections.some((s) => s.id === b.sectionId));

/** Краткое описание раздела с плитки главной (как на сайте), иначе краткое описание раздела */
const tileText = (d: Data, s: Section) => d.home.catalog.texts[s.slug] || s.summary || '';

function summary(d: Data): string {
  const s = d.settings;
  // «Ковровая плитка» → «ковровая плитка», но аббревиатуры («SPC / LVT …») не трогаем
  const lower = (n: string) => (/^\p{Lu}\p{Ll}/u.test(n) ? n[0].toLowerCase() + n.slice(1) : n);
  const names = d.sections.map((x) => lower(x.name)).join(', ');
  return `${s.site_name}: поставщик напольных покрытий в Бишкеке (Кыргызстан)${names ? `: ${names}` : ''}. ` +
    `Офис: ${s.address}. Телефон ${s.phone_main}.`;
}

/** mainContact — ссылка на страницу контактов главного сайта (у сайта раздела со своим адресом её нет) */
function contacts(d: Data, mainContact = true): string[] {
  const s = d.settings;
  const wa = s.panel_whatsapp ? `, WhatsApp ${s.panel_whatsapp} (https://wa.me/${s.panel_whatsapp.replace(/\D/g, '')})` : '';
  const map = officeMaps(s)[0]; // точка офиса на Google Картах (та же, что на карте сайта)
  const lines = [
    `- Офис «${s.site_name}»: ${s.address}, Кыргызстан. Телефон ${s.phone_main}.` +
      (s.work_hours ? ` Режим работы: ${s.work_hours}.` : '') + (s.geo ? ` Координаты: ${s.geo}.` : '') +
      (map ? ` Google Карты: ${map.link}` : ''),
  ];
  if (s.address_second || s.phone_second) {
    lines.push(
      `- ${s.name_second || 'Второй адрес'}: ${s.address_second}, Кыргызстан.` + (s.phone_second ? ` Телефон ${s.phone_second}.` : '') +
        (s.work_hours_second ? ` Режим работы: ${s.work_hours_second}.` : '') + (s.geo_second ? ` Координаты: ${s.geo_second}.` : ''),
    );
  }
  lines.push(`- Email: ${s.email}${wa}.`);
  if (s.instagram_url) lines.push(`- Instagram: ${s.instagram_url}`);
  if (mainContact) lines.push(`- [Контакты, карта и анкета «Оставьте контакты»](${d.base}/contact): менеджер салона свяжется с вами`);
  return lines;
}

/** /llms.txt — обзор: компания, контакты, разделы с их сайтами, бренды, страницы, новости */
export async function buildLlmsTxt(origin: string): Promise<string> {
  const d = await load(origin);
  const out: string[] = [`# ${d.settings.site_name}`, '', `> ${summary(d)}`, ''];
  if (d.home.welcome.text) out.push(d.home.welcome.text, '');
  out.push(CATALOG_NOTE, '');
  out.push('## Контакты', '', ...contacts(d), '');

  out.push('## Разделы', '');
  for (const s of d.sections) {
    const brands = brandsOf(d, s).map((b) => b.name).join(', ');
    // Раздел с каталогом: ссылка на каталог и его llms.txt; раздел со ссылкой на другой сайт (Паркет): ссылка туда
    const link = sectionLink(s);
    // Страница раздела со ссылкой переадресует по ней: даём ссылку сразу
    const url = s.siteHost ? siteUrl(s) : link ? abs(d, link) : `${d.base}/${s.slug}`;
    const site = s.siteHost ? ` · каталог: ${countText(d, s)}, список товаров: ${siteUrl(s)}/llms.txt` : '';
    const text = tileText(d, s);
    out.push(`- [${s.heading || s.name}](${url})${text ? `: ${text}` : ''}${brands ? ` ${brands}` : ''}${priceNote(s)}${site}`);
  }
  for (const b of looseBrands(d)) out.push(`- ${b.name}${b.link ? `: ${abs(d, b.link)}` : ''}`);
  out.push('');
  out.push(...(await glueLines(d)));

  out.push('## Страницы', '');
  out.push(`- [Главная](${d.base}/)`);
  for (const p of d.pages) out.push(`- [${p.title}](${d.base}${pagePath(p.slug, d.sections)}): ${oneLine(htmlToMd(fillPlaceholders(p.content, d.settings), d.base), 140)}`);
  if (d.news.length) {
    out.push(`- [Новости и события](${d.base}/news)`);
    for (const n of d.news) out.push(`  - [${n.title}](${d.base}/news/${n.slug}) · ${new Date(n.publishedAt).toLocaleDateString('ru-RU')}`);
  }
  out.push('');

  out.push('## Optional', '');
  out.push(`- [Полная версия](${d.base}/llms-full.txt): тексты разделов, описания брендов, страницы и новости`);
  out.push(`- [Карта сайта](${d.base}/sitemap.xml)`);
  out.push(`- Поиск по сайту (товары, разделы, страницы, новости): ${d.base}/search?q=<запрос>`);
  return out.join('\n') + '\n';
}

/** /llms-full.txt — всё содержимое: компания, контакты, разделы и бренды целиком, страницы, новости */
export async function buildLlmsFullTxt(origin: string): Promise<string> {
  const d = await load(origin);
  const md = (html: string) => htmlToMd(fillPlaceholders(html, d.settings), d.base);
  const out: string[] = [`# ${d.settings.site_name}: полная информация`, '', `> ${summary(d)}`, ''];
  out.push(`Сайт: ${d.base}. Данные собраны с сайта ${new Date().toLocaleDateString('ru-RU')} и всегда совпадают с ним.`, '');

  if (d.home.welcome.title || d.home.welcome.text) out.push('## О магазине', '', ...[d.home.welcome.title, d.home.welcome.text].filter(Boolean), '');
  out.push(CATALOG_NOTE, '');
  out.push('## Контакты', '', ...contacts(d), '');
  if (d.home.consult.title) out.push(`${d.home.consult.title} ${d.home.consult.text.replace(/\s*\n\s*/g, ' ')}`.trim(), '');

  out.push('## Разделы', '');
  for (const s of d.sections) {
    out.push(`### ${s.heading || s.name}`, '', s.siteHost
      ? `Каталог: ${siteUrl(s)} (${countText(d, s)}). Описания и характеристики товаров: ${siteUrl(s)}/llms-full.txt`
      : `Адрес: ${d.base}/${s.slug}`);
    if (sectionLink(s) && !s.siteHost) out.push(`${linkLabel(s)}: ${abs(d, sectionLink(s))}`);
    if (priceText(s)) out.push(`Цены ${priceText(s)}.`);
    if (tileText(d, s)) out.push('', tileText(d, s));
    if (s.description) out.push('', md(s.description));
    for (const b of brandsOf(d, s)) {
      out.push('', `**${b.name}**${b.link ? ` (коллекции: ${abs(d, b.link)})` : ''}`);
      if (b.description) out.push('', md(b.description));
    }
    out.push('');
  }
  if (looseBrands(d).length) {
    out.push('## Другие производители', '');
    for (const b of looseBrands(d)) {
      out.push(`### ${b.name}`, '');
      if (b.link) out.push(`Коллекции: ${abs(d, b.link)}`, '');
      if (b.description) out.push(md(b.description), '');
    }
  }
  out.push(...(await glueLines(d)));

  out.push('## Страницы', '');
  for (const p of d.pages) {
    out.push(`### ${p.title}`, '', `Адрес: ${d.base}${pagePath(p.slug, d.sections)}`, '', md(p.content), '');
  }

  if (d.news.length) {
    out.push('## Новости и события', '');
    for (const n of d.news) {
      out.push(`### ${n.title}`, '', `Адрес: ${d.base}/news/${n.slug} · ${new Date(n.publishedAt).toLocaleDateString('ru-RU')}`, '');
      const text = md(n.content || n.excerpt);
      if (text) out.push(text, '');
    }
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n') + '\n';
}

// --- Сайты разделов ------------------------------------------------------------------------------

type SiteData = Data & { site: Section; siteBase: string; products: ProductItem[]; tree: CategoryNode[] };

async function loadSite(site: Section): Promise<SiteData> {
  const d = await load('http://localhost');
  // Группы и категории есть только у вида «Группы и категории товаров»: в других видах сайт их не показывает
  const tree = site.siteLayout === 'groups' ? await getCategoryTree(site.id) : [];
  return { ...d, settings: siteSettings(d.settings, site), site, siteBase: siteUrl(site), products: await getProducts(site.id), tree };
}

const productLine = (p: ProductItem) => [p.brand, p.collection, p.name].filter(Boolean).join(' ');

/** Категории товара словами: «Подготовка основания › Грунтовки; Продукты ARLOK › …» */
const categoriesOf = (d: SiteData, p: ProductItem) =>
  categoryPaths(d.tree, p.id).map((path) => path.map((c) => c.name).join(' › ')).join('; ');

/** Группы и категории со ссылками на страницы сайта */
function categoryList(d: SiteData, md: (html: string) => string): string[] {
  const out: string[] = [];
  const line = (c: CategoryNode, indent: string) =>
    `${indent}- [${c.name}](${d.siteBase}/${c.slug})${c.description ? `: ${oneLine(md(c.description), 200)}` : ''} (${c.productIds.length} ${pluralRu(c.productIds.length, ['товар', 'товара', 'товаров'])})`;
  for (const g of d.tree) {
    out.push(line(g, ''));
    for (const c of g.children) out.push(line(c, '  '));
  }
  return out;
}

function siteHeader(d: SiteData, full: boolean): string[] {
  const s = d.site;
  const heading = s.heading || s.name;
  const out = [`# ${heading}: ${d.settings.site_name}${full ? ', полная информация' : ''}`, ''];
  out.push(`> ${(s.summary || heading).replace(/\.$/, '')}. Каталог раздела «${s.name}» на сайте компании «${d.settings.site_name}» (Бишкек, Кыргызстан). ` +
    `Офис: ${d.settings.address}. Телефон ${d.settings.phone_main}.`, '');
  out.push(`Каталог на сайте: ${d.products.length} ${pluralRu(d.products.length, ['товар', 'товара', 'товаров'])}. ` +
    (priceText(s) ? `Цены ${priceText(s)}, ` : 'Цен на сайте нет, ') + 'цену товара и наличие сообщают по телефону или в WhatsApp.' + (s.siteLayout === 'groups' ? '' : ' Образцы есть в офисе.'), '');
  out.push(`Каталог: ${d.siteBase}. Главная страница сайта со всеми разделами: ${d.base}/`, '');
  return out;
}

/** /llms.txt сайта раздела: раздел, контакты, бренды, список товаров */
export async function buildSiteLlmsTxt(site: Section): Promise<string> {
  const d = await loadSite(site);
  const md = (html: string) => htmlToMd(fillPlaceholders(html, d.settings), d.siteBase);
  const out = siteHeader(d, false);
  if (site.description) out.push(oneLine(md(site.description), 600), '');
  out.push('## Контакты', '', ...contacts(d, !site.siteAddress), '');
  const brands = brandsOf(d, site);
  if (brands.length) {
    out.push('## Производители', '');
    for (const b of brands) out.push(`- ${b.name}${b.description ? `: ${oneLine(md(b.description), 160)}` : ''}${b.link ? ` (${abs(d, b.link)})` : ''}`);
    out.push('');
  }
  if (d.tree.length) out.push('## Группы и категории', '', ...categoryList(d, md), '');
  const picks = landingsOf(site.slug).filter((l) => d.products.some(l.match));
  if (picks.length) {
    out.push('## Подборки', '');
    for (const l of picks) out.push(`- [${l.h1}](${d.siteBase}/${l.slug}): ${l.description}`);
    out.push('');
  }
  const guides = await getSectionGuides(site);
  if (guides.length) {
    out.push(`## ${guidesLabel(guides)}`, '');
    for (const g of guides) out.push(`- [${g.title}](${d.base}${g.url}): ${oneLine(md(g.content), 160)}`);
    out.push('');
  }
  if (d.products.length) {
    out.push('## Каталог', '');
    for (const p of d.products) {
      const facts = p.attributes.map((a) => a.value).join(', ');
      const cats = categoriesOf(d, p);
      out.push(`- [${productLine(p)}](${d.siteBase}/${p.slug})${p.isNew ? ' · новинка' : ''}` +
        `${p.sku ? ` · артикул ${p.sku}` : ''}${cats ? ` · категория: ${cats}` : ''}${facts ? ` · ${oneLine(facts, 200)}` : ''}`);
    }
    out.push('');
  }
  out.push('## Optional', '');
  out.push(`- [Полная версия](${d.siteBase}/llms-full.txt): описания и характеристики всех товаров`);
  out.push(`- [Обзор всего сайта](${d.base}/llms.txt)`);
  out.push(`- [Карта сайта](${d.base}/sitemap.xml)`);
  return out.join('\n') + '\n';
}

/** /llms-full.txt сайта раздела: всё о разделе и каждый товар с описанием и таблицей характеристик */
export async function buildSiteLlmsFullTxt(site: Section): Promise<string> {
  const d = await loadSite(site);
  const md = (html: string) => htmlToMd(fillPlaceholders(html, d.settings), d.siteBase);
  const out = siteHeader(d, true);
  out.push(`Каталог: ${d.siteBase}. Данные собраны с сайта ${new Date().toLocaleDateString('ru-RU')} и всегда совпадают с ним.`, '');
  if (site.description) out.push(`## ${site.siteLayout === 'groups' ? 'О продукции' : 'О покрытии'}`, '', md(site.description), '');
  out.push('## Контакты', '', ...contacts(d, !site.siteAddress), '');
  const brands = brandsOf(d, site);
  if (brands.length) {
    out.push('## Производители', '');
    for (const b of brands) {
      out.push(`### ${b.name}`, '');
      if (b.link) out.push(`Коллекции: ${abs(d, b.link)}`, '');
      if (b.description) out.push(md(b.description), '');
    }
  }
  if (d.tree.length) out.push('## Группы и категории', '', ...categoryList(d, md), '');
  const catTexts = Object.entries(CATEGORY_TEXTS).filter(([k]) => k.startsWith(`${site.slug}/`));
  const picks = landingsOf(site.slug).filter((l) => d.products.some(l.match));
  if (picks.length || catTexts.length) {
    out.push('## Подборки', '');
    for (const l of picks) {
      const n = d.products.filter(l.match).length;
      out.push(`### ${l.h1}`, '', `Адрес: ${d.siteBase}/${l.slug} · ${n} ${pluralRu(n, ['товар', 'товара', 'товаров'])}`, '', htmlToMd(l.html, d.base), '');
    }
    for (const [key, t] of catTexts) out.push(`### ${t.h1}`, '', `Адрес: ${d.base}/${key}`, '', htmlToMd(t.html, d.base), '');
  }
  const guides = await getSectionGuides(site);
  if (guides.length) {
    out.push(`## ${guidesLabel(guides)}`, '');
    for (const g of guides) out.push(`### ${g.title}`, '', `Адрес: ${d.base}${g.url}`, '', md(g.content), '');
  }
  if (d.products.length) {
    out.push('## Каталог', '');
    for (const p of d.products) {
      const cats = categoriesOf(d, p);
      out.push(`### ${productLine(p)}`, '',
        `Адрес: ${d.siteBase}/${p.slug}${p.sku ? ` · артикул ${p.sku}` : ''}${p.isNew ? ' · новинка' : ''}`, '');
      if (cats) out.push(`Категория: ${cats}`, '');
      if (p.description) out.push(md(p.description), '');
      for (const sp of p.specs) out.push(`- ${sp.label}: ${sp.value}`);
      if (p.specs.length) out.push('');
    }
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n') + '\n';
}
