import {writingFetch,writingStorage,signedIn,hasWritingJob} from '../transport.js';
import { questionUrl } from './questions.js';

export function mountLanguagePack(unit) {
  const button = document.createElement('button');
  button.id = 'open-language-pack'; button.type = 'button';
  button.className = 'footer-bottom-btn btn-highlight-toggle';
  button.textContent = '本题表达';
  button.setAttribute('aria-controls', 'writing-language-pack');
  button.setAttribute('aria-expanded', 'false');
  document.querySelector('#finish-button').before(button);
  let panel, observer, exit; const panelKey='writing-pack/panel/'+unit.id;let resuming=false;
  function position() {
    if (!panel) return;
    const rect = document.querySelector('#split-left').getBoundingClientRect();
    Object.assign(panel.style, { left: rect.left + 'px', top: rect.top + 'px', width: rect.width + 'px', height: rect.height + 'px' });
  }
  function close() {
    if (!panel) return;
    writingStorage.setItem(panelKey,'closed');panel.hidden = true; button.setAttribute('aria-expanded', 'false'); button.focus();
  }
  button.addEventListener('click', () => {
    if (panel) {
      if (!panel.hidden) { close(); return; }
      writingStorage.setItem(panelKey,'open');panel.hidden = false; button.setAttribute('aria-expanded', 'true'); position(); exit.focus(); return;
    }
    window.WritingWorkbench?.save();
    panel = document.createElement('aside'); panel.id = 'writing-language-pack'; panel.className = 'coach-panel';
    panel.setAttribute('aria-label', '本题表达');
    const header = document.createElement('header'); header.className = 'coach-panel-header';
    const title = document.createElement('h2'); title.textContent = '本题表达';
    exit = document.createElement('button'); exit.type = 'button'; exit.className = 'coach-button coach-button--quiet'; exit.textContent = '返回题目'; exit.onclick = close;
    header.append(title, exit);
    const frame = document.createElement('iframe'); frame.id = 'language-pack-frame'; frame.title = '本题表达、用法与例句';
    const url = questionUrl('./prepare.html', unit.id);
    writingStorage.setItem(panelKey,'open');frame.dataset.writingIntent = resuming?'resume':'open'; frame.src = url + (url.includes('?') ? '&' : '?') + 'embedded=1&requested=1';
    frame.style.cssText = 'border:0;flex:1;min-height:0;width:100%;background:#fff';
    panel.append(header, frame); document.body.append(panel); position(); exit.focus();
    button.setAttribute('aria-expanded', 'true');
    observer = new ResizeObserver(position); observer.observe(document.querySelector('#split-left'));
  });
  if(writingStorage.getItem(panelKey)==='open'&&hasWritingJob(unit.id)){resuming=true;button.click();resuming=false;} const directory = document.querySelector('.control-left .time-display');
  if (directory) {
    const link = document.createElement('a'); link.href = './catalog.html'; link.textContent = 'Writing 题库';
    link.style.cssText = 'color:inherit;text-decoration:underline;text-underline-offset:3px';
    link.addEventListener('click', () => window.WritingWorkbench?.save()); directory.replaceChildren(link);
  }
  window.addEventListener('resize', position);
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && panel && !panel.hidden) close(); });
  window.addEventListener('message', event => {
    if (event.origin === location.origin && event.source === panel?.querySelector('iframe')?.contentWindow && event.data?.type === 'writing-coach:close') close();
  });
  window.addEventListener('writing:submit', close);
  window.addEventListener('pagehide', () => observer?.disconnect());
  window.addEventListener('pageshow', event => { if(event.persisted && panel) observer?.observe(document.querySelector('#split-left')); });
}
