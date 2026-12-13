import {normalizeLookupTerm, personalWordId} from '../src/lookup.js?v=yj-1213-exam-1';
import {readingGlossary} from './dictionary/study-glossary.js?v=yj-1213-exam-1';

let enginePromise, dictionaryPromise;

function loadScript(file) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = new URL('../../local-dictionary/' + file, import.meta.url).href;
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove();
      reject(new Error('本地词典加载失败，请重试。'));
    };
    document.head.append(script);
  });
}

function loadDictionary() {
  enginePromise ||= loadScript('dictionary-engine.js').catch(error => {
    enginePromise = null;
    throw error;
  });
  dictionaryPromise ||= enginePromise.then(() => loadScript('dictionary-manifest.js'))
    .then(() => window.IELTSLocalDictionary).catch(error => {
      dictionaryPromise = null;
      throw error;
    });
  return dictionaryPromise;
}

function singleWord(value) {
  const raw = String(value ?? ''), term = normalizeLookupTerm(raw);
  return {term, valid: !/\s/u.test(raw) && term.length <= 100 && !!personalWordId(term)};
}

async function dictionaryRows(term, options) {
  const base = term.endsWith("'s") ? term.slice(0, -2) : term;
  const noteKey = Object.hasOwn(readingGlossary, term) ? term :
    Object.hasOwn(readingGlossary, base) ? base : null;
  if (noteKey) return [{word: noteKey, translation: readingGlossary[noteKey], studyNote: true}];
  const dictionary = options.IELTSLocalDictionary || await loadDictionary();
  const exact = await dictionary.lookup(term);
  if (exact.entries.length) return exact.entries;
  if (base !== term) {
    const plain = await dictionary.lookup(base);
    if (plain.entries.length) return plain.entries;
  }
  // A hyphenated compound may be entered as one space-delimited phrase.
  // Only accept a whole dictionary entry; the components have no implied gloss.
  if (base.includes('-')) {
    const phrase = base.replaceAll('-', ' ');
    const spaced = await dictionary.lookup(phrase);
    return spaced.entries.filter(row => normalizeLookupTerm(row.word) === phrase)
      .map(row => ({...row, word:base}));
  }
  return [];
}

function definitions(rows) {
  const translations = rows.map(row => row.translation?.trim()).filter(Boolean);
  const meanings = translations.length ? translations : rows.map(row => row.definition?.trim()).filter(Boolean);
  return [...new Set(meanings)].join('\n');
}

// Tests can inject the same IELTSLocalDictionary interface without loading browser scripts.
export async function lookupTerm(word, options = {}) {
  const {term, valid} = singleWord(word);
  if (!valid) return {term, meaning: '', found: false};
  const rows = await dictionaryRows(term, options);
  const direct = rows.find(row => normalizeLookupTerm(row.word) === term && /\p{Script=Han}/u.test(row.translation || ''));
  const meaning = direct?.translation || definitions(rows);
  return {term, meaning, found: !!meaning, ...(rows[0]?.studyNote ? {source: 'reading-study'} : {})};
}

// Keep reviewed word identities and ambiguous matches from the corpus index.
// Resolve the remainder from the same lazily loaded shards used by the reader.
export async function completeEncounterLookup(result, options = {}) {
  if (result.entry?.dictionarySource === 'local-dictionary' && Object.hasOwn(readingGlossary, result.form)) {
    const entry = {...result.entry, meaning: readingGlossary[result.form], unresolved: false};
    return {...result, entry, candidates: [entry]};
  }
  if (result.error || !result.entry?.unresolved) return result;
  const grouped = new Map();
  for (const row of await dictionaryRows(result.form, options)) {
    const head = normalizeLookupTerm(row.word);
    if (!personalWordId(head) || !(row.translation || row.definition)) continue;
    if (!grouped.has(head)) grouped.set(head, []);
    grouped.get(head).push(row);
  }
  const candidates = [];
  for (const [head, rows] of grouped) {
    const forms = new Set([result.form]);
    for (const row of rows) {
      for (const part of (row.exchange || '').split('/')) {
        const match = /^(?:p|d|i|3|s|r|t):(.+)$/u.exec(part);
        if (match) for (const form of match[1].split(',').map(normalizeLookupTerm)) {
          if (form.length <= 100 && personalWordId(form)) forms.add(form);
        }
      }
    }
    forms.delete(head);
    const dictionaryEnglish = [...new Set(rows.flatMap(row => (row.definition || '').split('\n')).map(line => line.trim()).filter(Boolean))];
    candidates.push({
      id: personalWordId(head), baseWordId: null, term: head, meaning: definitions(rows).slice(0, 8000),
      phonetic: rows[0].phonetic || '', pos: rows[0].pos || '', forms: [...forms].slice(0, 100),
      acceptedSpellings: [], dictionaryEnglish, dictionarySource: 'local-dictionary', unresolved: false,
    });
  }
  if (!candidates.length) return result;
  return {...result, candidates, entry: candidates.length === 1 ? candidates[0] : null, needsChoice: candidates.length > 1};
}

// Pass the returned seed to importSeed(seed, owner, true) to mark the word unknown.
// word accepts either the lookupTerm result (including its meaning) or a word string.
export function buildMarkSeed({word, sentence, article}) {
  const {term, valid} = singleWord(typeof word === 'string' ? word : word?.term);
  if (!valid) throw new Error('请选择一个完整单词。');
  if (typeof sentence !== 'string' || sentence.length > 4000) {
    throw new Error('请提供长度在 4000 字符以内的原句。');
  }
  return {
    id: `reading-${globalThis.crypto.randomUUID()}`,
    title: article.sourceLabel,
    words: [{term, meaning: typeof word?.meaning === 'string' ? word.meaning : '',
      context: sentence, sourceRoute: `#reading/${article.id}`}],
  };
}
