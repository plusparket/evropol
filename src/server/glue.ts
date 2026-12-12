// Клеи на страницах покрытий (владелец 12.12.2026: «очень важно, чтобы продавались клеи, особенно 425»; люди
// ищут не код клея, а «клей для линолеума», «клей для ковролина», «клей для ковровой плитки», «клей для кварцвинила»).
//
// GLUE_FOR — какой клей показывать в разделе: клей 425 для линолеума, ковролина и клеевого кварцвинила, фиксатор 541
// для ковровой плитки. Блок «Чем клеить» (src/components/GlueOffer.astro) стоит:
//   - на странице каждого товара этих разделов (у кварцвинила SPC с замком в блоке сказано, что его кладут без клея,
//     а клей нужен клеевому LVT: владелец 12.12.2026 просил блок и для SPC);
//   - в конце страницы «Укладка» раздела;
//   - на главной под плитками разделов (клей 425 и ссылки на клеи для каждого покрытия).
// В блоке расход, расчёт килограммов и вёдер по площади и кнопка «Заказать в WhatsApp».
// upgradeGlue425() — один раз при запуске (отметка glue_425_2026_12_12): у клея 425 и фиксатора 541 заголовок и
// описание для Google без кода, текст на странице, первые места в каталоге строительной химии. Название товара на его
// странице прежнее, с кодом; в блоках и в Google код не пишем (владелец 12.12.2026), вместо названия — label.
import { sql } from './db.ts';
import { getSectionBySlug, catalogPath } from './sections.ts';
import { fact } from './landings.ts';
import type { ProductItem } from './products.ts';

export const GLUE_SECTION = 'adhesives';
export const GLUE_425 = '425-euroflex-standard';
export const FIXATOR_541 = '541-eurofix-anti-slip';

export type GlueUse = {
  /** Товар в разделе «Строительная химия» */
  product: string;
  /** Заголовок блока под запрос Google: «Клей для линолеума» */
  title: string;
  /** Название товара для посетителей, без кода (владелец 12.12.2026: «для гугла и клиентов без цифр») */
  label: string;
  /** Для чего клей и расход */
  text: string;
  /** Расход, кг/м² (по техническому описанию) */
  rate: number;
  /** Вёдра, кг */
  packs: number[];
  /** Категория клеев для ссылки «Все клеи для …» */
  category: string;
  /** Товары раздела, которые кладут без клея (кварцвинил SPC с замком): у них в блоке текст otherText */
  glueless?: (p: Pick<ProductItem, 'facets' | 'specs'>) => boolean;
  otherText?: string;
};

export const GLUE_FOR: Record<string, GlueUse> = {
  linoleum: {
    product: GLUE_425,
    label: 'Клей для линолеума, кварцвинила и ковролина',
    title: 'Клей для линолеума',
    text: 'Клей на водной основе держит бытовой и коммерческий линолеум, подходит для тёплого пола. Расход около 320 г/м², шпатель A2, вёдра 3,5, 13 и 20 кг.',
    rate: 0.32,
    packs: [3.5, 13, 20],
    category: 'klei-pvh',
  },
  vinyl: {
    product: GLUE_425,
    label: 'Клей для линолеума, кварцвинила и ковролина',
    title: 'Клей для кварцвинила',
    text: 'Клеевой кварцвинил LVT и ПВХ-плитку кладут на водный клей по выровненной стяжке. Расход около 320 г/м², шпатель A2, вёдра 3,5, 13 и 20 кг.',
    rate: 0.32,
    packs: [3.5, 13, 20],
    category: 'klei-pvh',
    glueless: (p) => !/клеев/i.test(fact(p, 'Тип')),
    otherText: 'Кварцвинил SPC с замком кладут на подложку без клея. Клей нужен для клеевого кварцвинила LVT и ПВХ-плитки: расход около 320 г/м², вёдра 3,5, 13 и 20 кг.',
  },
  carpet: {
    product: GLUE_425,
    label: 'Клей для линолеума, кварцвинила и ковролина',
    title: 'Клей для ковролина',
    text: 'Клей на водной основе держит ковролин с синтетической подложкой и иглопробивные покрытия. Расход 420–480 г/м², шпатель B1, вёдра 3,5, 13 и 20 кг.',
    rate: 0.45,
    packs: [3.5, 13, 20],
    category: 'klei-tekstil',
  },
  'carpet-tiles': {
    product: FIXATOR_541,
    label: 'Клей-фиксатор для ковровой плитки',
    title: 'Клей для ковровой плитки',
    text: 'Ковровую плитку кладут на фиксатор: плитка не сдвигается, а испорченную можно поднять и заменить. Расход 100–150 г/м² валиком, ведро 10 кг.',
    rate: 0.15,
    packs: [10],
    category: 'fiksatsii',
  },
};

export type GlueOffer = GlueUse & { name: string; url: string; categoryUrl: string; image: string };

/** Клей для раздела покрытия, или undefined, если клея для раздела нет или товар скрыт */
export async function getGlueOffer(sectionSlug: string): Promise<GlueOffer | undefined> {
  const use = GLUE_FOR[sectionSlug];
  if (!use) return undefined;
  const section = await getSectionBySlug(GLUE_SECTION);
  if (!section?.siteHost) return undefined;
  const [p] = await sql<{ name: string; images: string[] }[]>`
    SELECT name, images FROM products WHERE section_id = ${section.id} AND slug = ${use.product} AND is_published`;
  if (!p) return undefined;
  return { ...use, name: p.name, url: catalogPath(section, use.product), categoryUrl: catalogPath(section, use.category), image: p.images[0] ?? '' };
}

const FLAG = 'glue_425_2026_12_12';

type GlueSeo = { purpose: string; seoTitle: string; seoDescription: string; description: string };

/** Тексты написаны по скиллу stop-slop, описания больше 1000 знаков */
const GLUE_SEO: Record<string, GlueSeo> = {
  [GLUE_425]: {
    purpose: 'Клей для линолеума, кварцвинила LVT, ПВХ-плитки и ковролина',
    seoTitle: 'Клей для линолеума, кварцвинила и ковролина в Бишкеке | ЕвроПол',
    seoDescription:
      'Клей для линолеума, кварцвинила LVT и ковролина на водной основе. Расход 320 г/м², вёдра 3,5, 13 и 20 кг. Бишкек, ул. Матросова 6/1.',
    description: [
      '<p>Этим клеем приклеивают бытовой и коммерческий линолеум, клеевой кварцвинил LVT, ПВХ-плитку, линолеум на',
      'вспененной основе и ковролин с синтетической подложкой. Клей сделан на акриловой дисперсии, растворителей',
      'в нём меньше 5%, запаха почти нет. Им можно клеить покрытие на тёплый пол и в офисе, где ездят кресла на',
      'роликах. Основание подойдёт впитывающее: цементная стяжка, наливной пол, фанера.</p>',
      '<h3>Сколько клея нужно</h3>',
      '<p>Под линолеум, кварцвинил и ПВХ-плитку уходит около 320 г клея на квадратный метр, наносят его зубчатым',
      'шпателем A2. Ковролину нужно больше: 420–480 г/м², шпатель B1. Клей продаётся в вёдрах по 3,5, 13 и 20 кг.</p>',
      '<ul><li>Комната 20 м² с линолеумом: 6,4 кг, хватит двух вёдер по 3,5 кг.</li>',
      '<li>Та же комната с ковролином: около 9 кг, берите ведро 13 кг.</li>',
      '<li>Офис 60 м² с кварцвинилом: около 19 кг, хватит ведра 20 кг.</li></ul>',
      '<h3>Как клеить</h3>',
      '<ul><li>Занесите покрытие и клей в помещение за сутки до работы. В комнате должно быть от 18 °C, пол не',
      'холоднее 15 °C, влажность воздуха от 35 до 75%.</li>',
      '<li>Загрунтуйте стяжку и дайте ей высохнуть.</li>',
      '<li>Нанесите клей шпателем и подождите 10–20 минут, пока он подсохнет.</li>',
      '<li>Уложите покрытие в течение 20 минут и прикатайте валиком от середины к краям.</li>',
      '<li>Тяжёлую мебель ставьте через двое суток: за это время клей высыхает полностью.</li></ul>',
      '<p>Кварцвинил SPC с замком кладут без клея, на подложку. Клей нужен клеевому кварцвинилу LVT.</p>',
      '<h3>Хранение и перевозка</h3>',
      '<p>Клей выдерживает пять циклов заморозки до −40 °C, поэтому его можно везти зимой. Срок хранения 15 месяцев.</p>',
      '<p>Клей есть в салоне «ЕвроПол» на ул. Матросова 6/1. Напишите нам в WhatsApp площадь и вид покрытия, и мы',
      'посчитаем, сколько вёдер вам нужно.</p>',
    ].join('\n'),
  },
  [FIXATOR_541]: {
    purpose: 'Клей-фиксатор для ковровой плитки',
    seoTitle: 'Клей-фиксатор для ковровой плитки в Бишкеке | ЕвроПол',
    seoDescription:
      'Клей-фиксатор для ковровой плитки на водной основе: плитку можно поднять и уложить снова. Расход 100–150 г/м², ведро 10 кг. Бишкек.',
    description: [
      '<p>Ковровую плитку кладут на фиксатор. Он держит плитку на месте, и она не',
      'сдвигается под креслами на роликах. Испорченную плитку вы поднимете рукой и замените, а при перепланировке',
      'офиса переложите пол заново: фиксатор держит до пяти переукладок без нового слоя.</p>',
      '<h3>Сколько фиксатора нужно</h3>',
      '<p>Расход 100–150 г на квадратный метр, наносят его валиком. Ведра 10 кг хватит на 65–100 м². Офису',
      '150 м² нужно два-три ведра.</p>',
      '<h3>Как укладывать</h3>',
      '<ul><li>Очистите стяжку от пыли, неровности залейте наливным полом.</li>',
      '<li>Раскатайте фиксатор валиком по всей площади.</li>',
      '<li>Подождите, пока белый слой станет прозрачным и липким.</li>',
      '<li>Укладывайте плитку от центра комнаты к стенам и прижимайте каждую.</li></ul>',
      '<p>Ходить по полу можно сразу после укладки. Фиксатор подходит для тёплого пола и держит плитку с виниловой',
      'и битумной подложкой. Растворителей в нём нет, поэтому им работают в офисах без проветривания на выходные.</p>',
      '<p>Фиксатор есть в салоне «ЕвроПол» на ул. Матросова 6/1. Напишите нам в WhatsApp площадь офиса, и мы',
      'посчитаем, сколько вёдер вам нужно.</p>',
    ].join('\n'),
  },
};

/** Возвращает список изменений для журнала запуска. */
export async function upgradeGlue425(): Promise<string[]> {
  const [done] = await sql`SELECT 1 FROM settings WHERE key = ${FLAG}`;
  if (done) return [];
  const section = await getSectionBySlug(GLUE_SECTION);
  if (!section) return [];
  const log: string[] = [];
  await sql.begin(async (tx) => {
    const [{ min }] = await tx<{ min: number }[]>`SELECT coalesce(min(sort_order), 0) AS min FROM products WHERE section_id = ${section.id}`;
    // Первым в каталоге клей 425, за ним фиксатор
    let order = min - Object.keys(GLUE_SEO).length;
    for (const [slug, t] of Object.entries(GLUE_SEO)) {
      const [p] = await tx<{ id: number; name: string; attributes: { label: string; value: string }[] }[]>`
        SELECT id, name, attributes FROM products WHERE section_id = ${section.id} AND slug = ${slug}`;
      if (!p) continue;
      // Название товара на его странице прежнее («425 EUROFLEX STANDARD»): владелец 12.12.2026
      const name = p.name;
      const attributes = p.attributes.map((a) => (a.label === 'Назначение' ? { ...a, value: t.purpose } : a));
      await tx`
        UPDATE products SET seo_title = ${t.seoTitle}, seo_description = ${t.seoDescription},
          description = ${t.description}, attributes = ${tx.json(attributes)}, sort_order = ${order++}, updated_at = now()
        WHERE id = ${p.id}`;
      log.push(`«${name}»: заголовок и текст для Google, место в начале каталога`);
    }
    await tx`INSERT INTO settings (key, value) VALUES (${FLAG}, '1') ON CONFLICT (key) DO NOTHING`;
  });
  return log;
}

// Раздел «Строительная химия» называется «Клей и строительная химия» (владелец 12.12.2026, для поиска «клей»): меню,
// подвал, крошки, заголовок каталога. Меняем один раз и только прежнее название: своё из админки остаётся.
const NAME_FLAG = 'adhesives_name_2026_12_12';
const OLD_SECTION_NAME = 'Строительная химия';
export const ADHESIVES_NAME = 'Клей и строительная химия';

/** Возвращает список изменений для журнала запуска. */
export async function upgradeAdhesivesName(): Promise<string[]> {
  const [done] = await sql`SELECT 1 FROM settings WHERE key = ${NAME_FLAG}`;
  if (done) return [];
  const log: string[] = [];
  await sql.begin(async (tx) => {
    for (const col of ['name', 'heading'] as const) {
      const res = await tx`UPDATE sections SET ${tx(col)} = ${ADHESIVES_NAME}, updated_at = now()
        WHERE slug = ${GLUE_SECTION} AND ${tx(col)} = ${OLD_SECTION_NAME}`;
      if (res.count) log.push(`раздел «${OLD_SECTION_NAME}»: ${col === 'name' ? 'название' : 'заголовок'} «${ADHESIVES_NAME}»`);
    }
    await tx`INSERT INTO settings (key, value) VALUES (${NAME_FLAG}, '1') ON CONFLICT (key) DO NOTHING`;
  });
  return log;
}
