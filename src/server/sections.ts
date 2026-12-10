// Разделы сайта (Линолеум, Ковролин …) и бренды в них.
// Раздел ведёт либо на свой каталог на главном сайте (/linoleum, поле site_host не пустое, товары —
// src/server/products.ts), либо на любой другой адрес (поле link, например «Паркет» → domparketa.kg/parquet).
import { sql } from './db.ts';

export type Section = {
  id: number; slug: string; name: string; heading: string; summary: string; description: string; image: string;
  link: string; linkLabel: string; seoTitle: string; seoDescription: string; sortOrder: number; isPublished: boolean;
  /** Старый адрес сайта раздела без http:// (vinyl.localhost): с него переадресация на /vinyl. Не пусто — у раздела есть каталог */
  siteHost: string;
  /** Основной цвет сайта раздела; пусто — зелёный логотипа */
  siteColor: string;
  /**
   * Вид главной сайта раздела: '' — фото и блоки, 'catalog' — сразу каталог с фильтрами слева, без других разделов,
   * 'groups' — группы и категории товаров, как на сайте Forbo Eurocol (категории — в «Категориях товаров» админки)
   */
  siteLayout: string;
  /** Адрес на сайте раздела вместо адреса офиса; пусто — адрес из настроек */
  siteAddress: string;
  /** Цена «от» в сомах (владелец, 07.12.2026); null — цену не показываем */
  priceFrom: number | null;
  /** За что цена: «м²»; пусто — без единицы (строительная химия) */
  priceUnit: string;
  updatedAt: Date;
};
export type Brand = {
  id: number; sectionId: number | null; name: string; logo: string; description: string; link: string;
  sortOrder: number; isActive: boolean;
};

/** Адрес страницы раздела на этом сайте */
export const sectionUrl = (s: Pick<Section, 'slug'>) => `/${s.slug}`;
/** Подпись кнопки перехода на сайт раздела */
export const linkLabel = (s: Pick<Section, 'linkLabel'>) => s.linkLabel || 'Перейти на сайт раздела';
/** Зелёный логотипа ЕвроПол — цвет сайта раздела, если в админке свой не задан */
export const DEFAULT_SITE_COLOR = '#006338';

/** «от 1 500 сом/м²» по цене «от» раздела; пусто, если цена не задана */
export function priceText(s: Pick<Section, 'priceFrom' | 'priceUnit'>): string {
  if (!s.priceFrom) return '';
  const n = String(s.priceFrom).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
  return `от ${n}\u00a0сом${s.priceUnit ? `/${s.priceUnit}` : ''}`;
}

/** Что покупают в разделе, в винительном падеже: «Купить ковровую плитку…» */
const BUY_WHAT: Record<string, string> = {
  linoleum: 'линолеум',
  carpet: 'ковролин',
  'carpet-tiles': 'ковровую плитку',
  vinyl: 'кварцвинил SPC и LVT',
  laminate: 'ламинат',
  parquet: 'паркет',
  adhesives: 'клей и строительную химию',
};

/**
 * Строка о цене внизу каталога раздела, в тексте «О покрытии», под запрос «купить ламинат в Бишкеке»:
 * «Купить ламинат в Бишкеке можно в салоне «ЕвроПол» по цене от 1 500 сом/м².»
 * Владелец 08.12.2026: цена «от» нужна только для поисковиков, на видных местах (плитки главной, шапка каталога) её нет.
 * Владелец 10.12.2026: строка начинается с «Купить <покрытие> в Бишкеке».
 */
export function priceSentence(s: Pick<Section, 'slug' | 'name' | 'priceFrom' | 'priceUnit'>): string {
  if (!priceText(s)) return '';
  const what = BUY_WHAT[s.slug] ?? s.name.toLowerCase();
  return `Купить ${what} в Бишкеке можно в салоне «ЕвроПол» по цене ${priceText(s)}.`;
}

/** Адрес без порта и в нижнем регистре: так он хранится в site_host */
export const normalizeHost = (host: string) => host.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/[:/].*$/, '');
/** Домен главного сайта из SITE_URL без www (evropol.kg); пусто, пока сайт работает на компьютере (localhost) */
export function mainDomain(): string {
  const h = normalizeHost(process.env.SITE_URL || '').replace(/^www\./, '');
  return h.includes('.') && !/(^|\.)localhost$/.test(h) ? h : '';
}
/** Адрес главного сайта без / в конце: https://evropol.kg, на компьютере http://localhost */
export const mainUrl = () => (process.env.SITE_URL || 'http://localhost').replace(/\/$/, '');
/**
 * Полный адрес каталога раздела на главном сайте: https://evropol.kg/linoleum. С 08.11.2026 каталоги разделов —
 * страницы главного сайта, а не отдельные сайты. Каталог есть у раздела с заполненным site_host: там хранится
 * старый адрес сайта раздела (linoleum.localhost), с которого идёт переадресация сюда (src/middleware.ts).
 */
export const siteUrl = (s: Pick<Section, 'siteHost' | 'slug'>) => (s.siteHost ? mainUrl() + sectionUrl(s) : '');
/** Адрес страницы каталога раздела от корня сайта: catalogPath(раздел) → /linoleum, catalogPath(раздел, 'ivc-x') → /linoleum/ivc-x */
export const catalogPath = (s: Pick<Section, 'slug'>, rest = '') => sectionUrl(s) + (rest ? `/${rest.replace(/^\/+/, '')}` : '');
/** Куда ведёт кнопка раздела: на каталог раздела, иначе на ссылку из админки */
export const sectionLink = (s: Pick<Section, 'siteHost' | 'link' | 'slug'>) => (s.siteHost ? sectionUrl(s) : s.link);
/** Пункт меню и плитка раздела на главном сайте: каталог раздела, иначе ссылка из админки, иначе страница раздела */
export const sectionHref = (s: Pick<Section, 'siteHost' | 'slug' | 'link'>) => (s.siteHost ? sectionUrl(s) : s.link || sectionUrl(s));

/** Ссылка ведёт на другой сайт — открываем в новой вкладке */
export const isExternal = (url: string) => /^https?:\/\//i.test(url);

export async function getSections({ publishedOnly = false } = {}): Promise<Section[]> {
  return publishedOnly
    ? sql<Section[]>`SELECT * FROM sections WHERE is_published ORDER BY sort_order, id`
    : sql<Section[]>`SELECT * FROM sections ORDER BY sort_order, id`;
}

export async function getSectionBySlug(slug: string): Promise<Section | undefined> {
  const [s] = await sql<Section[]>`SELECT * FROM sections WHERE slug = ${slug} AND is_published`;
  return s;
}

/** Опубликованный раздел, у которого был свой сайт по этому адресу (Host запроса): отсюда переадресация на каталог */
export async function getSectionByHost(host: string): Promise<Section | undefined> {
  const h = normalizeHost(host);
  if (!h || !h.includes('.')) return undefined;
  // vinyl.evropol.kg находит и раздел, у которого в базе адрес с компьютера vinyl.localhost
  const d = mainDomain();
  const hosts = d && h.endsWith(`.${d}`) ? [h, h.slice(0, -d.length) + 'localhost'] : [h];
  const [s] = await sql<Section[]>`
    SELECT * FROM sections WHERE site_host <> '' AND lower(site_host) IN ${sql(hosts)} AND is_published
    ORDER BY lower(site_host) = ${h} DESC LIMIT 1`;
  return s;
}

/** Бренды, которые видны на сайте: включённые, без раздела или в опубликованном разделе */
export async function getActiveBrands(sectionId?: number): Promise<Brand[]> {
  if (sectionId) return sql<Brand[]>`SELECT * FROM brands WHERE is_active AND section_id = ${sectionId} ORDER BY sort_order, id`;
  return sql<Brand[]>`
    SELECT b.* FROM brands b LEFT JOIN sections s ON s.id = b.section_id
    WHERE b.is_active AND (b.section_id IS NULL OR s.is_published)
    ORDER BY s.sort_order NULLS LAST, b.sort_order, b.id`;
}
