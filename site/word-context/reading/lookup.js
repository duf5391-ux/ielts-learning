import {normalizeLookupTerm, personalWordId} from '../src/lookup.js';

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

// Tests can inject the same IELTSLocalDictionary interface without loading browser scripts.
export async function lookupTerm(word, {IELTSLocalDictionary} = {}) {
  const {term, valid} = singleWord(word);
  if (!valid) return {term, meaning: '', found: false};
  const dictionary = IELTSLocalDictionary || await loadDictionary();
  const result = await dictionary.lookup(term);
  const entry = result.entries[0];
  return {term, meaning: entry?.translation || entry?.definition || '', found: !!entry};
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
