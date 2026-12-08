// Sauvegarde double à chaque modification :
//  1. Netlify (Blobs) : le site public est à jour tout de suite, sans attendre un déploiement.
//  2. GitHub : un commit à chaque modification (historique + sauvegarde externe).
// Chaque version est aussi gardée dans l'historique (50 dernières) pour pouvoir restaurer.
import { json, same, dataStore, imageStore, currentContent, pushToGithub } from '../lib/core.mjs';

export const config = { path: '/api/admin' };

export default async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'Méthode non autorisée' });
  let body; try { body = await req.json(); } catch { return json(400, { error: 'Requête invalide' }); }

  const pw = process.env.ADMIN_PASSWORD;
  if (!pw) return json(500, { error: 'ADMIN_PASSWORD manquant dans Netlify' });
  if (!same(body.password, pw)) return json(401, { error: 'Mot de passe incorrect' });

  const data = dataStore();

  if (body.action === 'login') return json(200, { ok: true });

  if (body.action === 'save') {
    const images = body.images || {};
    for (const p of Object.keys(images)) {
      if (!/^assets\/img\/[a-z0-9_-]+\.jpg$/i.test(p)) return json(400, { error: 'Chemin image refusé' });
      if (images[p].length > 4_000_000) return json(400, { error: 'Image trop lourde' });
    }
    const changes = {};
    for (const [k, v] of Object.entries(body.content || {})) {
      if (/^[a-z0-9_]+$/i.test(k) && typeof v === 'string') changes[k] = v.slice(0, 2000);
    }
    const merged = { ...(await currentContent(req)), ...changes };

    // 1. Netlify
    try {
      const store = imageStore(); const pend = (await data.get('pendingImages', { type: 'json' })) || [];
      for (const [p, b64] of Object.entries(images)) {
        const b = Buffer.from(b64, 'base64');
        await store.set(p, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
        if (!pend.includes(p)) pend.push(p);
      }
      await data.setJSON('pendingImages', pend);
      await data.setJSON('content', merged);
      const ts = Date.now();
      await data.setJSON(`h-${ts}`, { ts, changed: Object.keys(changes), content: merged });
      const { blobs } = await data.list({ prefix: 'h-' });
      for (const b of blobs.slice(0, Math.max(0, blobs.length - 50))) await data.delete(b.key);
    } catch (e) {
      return json(500, { error: 'Netlify : ' + e.message });
    }
    // 2. GitHub (un commit par modification)
    const keys = Object.keys(changes);
    const github = await pushToGithub(merged, `Modification : ${keys.slice(0, 6).join(', ')}${keys.length > 6 ? '…' : ''}${Object.keys(images).length ? ' + image(s)' : ''}`);
    return json(200, { ok: true, netlify: { ok: true }, github });
  }

  if (body.action === 'history') {
    const { blobs } = await data.list({ prefix: 'h-' });
    const versions = [];
    for (const b of blobs.slice(-30).reverse()) {
      const e = await data.get(b.key, { type: 'json' });
      if (e) versions.push({ ts: e.ts, changed: e.changed });
    }
    return json(200, { versions });
  }

  if (body.action === 'restore') {
    const e = await data.get(`h-${Number(body.ts)}`, { type: 'json' });
    if (!e) return json(404, { error: 'Version introuvable' });
    await data.setJSON('content', e.content);
    const ts = Date.now();
    await data.setJSON(`h-${ts}`, { ts, changed: ['restauration'], content: e.content });
    const github = await pushToGithub(e.content, `Restauration de la version du ${new Date(e.ts).toISOString()}`);
    return json(200, { ok: true, netlify: { ok: true }, github });
  }

  return json(400, { error: 'Action inconnue' });
};
