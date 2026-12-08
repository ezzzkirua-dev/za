// Outils partagés : stockage Netlify (Blobs) + envoi vers GitHub.
import { getStore } from '@netlify/blobs';
import crypto from 'node:crypto';

export const json = (status, body) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
});
export const same = (a, b) => {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
export const dataStore = () => getStore('feldgrau');
export const imageStore = () => getStore('feldgrau-images');

// Contenu actuel : Netlify d'abord, sinon le content.json du dépôt.
export async function currentContent(req) {
  const c = await dataStore().get('content', { type: 'json' });
  if (c) return c;
  try { const r = await fetch(new URL('/content.json', req.url)); if (r.ok) return await r.json(); } catch {}
  return {};
}

const cfg = () => ({ token: process.env.GITHUB_TOKEN, repo: process.env.GITHUB_REPO, branch: process.env.GITHUB_BRANCH || 'main' });
export const githubReady = () => { const c = cfg(); return !!(c.token && c.repo); };

async function gh(path, opts = {}) {
  const c = cfg();
  const url = `https://api.github.com/repos/${c.repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}${opts.query || ''}`;
  return fetch(url, { method: opts.method, body: opts.body, headers: {
    Authorization: `Bearer ${c.token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'feldgrau-site' } });
}
async function githubPut(path, b64, message) {
  const { branch } = cfg();
  const cur = await gh(path, { query: `?ref=${branch}` });
  const sha = cur.ok ? (await cur.json()).sha : undefined;
  const r = await gh(path, { method: 'PUT', body: JSON.stringify({ message, content: b64, branch, ...(sha ? { sha } : {}) }) });
  if (!r.ok) throw new Error(`GitHub ${r.status} sur ${path}`);
}

// Envoie sur GitHub : d'abord les images en attente, puis content.json COMPLET.
// Si GitHub échoue, rien n'est perdu : tout reste dans Netlify et repart au prochain enregistrement.
export async function pushToGithub(merged, message) {
  if (!githubReady()) return { ok: false, skipped: true, error: 'GitHub non configuré' };
  const data = dataStore(), imgs = imageStore();
  const pending = (await data.get('pendingImages', { type: 'json' })) || [];
  let i = 0;
  try {
    for (; i < pending.length; i++) {
      const buf = await imgs.get(pending[i], { type: 'arrayBuffer' });
      if (buf) await githubPut(pending[i], Buffer.from(buf).toString('base64'), `Image : ${pending[i]}`);
    }
    await data.setJSON('pendingImages', []);
    await githubPut('content.json', Buffer.from(JSON.stringify(merged, null, 2)).toString('base64'), message);
    return { ok: true };
  } catch (e) {
    await data.setJSON('pendingImages', pending.slice(i));
    return { ok: false, error: e.message };
  }
}
