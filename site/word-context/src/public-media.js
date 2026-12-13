const station = new URL('../', import.meta.url);
const mainSite = station.hostname.endsWith('.tcloudbaseapp.com')
  ? new URL('https://duf5391-ux.github.io/ielts-learning/') : new URL('../',station);
let pending;

async function loadMedia() {
  if (!pending) pending = fetch(new URL('data/public-media.json?v=yj-1213-exam-1', station))
    .then(async response => {
      if (!response.ok) throw Error();
      const data = await response.json();
      if (data.version !== 1 || !data.sources || !data.clips) throw Error();
      return data;
    }).catch(() => {
      pending = undefined;
      throw Error('录音目录暂未加载，请点击重播。');
    });
  return pending;
}

function httpsURL(path, base) {
  const url = base ? new URL(path, base) : new URL(path);
  if (url.protocol !== 'https:' || url.username || url.password) throw Error('录音地址无效，请刷新重试。');
  return url.href;
}

export async function resolveRecording(recording, file, catalog = loadMedia) {
  const jiufen = recording.sourceType === 'jiufen' || file?.startsWith('data/listening-jiufen/');
  if (file?.startsWith('data/listening-audio/') && !station.hostname.endsWith('.tcloudbaseapp.com')) {
    const primary = 'https://ielts-learning-d5gnsv9d5e3b32220-1493998458.tcloudbaseapp.com/word-context/';
    const backup = 'https://raw.githubusercontent.com/duf5391-ux/ielts-learning/ed20ea1963dcda995811b713881e040673ab9917/site/word-context/';
    return {urls:[primary + file, backup + file], duration:recording.duration};
  }
  if (!jiufen || file?.startsWith('data/listening-jiufen/special/')) {
    const url = recording.audioFile ? new URL('cambridge-bank-v1/' + recording.audioFile, mainSite) : new URL(file, station);
    url.searchParams.set('v', recording.sha256.slice(0, 16));
    return {urls: [url.href], duration: recording.duration, start: recording.start, end: recording.end};
  }
  const data = await catalog();
  const clip = file && data.clips[file];
  const name = recording.audioFile || clip?.[0];
  const source = data.sources[name];
  const start = clip ? clip[1] : recording.start;
  const end = clip ? clip[2] : recording.end;
  if (!source || (clip ? clip[3] : source.sha256) !== recording.sha256 ||
      !Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start ||
      end > source.duration + .001 || end - start > 60)
    throw Error('这段录音的来源或时间待核对，请刷新后重试。');
  const primary = data.mediaBase ? httpsURL(name, data.mediaBase) : httpsURL(source.url);
  const fallback = data.fallbackBase ? httpsURL(name, data.fallbackBase) : httpsURL(source.url);
  return {urls: [...new Set([primary, fallback])], duration: end - start, start, end};
}

export async function playRecording(plan, play, current) {
  for (const [index, url] of plan.urls.entries()) {
    if (!current()) return;
    try { await play(url, {duration: plan.duration, start: plan.start, end: plan.end}); return; }
    catch (error) {
      if (!current()) return;
      if (index === plan.urls.length - 1) throw error;
    }
  }
}
