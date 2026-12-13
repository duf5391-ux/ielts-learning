import {lookupArticleTranslation, translationParts} from '../reading/aids.js?v=yj-1213-exam-1';

// The search corpus and the reader use different identifiers for the same Jiufen article.
export function readingArticleId(value) {
  const id = String(value || '').replace(/^#reading\//, '');
  const jf = /^(?:jf-|dddd-reading-)(\d+)(?:-p\d+)?$/.exec(id);
  return jf ? 'jf-' + jf[1] : id;
}

async function loadCatalog(file) {
  const response = await fetch(new URL('../data/' + file, import.meta.url));
  if (!response.ok) throw new Error('译文暂时没加载成功，请再试一次');
  return response.json();
}

// Offline catalogs are keyed by the exact displayed English.
export function createTranslations(load = () => loadCatalog('translations.json')) {
  let catalog, pending;
  async function lookup(text) {
    if (!catalog) {
      if (!pending) pending = Promise.resolve().then(load).then(data => {
        if (data?.schemaVersion !== 1 || !data.entries || typeof data.entries !== 'object') throw new Error('译文文件格式无效');
        catalog = data.entries;
      }).finally(() => { pending = null; });
      await pending;
    }
    const entry = Object.hasOwn(catalog, text) ? catalog[text] : null;
    return entry && typeof entry.zh === 'string' && entry.zh.trim() ? entry : null;
  }
  return {lookup};
}

export function createStudyTranslations(fixed = createTranslations(),
  bank = createTranslations(() => loadCatalog('bank-translations.json')), articleLookup = lookupArticleTranslation) {
  async function lookup(text, source) {
    const direct = await fixed.lookup(text);
    if (direct) return direct;
    const id = readingArticleId(source);
    const isArticle = /^(?:jf-\d+|c\d+-t\d+-p\d+)$/.test(id);
    const article = isArticle && await articleLookup(id, text);
    if (article) return article;
    const extra = await bank.lookup(text);
    if (extra) return extra;
    const parts = translationParts(text);
    if (parts.length < 2) return null;
    const rows = await Promise.all(parts.map(async part => await fixed.lookup(part) || await bank.lookup(part)
      || (isArticle && await articleLookup(id, part))));
    if (rows.some(row => !row)) return null;
    return {zh: rows.map(row => row.zh).join(''), kind: rows.every(row => row.kind === 'reviewed') ? 'reviewed' : 'machine',
      provider: [...new Set(rows.map(row => row.provider))].join('、')};
  }
  return {lookup};
}

// Temporary reveal state belongs to the currently visible card, not to progress.
// A late load cannot reveal a previous word or another account's card.
export function createTranslationView(catalog, changed = () => {}) {
  let view = {key:null,text:'',open:false,status:'idle',entry:null,error:null};
  function select(key, text) {
    if (view.key !== key || view.text !== text) view = {key,text,open:false,status:'idle',entry:null,error:null};
    return view;
  }
  async function toggle(key, text, source) {
    const selected = select(key,text);
    selected.open = !selected.open;
    if (!selected.open || selected.status === 'ready' || selected.status === 'missing' || selected.status === 'loading') {changed();return;}
    selected.status = 'loading'; selected.error = null; changed();
    try {
      const entry = await catalog.lookup(text, source);
      if (view !== selected) return;
      selected.entry = entry; selected.status = entry ? 'ready' : 'missing';
    } catch (error) {
      if (view !== selected) return;
      selected.status = 'error'; selected.error = error.message || '译文加载失败';
    }
    changed();
  }
  return {select,toggle};
}
