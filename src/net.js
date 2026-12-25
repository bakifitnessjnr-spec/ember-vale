// Slow or patchy connections: retry every download, and keep track of images so the game only starts once they have arrived.
import { ImageLoader } from 'three';

const plainFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  for (let n = 0; ; n++) {
    try {
      const r = await plainFetch(input, init);
      if (r.status >= 500) throw new Error('server error ' + r.status);
      const body = await r.blob();
      return new Response(body, { status: r.status || 200, statusText: r.statusText, headers: r.headers });
    } catch (e) {
      if (n >= 4) throw e;
      await new Promise(done => setTimeout(done, 1000 * 2 ** n));
    }
  }
};

const jobs = [];
let done = 0, report = null;
ImageLoader.prototype.load = function (url, onLoad, onProgress, onError) {
  const full = this.manager.resolveURL((this.path || '') + url);
  const img = document.createElement('img');
  this.manager.itemStart(full);
  const job = (async () => {
    const r = await fetch(full);
    if (!r.ok) throw new Error('missing ' + full);
    const src = URL.createObjectURL(await r.blob());
    await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = src; });
    onLoad && onLoad(img);
  })();
  jobs.push(job);
  job.then(() => { done++; report && report(done, jobs.length); this.manager.itemEnd(full); },
    e => { onError && onError(e); this.manager.itemError(full); this.manager.itemEnd(full); });
  return img;
};

export function imagesReady(onStep) {
  report = onStep;
  return Promise.all(jobs);
}
