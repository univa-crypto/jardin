/* Sellbird Jardin — socle : outils, enregistrement des données, sauvegardes, clé USB, installation.
   Les données vivent dans root (un seul objet). Sur le PC installé (Sellbird Jardin.exe), elles sont écrites dans
   Documents\Sellbird Jardin\donnees.json ; dans un simple navigateur, elles restent dans le navigateur. */
'use strict';
const APP_VERSION = '1.3 (23/12/2026)';
const STORE = 'sellbird-jardin';
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const r2 = v => Math.round((Number(v) || 0) * 100) / 100;
const fin = s => s.replace(/\u202f/g, '\u00a0');   // espace fine : absente de la police des PDF
const num = (v, d = 0) => fin((Number(v) || 0).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }));
const eur = v => fin((Number(v) || 0).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' }));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const iso = d => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const today = () => iso(new Date());
const fmtD = s => s ? new Date(s + (s.length === 10 ? 'T12:00' : '')).toLocaleDateString('fr-FR') : '';
const addDays = (s, n) => { const d = new Date(s + 'T12:00'); d.setDate(d.getDate() + n); return iso(d); };
const joursEntre = (a, b) => Math.round((new Date(b + 'T12:00') - new Date(a + 'T12:00')) / 86400000);
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const lundiDe = s => { const d = new Date(s + 'T12:00'); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return iso(d); };

/* ---------- données ---------- */
const BUREAU = window.SELLBIRD_DISQUE || null;
function rootVide() {
  return { app: 'sellbird-jardin', v: 1, entreprise: entrepriseVide(), prestations: prestationsDefaut(), clients: [], devis: [], contrats: [], interventions: [], factures: [], declarations: {}, compteurs: {}, prefs: { taille: 1 }, vus: {} };
}
function completer(r) {
  const v = rootVide();
  for (const k of Object.keys(v)) if (r[k] == null) r[k] = v[k];
  r.entreprise = { ...entrepriseVide(), ...r.entreprise };
  r.prefs = { taille: 1, ...r.prefs };
  return r;
}
function lireStockage() {
  let loc = null; try { loc = JSON.parse(localStorage.getItem(STORE)); } catch (e) {}
  if (!BUREAU || !BUREAU.donnees || !BUREAU.donnees.clients) return loc;
  return loc && loc.clients && (loc.majLe || 0) > (BUREAU.donnees.majLe || 0) ? loc : BUREAU.donnees;
}
let root = completer(lireStockage() || rootVide());
// save() : une modification = une nouvelle version (majLe). ecrire() : enregistrer sans changer de version (synchronisation).
function save() { root.majLe = Date.now(); ecrire(); }
function ecrire() {
  const txt = JSON.stringify(root);
  try { localStorage.setItem(STORE, txt); } catch (e) { if (!BUREAU) alert('⚠️ Plus de place pour enregistrer dans le navigateur. Fais une sauvegarde.'); }
  if (BUREAU) disqueEcrire(txt);
}
let disqueOcc = false, disqueSuite = null, disquePanne = false;
function disqueEcrire(txt) {
  if (disqueOcc) { disqueSuite = txt; return; }
  disqueOcc = true;
  fetch('/api/donnees', { method: 'PUT', headers: { 'X-Sellbird': '1', 'Content-Type': 'application/json' }, body: txt })
    .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); if (disquePanne) { disquePanne = false; toast('💾 Enregistrement sur le PC rétabli'); } })
    .catch(() => { if (!disquePanne) { disquePanne = true; alert(`⚠️ Sellbird Jardin n'arrive plus à enregistrer dans le dossier ${BUREAU.dossier}.\n\nRouvre Sellbird Jardin avec son icône sur le bureau. En attendant, tes dernières modifications sont gardées dans cette fenêtre.`); } })
    .finally(() => { disqueOcc = false; if (disqueSuite) { const t = disqueSuite; disqueSuite = null; disqueEcrire(t); } });
}
addEventListener('storage', e => { if (e.key === STORE && !document.hasFocus()) location.reload(); });
if (BUREAU && (!BUREAU.donnees || (root.majLe || 0) > (BUREAU.donnees.majLe || 0))) save();

/* ---------- petits outils d'affichage ---------- */
function toast(msg, fete) {
  const d = document.createElement('div'); d.className = 'toast'; d.innerHTML = msg; $('#toasts').appendChild(d);
  setTimeout(() => d.classList.add('out'), 3400); setTimeout(() => d.remove(), 4000);
  if (fete) feuilles();
}
function feuilles() {
  const c = document.createElement('div'); c.className = 'confetti';
  for (let i = 0; i < 40; i++) { const s = document.createElement('i'); s.textContent = ['🍃', '🌿', '🍂'][i % 3]; s.style.left = Math.random() * 100 + 'vw'; s.style.animationDelay = Math.random() * 0.6 + 's'; c.appendChild(s); }
  document.body.appendChild(c); setTimeout(() => c.remove(), 3200);
}
function telecharger(blob, nom) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nom; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
// iPhone / iPad : les téléchargements marchent mal dans une application de l'écran d'accueil ; on passe par le menu « Partager »
// (Enregistrer dans Fichiers, Mail, Messages, WhatsApp, Imprimer…)
const estIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const peutPartager = f => !!(navigator.canShare && navigator.canShare({ files: [f] }));
// renvoie 'partagé', 'annulé' ou 'téléchargé'
async function partagerOuTelecharger(blob, nom, titre, texte, forcerPartage) {
  const f = new File([blob], nom, { type: blob.type || 'application/octet-stream' });
  if ((estIOS || forcerPartage) && peutPartager(f)) {
    try { await navigator.share({ files: [f], title: titre, ...(texte ? { text: texte } : {}) }); return 'partagé'; }
    catch (err) { if (err.name === 'AbortError') return 'annulé'; }
  }
  telecharger(blob, nom); return 'téléchargé';
}
// sur iPhone, demander que les données ne soient jamais effacées par le système
if (!BUREAU && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
function csvBlob(lignes) {
  const cel = v => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return new Blob(['﻿' + lignes.map(l => l.map(cel).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
}
const nomFichier = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
function loadScript(src) { return new Promise((ok, ko) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => ko(new Error('Chargement impossible : ' + src)); document.head.appendChild(s); }); }
function mail(to, sujet, texte) { location.href = `mailto:${encodeURIComponent(to || '')}?subject=${encodeURIComponent(sujet)}&body=${encodeURIComponent(texte)}`; }
async function copier(t) { try { await navigator.clipboard.writeText(t); toast('📋 Texte copié'); } catch (e) { prompt('Copie ce texte :', t); } }
const blobToDataUrl = b => new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b); });

/* ---------- sauvegarde, restauration, clé USB ---------- */
async function sauvegarder() {
  root.avantSauvegarde = root.derniereSauvegarde || ''; root.derniereSauvegarde = today(); save();
  const data = { app: 'sellbird-jardin', version: APP_VERSION, date: new Date().toISOString(), root, photos: {} };
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  if (BUREAU) {
    const h = new Date(), nom = `Sellbird-sauvegarde-${today()}-${String(h.getHours()).padStart(2, '0')}${String(h.getMinutes()).padStart(2, '0')}.json`;
    const r = await fetch('/api/sauvegardes/' + nom, { method: 'PUT', headers: { 'X-Sellbird': '1', 'Content-Type': 'application/json' }, body: blob }).catch(() => null);
    if (r && r.ok) { toast(`💾 Sauvegarde faite : ${esc(nom)}, dans le dossier « sauvegardes »${cleEtat && cleEtat.dossier ? ' et sur la clé USB' : ''}`); renderTout(); renderCle(); return; }
    toast('⚠️ Dossier des sauvegardes injoignable : la sauvegarde est téléchargée à la place');
  }
  const r = await partagerOuTelecharger(blob, `Sellbird-Jardin-sauvegarde-${today()}.json`, 'Sauvegarde Sellbird Jardin');
  if (r === 'annulé') { root.derniereSauvegarde = root.avantSauvegarde || ''; save(); renderTout(); return; }
  renderTout();
  toast(r === 'partagé' ? '💾 Sauvegarde faite. Choisis bien « Enregistrer dans Fichiers » › iCloud Drive pour la garder.' : '💾 Sauvegarde téléchargée : range-la sur une clé USB ou dans ton cloud');
}
async function restaurer(file) {
  let data; try { data = JSON.parse(await file.text()); } catch (e) { alert('Ce fichier n\'est pas une sauvegarde lisible.'); return; }
  if (data.app !== 'sellbird-jardin' || !data.root || !data.root.clients) { alert('Ce fichier n\'est pas une sauvegarde de Sellbird Jardin.'); return; }
  if (!confirm(`Restaurer la sauvegarde du ${new Date(data.date).toLocaleString('fr-FR')} (${data.root.clients.length} clients, ${data.root.factures.length} factures) ?\n\nToutes les données actuelles seront remplacées. Une copie de celles du jour reste dans le dossier « historique ».`)) return;
  data.root.majLe = Date.now();
  const txt = JSON.stringify(data.root);
  try { localStorage.setItem(STORE, txt); } catch (e) {}
  if (BUREAU) {
    const r = await fetch('/api/donnees', { method: 'PUT', headers: { 'X-Sellbird': '1', 'Content-Type': 'application/json' }, body: txt }).catch(() => null);
    if (!r || !r.ok) { alert(`⚠️ La sauvegarde n'a pas pu être écrite dans ${BUREAU.dossier}. Rouvre Sellbird Jardin, puis recommence.`); return; }
  }
  location.reload();
}

/* ---------- synchronisation iPhone ↔ PC, par le dossier iCloud Drive « Sellbird Jardin » ----------
   Chaque modification crée une nouvelle version des données (majLe). root.synchro.versions garde les versions déjà
   comprises dans les données de cet appareil. Quand un fichier arrive de l'autre appareil :
   - sa version est déjà connue ici → rien à faire ;
   - il contient la version actuelle de cet appareil → il est plus récent : on le prend ;
   - sinon, les deux appareils ont été modifiés chacun de leur côté → on demande lesquels garder,
     et l'autre version est mise de côté (jamais perdue).
   Le PC (iCloud pour Windows) envoie et reçoit tout seul ; l'iPhone avec deux boutons (Envoyer au PC / Recevoir du PC). */
const SYNCHRO_MAX = 1000;
const APPAREIL = BUREAU ? 'pc' : estIOS ? 'iphone' : 'navigateur';
const FICHIER_VERS_PC = 'Sellbird-Jardin-depuis-iPhone.json', FICHIER_DU_PC = 'Sellbird-Jardin-depuis-PC.json';
function synchroEtat() {
  if (!root.synchro || typeof root.synchro !== 'object') root.synchro = {};
  if (!Array.isArray(root.synchro.versions)) root.synchro.versions = [];
  return root.synchro;
}
function noterVersion(v) {
  const s = synchroEtat();
  if (v && !s.versions.includes(v)) { s.versions.push(v); if (s.versions.length > SYNCHRO_MAX) s.versions.splice(0, s.versions.length - SYNCHRO_MAX); }
}
const nomAppareil = a => a === 'pc' ? 'le PC' : a === 'iphone' ? 'l\'iPhone' : 'l\'autre appareil';
const ceAppareil = () => APPAREIL === 'pc' ? 'ce PC' : APPAREIL === 'iphone' ? 'cet iPhone' : 'cet appareil';
function paquetSynchro() {
  if (!root.majLe) save();
  noterVersion(root.majLe); ecrire();
  return { app: 'sellbird-jardin', type: 'synchro', appareil: APPAREIL, version: APP_VERSION, date: new Date().toISOString(), root, photos: {} };
}
const donneesVides = r => !r.clients.length && !r.devis.length && !r.factures.length && !r.interventions.length;
// la version qu'on ne garde pas : rangée dans les sauvegardes (PC) ou gardée dans le téléphone (Réglages › Synchronisation)
async function mettreDeCote(r, ou) {
  const data = { app: 'sellbird-jardin', version: 'mise de côté (synchronisation, ' + ou + ')', date: new Date().toISOString(), root: r, photos: {} };
  if (BUREAU) {
    const h = new Date(), nom = `Sellbird-sauvegarde-${today()}-${String(h.getHours()).padStart(2, '0')}${String(h.getMinutes()).padStart(2, '0')}-${String(h.getSeconds()).padStart(2, '0')}.json`;
    const res = await fetch('/api/sauvegardes/' + nom, { method: 'PUT', headers: { 'X-Sellbird': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(data) }).catch(() => null);
    if (res && res.ok) return 'le dossier « sauvegardes » (' + nom + ')';
  }
  try { localStorage.setItem(STORE + '-mis-de-cote', JSON.stringify(data)); } catch (e) { telecharger(new Blob([JSON.stringify(data)], { type: 'application/json' }), `Sellbird-Jardin-mis-de-cote-${today()}.json`); }
  return 'Réglages › Synchronisation';
}
// renvoie 'identique', 'ancien', 'pris', 'garde', 'annule' ou 'illisible'
let synchroOccupe = false;
async function recevoirSynchro(p) {
  if (!p || p.app !== 'sellbird-jardin' || !p.root || !Array.isArray(p.root.clients) || !p.root.majLe) return 'illisible';
  if (synchroOccupe) return 'annule';
  synchroOccupe = true;
  try {
    const v = p.root.majLe, s = synchroEtat(), leurs = (p.root.synchro && p.root.synchro.versions) || [];
    if (v === root.majLe) { noterVersion(v); ecrire(); return 'identique'; }
    if (s.versions.includes(v)) return 'ancien';
    if (root.majLe && !donneesVides(root) && !leurs.includes(root.majLe)) {
      const autre = nomAppareil(p.appareil), ici = ceAppareil(), qd = t => new Date(t).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
      const r = await demander('⚠️ Modifié des deux côtés', [{ cle: 'choix',
        label: `Depuis la dernière synchronisation, il y a eu des changements sur ${ici} ET sur ${autre}. Lesquels garder ? L'autre version n'est pas perdue : elle est mise de côté dans une sauvegarde.`,
        options: { autre: `Prendre ceux de ${autre} (${qd(v)})`, ici: `Garder ceux de ${ici} (${qd(root.majLe)})` }, valeur: 'autre' }]);
      if (!r) return 'annule';
      if (r.choix === 'ici') { const ou = await mettreDeCote(p.root, autre); noterVersion(v); save(); toast(`📦 La version de ${autre} est mise de côté : ${esc(ou)}`); return 'garde'; }
      const ou = await mettreDeCote(JSON.parse(JSON.stringify(root)), ici); toast(`📦 L'ancienne version de ${ici} est mise de côté : ${esc(ou)}`);
    }
    // on prend les données reçues, en gardant les réglages d'affichage et l'état de synchronisation de cet appareil
    const neuf = completer(JSON.parse(JSON.stringify(p.root)));
    neuf.prefs = root.prefs;
    neuf.synchro = { ...s, versions: [...new Set([...s.versions, ...leurs, v])].slice(-SYNCHRO_MAX), recuLe: Date.now(), utilise: true };
    root = neuf; ecrire();
    return 'pris';
  } finally { synchroOccupe = false; }
}
// iPhone : bouton « Envoyer au PC » (menu Partager › Enregistrer dans Fichiers › iCloud Drive › Sellbird Jardin)
async function envoyerAuPC() {
  const p = paquetSynchro(), v = root.majLe;
  const r = await partagerOuTelecharger(new Blob([JSON.stringify(p)], { type: 'application/json' }), FICHIER_VERS_PC, 'Sellbird Jardin : envoi au PC');
  if (r === 'annulé') return;
  const s = synchroEtat(); s.envoye = v; s.envoyeLe = Date.now(); s.utilise = true; ecrire(); renderTout();
  toast(r === 'partagé' ? '📤 Choisis « Enregistrer dans Fichiers » › iCloud Drive › dossier Sellbird Jardin, et remplace l\'ancien fichier' : '📤 Fichier prêt : mets-le dans iCloud Drive › Sellbird Jardin');
}
// iPhone : bouton « Recevoir du PC » (choisir Sellbird-Jardin-depuis-PC.json dans iCloud Drive › Sellbird Jardin)
async function recevoirDuFichier(file) {
  let p; try { p = JSON.parse(await file.text()); } catch (e) { alert('Ce fichier n\'est pas lisible.'); return; }
  const r = await recevoirSynchro(p);
  const msg = { identique: '✅ Déjà à jour : le PC et ce téléphone ont les mêmes données', ancien: 'ℹ️ Ce fichier est plus ancien que tes données : rien à changer (sur le PC, ouvre Sellbird Jardin pour qu\'il envoie sa dernière version)',
    pris: '📥 Données du PC reçues', garde: '✅ Tes données sont gardées. Envoie-les au PC pour qu\'il les ait aussi', illisible: '⚠️ Ce fichier n\'est pas un fichier de synchronisation Sellbird Jardin', annule: '' }[r];
  if (msg) toast(msg, r === 'pris');
  renderTout();
}
// PC : toutes les 15 secondes, regarde si l'iPhone a déposé un fichier, puis dépose la dernière version du PC
let synchroPC = null, synchroReporte = '';
async function synchroPCTour() {
  if (!BUREAU || synchroOccupe) return;
  let r; try { r = await (await fetch('/api/synchro')).json(); } catch (e) { return; }
  const avant = !!(synchroPC && synchroPC.dossier); synchroPC = r;
  if (avant !== !!r.dossier && vueActive === 'reglages') renderTout();
  if (!r.dossier) return;
  if (r.recu && r.recu.nom + r.recu.modifie !== synchroReporte) {
    let p = null; try { p = JSON.parse(r.recu.texte); } catch (e) {}
    const res = await recevoirSynchro(p);
    if (res === 'annule') synchroReporte = r.recu.nom + r.recu.modifie;   // redemandé seulement quand un nouveau fichier arrive
    else {
      await fetch('/api/synchro/lu', { method: 'POST', headers: { 'X-Sellbird': '1' }, body: r.recu.nom }).catch(() => {});
      if (res === 'pris') { toast('📲 Données de l\'iPhone reçues', true); renderTout(); }
      if (res === 'illisible') toast('⚠️ Un fichier de l\'iPhone était illisible : il a été rangé dans « deja-recus »');
    }
  }
  const s = synchroEtat();
  if (!synchroOccupe && root.majLe && s.envoye !== root.majLe) {
    const v = root.majLe, p = paquetSynchro();
    const ok = await fetch('/api/synchro', { method: 'PUT', headers: { 'X-Sellbird': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(p) }).then(x => x.ok).catch(() => false);
    if (ok && root.majLe === v) { const s2 = synchroEtat(); s2.envoye = v; s2.envoyeLe = Date.now(); ecrire(); }
  }
}
if (BUREAU) { setTimeout(synchroPCTour, 3000); setInterval(synchroPCTour, 15000); addEventListener('focus', () => synchroPCTour()); }
document.addEventListener('change', e => { if (e.target.id === 'fichier-synchro' && e.target.files[0]) { recevoirDuFichier(e.target.files[0]); e.target.value = ''; } });

let cleEtat = null;
async function renderCle() {
  const zone = $('#cle-status'); if (!zone) return;
  if (!BUREAU) { zone.innerHTML = ''; return; }
  try { cleEtat = await (await fetch('/api/cle-sauvegarde')).json(); } catch (e) { return; }
  const c = cleEtat, der = c.derniere ? new Date(c.derniere) : null, jours = der ? Math.floor((Date.now() - der) / 86400000) : null;
  const quand = der ? `${der.toLocaleDateString('fr-FR')} à ${der.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}` : '';
  const ligne = (e, t) => `<div class="ligne-etat"><span class="e">${e}</span><span>${t}</span></div>`;
  let h;
  if (c.dossier) h = ligne('🔌', `<b>Clé de sauvegarde branchée</b> : ${esc(c.dossier)}. Une sauvegarde complète y est copiée dès que tes données changent (un fichier par jour, 30 jours gardés).${der ? ` Dernière : ${quand}.` : ''}`)
    + `<div class="boutons"><button class="btn sec" id="btn-cle-maintenant">Sauvegarder sur la clé maintenant</button></div>`;
  else {
    h = der ? ligne(jours >= 7 ? '⚠️' : '🔌', `Clé de sauvegarde pas branchée. Dernière sauvegarde sur la clé : ${quand}${jours >= 1 ? ` (il y a ${jours} jour${jours > 1 ? 's' : ''})` : ''}. Branche-la : la sauvegarde se fait toute seule en 2 minutes.`)
      : ligne('🔌', 'Pas encore de clé de sauvegarde. Branche une clé USB, puis choisis-la ci-dessous : Sellbird Jardin y sauvegardera tout seul dès qu\'elle est branchée.');
    const libres = c.lecteurs.filter(l => !l.preparee);
    if (libres.length) h += `<div class="boutons">${libres.map(l => `<button class="btn sec" data-cle-preparer="${esc(l.racine)}">Utiliser ${esc(l.nom)} pour les sauvegardes</button>`).join('')}</div>`;
  }
  if (zone.innerHTML !== h) zone.innerHTML = h;
}
document.addEventListener('click', async e => {
  const racine = e.target.dataset && e.target.dataset.clePreparer;
  if (racine) {
    if (!confirm(`Créer le dossier « Sellbird Jardin - sauvegardes » sur ${racine} ?\n\nUne sauvegarde complète y sera copiée dès que tes données changent, chaque fois que cette clé sera branchée.`)) return;
    const r = await fetch('/api/cle-sauvegarde/preparer', { method: 'POST', headers: { 'X-Sellbird': '1' }, body: racine }).catch(() => null);
    toast(r && r.ok ? '💾 Clé prête : première sauvegarde faite dessus' : '⚠️ Impossible d\'écrire sur cette clé', r && r.ok); renderCle();
  }
  if (e.target.id === 'btn-cle-maintenant') {
    const r = await fetch('/api/cle-sauvegarde/maintenant', { method: 'POST', headers: { 'X-Sellbird': '1' } }).then(x => x.json()).catch(() => null);
    toast(r && r.ok ? '💾 Sauvegarde copiée sur la clé' : '⚠️ Clé introuvable : est-elle bien branchée ?'); renderCle();
  }
});
if (BUREAU) setInterval(() => { if (vueActive === 'reglages') renderCle(); }, 8000);

/* ---------- copie hors ligne et mises à jour ---------- */
let swOk = false;
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.addEventListener('message', e => { if (e.data.type === 'maj') $('#maj').hidden = false; });
  navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(() => {
    swOk = true; if (navigator.onLine && navigator.serviceWorker.controller) navigator.serviceWorker.controller.postMessage({ type: 'check' });
    // l'outil PDF : le garder sur l'appareil dès maintenant, pour pouvoir faire des PDF sans réseau chez le client
    if (navigator.onLine) ['pdfmake.min.js', 'vfs_fonts.js'].forEach(f => fetch(PDFMAKE + f).catch(() => {}));
  }).catch(() => {});
}
