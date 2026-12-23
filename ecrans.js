/* Sellbird Jardin — les écrans : accueil, clients et leur jardin, devis, planning, factures, compta, réglages. */
'use strict';
let vueActive = 'accueil', clientSel = null, devisSel = null, factureSel = null, semaine = lundiDe(today()), anCompta = new Date().getFullYear(), filtreClients = '';
const clientDe = id => root.clients.find(c => c.id === id);
const nomClient = c => c ? `${c.prenom || ''} ${c.nom || ''}`.trim() || 'Client sans nom' : '—';
const devisDe = id => root.devis.find(d => d.id === id);
const factureDe = id => root.factures.find(f => f.id === id);
const STATUT_DEVIS = { brouillon: ['Brouillon', ''], pret: ['Prêt à envoyer', 'info'], envoye: ['Envoyé', 'info'], accepte: ['Accepté', 'ok'], refuse: ['Refusé', 'bad'] };
const badgeDevis = d => d.statut === 'brouillon' && d.num ? badge('En modification', 'warn') : badge(...STATUT_DEVIS[d.statut]);
const badge = (t, k) => `<span class="badge ${k || ''}">${esc(t)}</span>`;
const sapBadge = s => root.entreprise.sap.actif ? badge(s === 'oui' ? 'SAP' : s === 'non' ? 'hors SAP' : 'SAP ?', s === 'oui' ? 'ok' : s === 'non' ? '' : 'warn') : '';
const entrepriseIncomplete = () => !root.entreprise.nom || !root.entreprise.siren || !(Number(root.entreprise.tauxHoraire) > 0);

/* ---------- navigation et rendu ---------- */
function aller(v) { vueActive = v; renderTout(); scrollTo(0, 0); }
function renderTout() {
  const focus = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.b;
  document.documentElement.style.setProperty('--taille', root.prefs.taille || 1);
  $$('#nav button').forEach(b => b.classList.toggle('on', b.dataset.vue === vueActive));
  $$('.vue').forEach(s => s.classList.toggle('on', s.id === 'v-' + vueActive));
  ({ accueil: renderAccueil, clients: renderClients, devis: renderDevis, planning: renderPlanning, factures: renderFactures, compta: renderCompta, reglages: renderReglages })[vueActive]();
  const n = calculsAFaire();
  $('#nb-devis').textContent = n.devisRelance || ''; $('#nb-planning').textContent = n.retard || ''; $('#nb-factures').textContent = (n.impayees + n.aFacturer) || '';
  $('#tag-version').textContent = BUREAU ? `Installé · v${APP_VERSION}` : `v${APP_VERSION}`;
  if (focus) { const el = document.querySelector(`[data-b="${CSS.escape(focus)}"]`); if (el) el.focus(); }
}
$('#nav').addEventListener('click', e => { const b = e.target.closest('button[data-vue]'); if (b) aller(b.dataset.vue); });

/* ---------- champs liés aux données : data-b="genre:id:clé" ---------- */
function cible(genre, id) {
  if (genre === 'ent') return root.entreprise;
  if (genre === 'sap') return root.entreprise.sap;
  if (genre === 'cl') return clientDe(id);
  if (genre === 'zone') { const [c, z] = id.split('/'); return (clientDe(c) || { zones: [] }).zones.find(x => x.id === z); }
  if (genre === 'dv') return devisDe(id);
  if (genre === 'dl') { const [d, l] = id.split('/'); return (devisDe(d) || { lignes: [] }).lignes.find(x => x.id === l); }
  if (genre === 'fa') return factureDe(id);
  if (genre === 'fl') { const [f, l] = id.split('/'); return (factureDe(f) || { lignes: [] }).lignes.find(x => x.id === l); }
  if (genre === 'pr') return presta(id);
  if (genre === 'ct') return root.entreprise.cotisations[Number(id)];
  if (genre === 'it') return root.interventions.find(x => x.id === id);
  if (genre === 'pref') return root.prefs;
}
const champ = (b, val, attrs = '') => `<input data-b="${esc(b)}" value="${esc(val ?? '')}" ${attrs}>`;
const champN = (b, val, attrs = '') => `<input data-b="${esc(b)}" data-t="n" inputmode="decimal" class="n" value="${esc(val ?? '')}" ${attrs}>`;
const coche = (b, val, txt) => `<label class="coche"><input type="checkbox" data-b="${esc(b)}" ${val ? 'checked' : ''}><span>${txt}</span></label>`;
const choix = (b, val, opts) => `<select data-b="${esc(b)}">${Object.entries(opts).map(([k, v]) => `<option value="${esc(k)}" ${String(val) === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>`;
document.addEventListener('change', e => {
  const el = e.target, b = el.dataset && el.dataset.b; if (!b) return;
  const [genre, id, cle] = b.split(':'), o = cible(genre, id); if (!o) return;
  let v = el.type === 'checkbox' ? el.checked : el.value;
  if (el.dataset.t === 'n') v = v === '' ? '' : Number(String(v).replace(/\s/g, '').replace(',', '.')) || 0;
  const avant = o[cle];
  o[cle] = v;
  if (genre === 'dl') ajusterLigne(o, cle, avant);
  if (genre === 'ent' && cle === 'regime') root.entreprise.cotisations = (v === 'micro' ? COTIS_DEFAUT : COTIS_MSA).map(c => ({ ...c }));
  if (genre === 'fa' || genre === 'fl') { const f = factureDe(id.split('/')[0]); if (f) recalculerFacture(f); }
  save(); rendrePlusTard();
});
// on redessine l'écran après la saisie, mais jamais pendant un clic (sinon le bouton cliqué disparaîtrait avant le clic)
let pointeurBas = false, aRendre = false;
function rendrePlusTard() { if (pointeurBas) aRendre = true; else setTimeout(renderTout, 0); }
document.addEventListener('pointerdown', () => { pointeurBas = true; }, true);
document.addEventListener('pointerup', () => { pointeurBas = false; if (aRendre) { aRendre = false; setTimeout(renderTout, 0); } }, true);

/* ---------- ce qu'il y a à faire ---------- */
function calculsAFaire() {
  const auj = today();
  return {
    retard: root.interventions.filter(i => i.statut !== 'faite' && i.date < auj).length,
    duJour: root.interventions.filter(i => i.statut !== 'faite' && i.date === auj),
    devisRelance: root.devis.filter(d => d.statut === 'envoye' && joursEntre(d.envoyeLe || d.date, auj) >= 15).length,
    impayees: root.factures.filter(f => f.statut === 'emise' && f.type !== 'avoir' && resteDu(f) > 0 && f.echeance < auj).length,
    aFacturer: root.interventions.filter(i => i.statut === 'faite' && !i.facture).length,
  };
}
function declarationsDues() {
  if (estMsa()) return [];   // MSA : pas de déclaration du chiffre d'affaires chaque mois ou trimestre, mais une déclaration de revenus par an
  const auj = today(), an = new Date().getFullYear(), out = [];
  [an - 1, an].forEach(a => periodes(a).forEach(p => { if (p.au < auj && !(root.declarations[p.cle] || {}).fait && (!root.entreprise.debutActivite || p.au >= root.entreprise.debutActivite)) out.push(p); }));
  return out.filter(p => caPeriode(p.du, p.au) > 0 || p.limite >= auj);
}
function attestationsDues() {
  const an = new Date().getFullYear() - 1;
  if (!root.entreprise.sap.actif || new Date().getMonth() > 2) return [];
  return root.clients.filter(c => attestation(c.id, an).montant > 0 && !root.vus[`att-${an}-${c.id}`]);
}
function renderAccueil() {
  const n = calculsAFaire(), e = root.entreprise, an = new Date().getFullYear(), d = new Date();
  const todo = [];
  const t = (ico, txt, act) => todo.push(`<button class="todo" data-act="${esc(act)}"><span class="e">${ico}</span><span>${txt}</span><span class="go">›</span></button>`);
  if (entrepriseIncomplete()) t('🪪', '<b>Commence ici :</b> remplis ta fiche entreprise (nom, SIRET) et ton taux horaire', 'aller:reglages');
  if (!root.vus.prix && root.prestations.some(p => p.prix === '')) t('⏱️', 'Vérifie tes temps de travail et tes prix dans Réglages › Mes prestations : ce sont des exemples à régler', 'aller:reglages');
  n.duJour.forEach(i => t('🌿', `Aujourd'hui : ${esc(nomClient(clientDe(i.client)))} — ${esc(resumeLignes(i.lignes))}`, 'aller:planning'));
  if (n.retard) t('⏰', `${n.retard} intervention${n.retard > 1 ? 's' : ''} passée${n.retard > 1 ? 's' : ''} pas encore notée${n.retard > 1 ? 's' : ''} comme faite${n.retard > 1 ? 's' : ''}`, 'aller:planning');
  if (n.aFacturer) t('🧾', `${n.aFacturer} intervention${n.aFacturer > 1 ? 's' : ''} faite${n.aFacturer > 1 ? 's' : ''} à facturer`, 'aller:factures');
  if (n.impayees) t('💶', `${n.impayees} facture${n.impayees > 1 ? 's' : ''} non payée${n.impayees > 1 ? 's' : ''} après l'échéance`, 'aller:factures');
  if (n.devisRelance) t('📝', `${n.devisRelance} devis envoyé${n.devisRelance > 1 ? 's' : ''} depuis plus de 15 jours sans réponse : relance le client`, 'aller:devis');
  declarationsDues().forEach(p => t('📮', `Déclaration du chiffre d'affaires (${esc(p.nom)}) : ${eur(caPeriode(p.du, p.au))}, à faire avant le ${fmtD(p.limite)}`, 'aller:compta'));
  attestationsDues().forEach(c => t('📄', `Attestation fiscale ${an - 1} à envoyer à ${esc(nomClient(c))} avant le 31 mars`, 'aller:compta'));
  // iPhone ouvert dans Safari (pas depuis l'écran d'accueil) : Safari peut effacer les données d'un site peu visité
  { const s = synchroEtat(); if (!BUREAU && s.utilise && s.envoye !== root.majLe && Date.now() - (s.envoyeLe || 0) > 86400000) t('🔄', 'Des changements ne sont pas encore envoyés au PC : <b>Envoyer au PC</b>', 'synchro-envoyer'); }
  if (estIOS && !navigator.standalone) t('📲', '<b>Important :</b> ajoute Sellbird Jardin à ton écran d\'accueil (bouton Partager ⬆️ de Safari › « Sur l\'écran d\'accueil »), puis ouvre-le toujours depuis l\'icône : tes données y sont mieux gardées', 'aller:accueil');
  if (!root.derniereSauvegarde || joursEntre(root.derniereSauvegarde, today()) >= 7) t('💾', root.derniereSauvegarde ? `Dernière sauvegarde il y a ${joursEntre(root.derniereSauvegarde, today())} jours : fais-en une` : 'Fais ta première sauvegarde', 'sauvegarder');
  const ca = caAnnee(an), aEnc = r2(root.factures.filter(f => f.statut === 'emise').reduce((s, f) => s + resteDu(f), 0));
  $('#v-accueil').innerHTML = `
    <div class="hello"><div><h2>Bonjour${e.nom ? ' ' + esc(e.nom.split(' ')[0]) : ''} 🌿</h2><p>${JOURS[d.getDay()]} ${d.getDate()} ${MOIS[d.getMonth()]} ${d.getFullYear()}</p></div>
      <div class="boutons"><button class="btn" data-act="nouveau-client">+ Nouveau client</button><button class="btn sec" data-act="nouveau-devis">+ Nouveau devis</button></div></div>
    ${!root.vus.msa ? noteMsa(true) : ''}
    <div class="cols"><div class="card"><h2>À faire</h2>${todo.join('') || '<div class="vide">Rien d\'urgent. Bonne journée au jardin ! 🌤️</div>'}</div>
    <div class="card"><h2>Mon année ${an}</h2>
      <div class="chiffres"><div class="chiffre"><span>Encaissé</span><b>${eur(ca)}</b></div><div class="chiffre"><span>Reste à encaisser</span><b>${eur(aEnc)}</b></div>
      <div class="chiffre"><span>Charges sociales estimées</span><b>${texteCharges(ca)}</b></div></div>
      ${jauges(ca)}</div></div>`;
}
function jauges(ca) {
  const j = (titre, seuil, txt) => { const p = Math.min(100, ca / seuil * 100), k = p >= 100 ? 'bad' : p >= 85 ? 'warn' : '';
    return `<div class="jauge ${k}"><div class="t"><span>${titre}</span><span><b>${num(p)} %</b> de ${eur(seuil)}</span></div><div class="barre"><i style="width:${p}%"></i></div>${k ? `<div class="petit">${txt}</div>` : ''}</div>`; };
  return (root.entreprise.regime === 'micro' ? j('Plafond de la micro-entreprise', REGLES.plafondMicro, 'Au-delà de ce plafond deux années de suite, tu sors du régime micro : parles-en à ton comptable ou à l\'URSSAF.')
    : estMsa() ? j('Plafond du régime fiscal micro (micro-BIC)', REGLES.plafondMicro, 'Au-delà de ce plafond deux années de suite, tu sors du régime micro : parles-en à ton comptable.') : '')
    + (root.entreprise.tvaFranchise ? j('Seuil de la franchise de TVA', REGLES.tvaSeuil, `Au-delà de ${eur(REGLES.tvaSeuil)}, la TVA devient due l'année suivante ; au-delà de ${eur(REGLES.tvaSeuilMajore)}, dès le jour du dépassement. Prépare-toi à facturer la TVA.`) : '');
}
function noteMsa(fermable) {
  if (estMsa()) return `<div class="note ok"><b>🌾 Ton régime : MSA (entreprise de travaux paysagers)</b>Tes cotisations sont calculées chaque année sur ton <b>revenu professionnel</b>, pas sur ton chiffre d'affaires : la moyenne des 3 dernières années, ou l'année précédente si tu as choisi cette option (avant le 30 juin, pour 5 ans). Quand tu débutes, la MSA calcule d'abord des cotisations provisoires, puis les régularise. Chaque année, tu déclares tes revenus professionnels, même s'ils sont à zéro (sans déclaration, la MSA fixe un montant provisoire majoré). Tu peux demander à payer chaque mois.${fermable ? '<div class="boutons"><button class="btn sec petit" data-act="vu:msa">J\'ai compris, ne plus afficher ici</button></div>' : ''}</div>`;
  return `<div class="note warn"><b>⚠️ À vérifier avec la MSA : ton régime social</b>Selon la MSA, l'entretien de parcs et jardins relève en principe du régime agricole (MSA), et le statut d'auto-entrepreneur n'est pas ouvert à cette activité, sauf cas particuliers liés aux services à la personne. Appelle ta caisse MSA ou ta chambre de métiers pour confirmer ta situation. Le logiciel marche dans les deux cas : règle ton régime et tes taux dans Réglages.
  ${fermable ? '<div class="boutons"><button class="btn sec petit" data-act="vu:msa">J\'ai compris, ne plus afficher ici</button></div>' : ''}</div>`;
}

/* ---------- clients et leur jardin ---------- */
function nouveauClient() {
  const c = { id: uid(), civilite: '', prenom: '', nom: '', adresse: '', cp: '', ville: '', tel: '', email: '', jardinAdresse: '', note: '', zones: [], cree: today() };
  root.clients.push(c); clientSel = c.id; save(); aller('clients');
  setTimeout(() => { const el = $(`[data-b="cl:${c.id}:nom"]`); if (el) el.focus(); }, 50);
}
function renderClients() {
  const f = filtreClients.toLowerCase();
  const liste = root.clients.filter(c => !f || `${c.prenom} ${c.nom} ${c.ville} ${c.tel}`.toLowerCase().includes(f)).sort((a, b) => nomClient(a).localeCompare(nomClient(b)));
  if (!clientSel && liste.length) clientSel = liste[0].id;
  const c = clientDe(clientSel);
  $('#v-clients').innerHTML = `<div class="grid2"><div class="card liste"><h2>Mes clients (${root.clients.length})</h2>
    <input id="cherche-client" placeholder="🔎 Chercher un nom, une ville…" value="${esc(filtreClients)}" style="width:100%;margin-bottom:8px">
    <button class="btn" data-act="nouveau-client" style="width:100%;margin-bottom:10px">+ Nouveau client</button>
    ${liste.map(x => `<button class="item ${x.id === clientSel ? 'on' : ''}" data-act="client:${x.id}"><b>${esc(nomClient(x))}</b><div class="sous">${esc([x.ville, x.tel].filter(Boolean).join(' · ') || 'à compléter')} · ${x.zones.length} zone${x.zones.length > 1 ? 's' : ''}</div></button>`).join('') || '<div class="vide">Pas encore de client.</div>'}
  </div><div>${c ? ficheClient(c) : '<div class="card vide">Choisis ou crée un client.</div>'}</div></div>`;
}
$('#v-clients').addEventListener('input', e => { if (e.target.id === 'cherche-client') { filtreClients = e.target.value; const pos = e.target.selectionStart; renderClients(); const el = $('#cherche-client'); el.focus(); el.setSelectionRange(pos, pos); } });
function ficheClient(c) {
  const k = `cl:${c.id}:`;
  const devis = root.devis.filter(d => d.client === c.id), facts = root.factures.filter(f => f.client === c.id), inters = root.interventions.filter(i => i.client === c.id);
  return `<div class="card"><h2>👤 ${esc(nomClient(c))}</h2><div class="form">
    <label class="ch">Civilité${choix(k + 'civilite', c.civilite, { '': '—', 'M.': 'M.', 'Mme': 'Mme', 'M. et Mme': 'M. et Mme' })}</label>
    <label class="ch">Prénom${champ(k + 'prenom', c.prenom)}</label><label class="ch">Nom${champ(k + 'nom', c.nom)}</label>
    <label class="ch">Téléphone${champ(k + 'tel', c.tel, 'inputmode="tel"')}</label><label class="ch">E-mail${champ(k + 'email', c.email, 'type="email"')}</label>
    <label class="ch large">Adresse${champ(k + 'adresse', c.adresse)}</label><label class="ch">Code postal${champ(k + 'cp', c.cp, 'inputmode="numeric"')}</label><label class="ch">Ville${champ(k + 'ville', c.ville)}</label>
    <label class="ch large">Adresse du jardin, si différente${champ(k + 'jardinAdresse', c.jardinAdresse, 'placeholder="laisser vide si c\'est la même"')}</label>
    <label class="ch large">Notes (accès, portail, chien, préférences…)<textarea data-b="${k}note" rows="2">${esc(c.note)}</textarea></label></div>
    <div class="boutons">${c.tel ? `<a class="btn sec" href="tel:${esc(c.tel)}">📞 Appeler</a><a class="btn sec" href="sms:${esc(c.tel)}">💬 SMS</a>` : ''}
    <button class="btn" data-act="nouveau-devis:${c.id}">+ Devis pour ce client</button><button class="btn sec" data-act="nouvelle-inter:${c.id}">+ Intervention</button>
    <button class="btn danger" data-act="suppr-client:${c.id}">Supprimer</button></div></div>
  <div class="card"><h2>🌳 Son jardin</h2><p class="muted petit">Note chaque partie du jardin avec ses mesures : le devis se calcule tout seul à partir de ces zones.</p>
    ${c.zones.map(z => ficheZone(c, z)).join('') || '<div class="vide">Aucune zone : ajoute la pelouse, les haies, les arbres…</div>'}
    <div class="ajout-zones">${Object.entries(ZONES).map(([t, z]) => `<button class="btn sec petit" data-act="zone+:${c.id}:${t}">+ ${z.ico} ${z.nom}</button>`).join('')}</div></div>
  <div class="card"><h2>📂 Son historique</h2>
    ${devis.map(d => `<div>📝 <a href="#" data-act="devis:${d.id}">Devis ${esc(d.num || '(brouillon)')}</a> du ${fmtD(d.date)} — ${eur(totaux(d).ttc)} ${badgeDevis(d)}</div>`).join('')}
    ${inters.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 12).map(i => `<div>🌿 ${fmtD(i.date)} — ${esc(resumeLignes(i.lignes))} ${i.statut === 'faite' ? badge('faite', 'ok') : badge('prévue', 'info')}</div>`).join('')}
    ${facts.map(f => `<div>🧾 <a href="#" data-act="facture:${f.id}">${f.type === 'avoir' ? 'Avoir' : 'Facture'} ${esc(f.num || '(brouillon)')}</a> du ${fmtD(f.date)} — ${eur(f.ttc)} ${statutFacture(f)}</div>`).join('')}
    ${!devis.length && !facts.length && !inters.length ? '<div class="vide">Rien pour l\'instant.</div>' : ''}</div>`;
}
function ficheZone(c, z) {
  const t = ZONES[z.type], k = `zone:${c.id}/${z.id}:`;
  return `<div class="zone"><div class="tete"><b>${t.ico} ${t.nom}</b>${champ(k + 'nom', z.nom, 'placeholder="nom (ex. devant la maison)"')}<button class="btn danger petit" data-act="zone-:${c.id}:${z.id}">Retirer</button></div>
    <div class="champs">${t.champs.map(([cle, l, u]) => `<label>${l} (${u})${cle === 'dessus' ? choix(k + cle, z[cle] || 'non', { non: 'non', oui: 'oui' }) : cle === 'faces' ? choix(k + cle, z[cle] || '2', { 1: '1 face', 2: '2 faces' }) : champN(k + cle, z[cle])}</label>`).join('')}
    <label style="flex:1;min-width:160px">Remarque${champ(k + 'remarque', z.remarque, 'placeholder="essence, accès, pente…"')}</label></div></div>`;
}

/* ---------- devis ---------- */
function nouveauDevis(clientId) {
  const e = root.entreprise;
  const d = { id: uid(), num: '', date: today(), client: clientId || (root.clients[0] || {}).id || '', type: 'ponctuel', objet: '', duree: '', debut: '', validite: e.validite || 30,
    horsEtab: true, sapActif: e.sap.actif, tvaFranchise: e.tvaFranchise, tauxTva: e.tauxTva, lignes: [], statut: 'brouillon', choix: {} };
  root.devis.push(d); devisSel = d.id; save(); aller('devis');
}
function renderDevis() {
  const liste = [...root.devis].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  if (!devisSel && liste.length) devisSel = liste[0].id;
  const d = devisDe(devisSel);
  $('#v-devis').innerHTML = `<div class="grid2"><div class="card liste"><h2>Mes devis</h2>
    <button class="btn" data-act="nouveau-devis" style="width:100%;margin-bottom:10px" ${root.clients.length ? '' : 'disabled title="Crée d\'abord un client"'}>+ Nouveau devis</button>
    ${liste.map(x => `<button class="item ${x.id === devisSel ? 'on' : ''}" data-act="devis:${x.id}"><b>${esc(x.num || 'Brouillon')}</b> · ${esc(nomClient(clientDe(x.client)))}<div class="sous">${fmtD(x.date)} · ${eur(totaux(x).ttc)} ${badgeDevis(x)}${x.type === 'contrat' ? ' ' + badge('contrat', 'info') : ''}</div></button>`).join('') || '<div class="vide">Pas encore de devis.</div>'}
  </div><div>${d ? ficheDevis(d) : `<div class="card vide">${root.clients.length ? 'Crée un devis.' : 'Crée d\'abord un client et son jardin.'}</div>`}</div></div>`;
}
function ficheDevis(d) {
  const c = clientDe(d.client), k = `dv:${d.id}:`, t = totaux(d), fige = d.statut !== 'brouillon';
  const clients = Object.fromEntries(root.clients.map(x => [x.id, nomClient(x)]));
  const passages = d.type === 'contrat';
  const min = minutesDoc(d);
  let h = `<div class="card"><h2>📝 Devis ${esc(d.num || '(brouillon)')}${d.version > 1 ? ` — version ${d.version}` : ''} ${badgeDevis(d)}</h2>
    ${!(Number(root.entreprise.tauxHoraire) > 0) ? '<div class="note warn"><b>Taux horaire manquant</b>Indique ton taux horaire dans Réglages : sans lui, les prix calculés depuis le temps de travail restent à 0.</div>' : ''}
    <fieldset ${fige ? 'disabled' : ''} style="border:0;padding:0;margin:0"><div class="form"><label class="ch">Client${choix(k + 'client', d.client, clients)}</label>
    <label class="ch">Type${choix(k + 'type', d.type, { ponctuel: 'Travaux ponctuels', contrat: 'Contrat d\'entretien (plusieurs passages)' })}</label>
    <label class="ch">Date du devis${champ(k + 'date', d.date, 'type="date"')}</label><label class="ch">Validité (jours)${champN(k + 'validite', d.validite)}</label>
    <label class="ch">Début prévu${champ(k + 'debut', d.debut, 'type="date"')}</label>
    ${passages ? `<label class="ch">Durée du contrat${champ(k + 'duree', d.duree, 'placeholder="ex. de mars à novembre 2027"')}</label>` : ''}
    <label class="ch large">Objet${champ(k + 'objet', d.objet, 'placeholder="ex. Entretien du jardin : tonte, taille de la haie"')}</label></div>
    ${coche(k + 'horsEtab', d.horsEtab, 'Devis signé chez le client (ou après sa visite chez lui) : délai de rétractation de 14 jours et formulaire joint')}</fieldset>
    ${fige && d.statut !== 'accepte' ? '<p class="petit muted">Tant que le client n\'a pas accepté ce devis, tu peux le changer : bouton « ✏️ Modifier ».</p>' : ''}
    ${!fige && d.num ? `<div class="note warn"><b>Devis en cours de modification</b>Il garde son numéro. Quand tu as fini, appuie sur « Valider les modifications »${d.version > 1 ? ', puis renvoie-le au client : le PDF indique qu\'il remplace la version précédente' : ''}.</div>` : ''}</div>`;
  // construction depuis le jardin
  if (c && !fige) {
    d.choix = d.choix || {};
    h += `<div class="card"><h2>🌳 Construire depuis le jardin de ${esc(nomClient(c))}</h2>
      ${c.zones.length ? c.zones.map(z => { const ps = root.prestations.filter(p => p.zone === z.type);
        return `<div class="zone"><b>${ZONES[z.type].ico} ${ZONES[z.type].nom}${z.nom ? ' — ' + esc(z.nom) : ''}</b> <span class="muted petit">${esc(zoneTexte(z))}</span>
        <div class="choix-presta">${ps.map(p => { const key = z.id + '|' + p.id, ch = d.choix[key];
          return `<label><input type="checkbox" data-choix="${esc(key)}" ${ch ? 'checked' : ''}>${esc(p.nom)} ${sapBadge(p.sap)}${passages ? ` × <input class="pass" data-pass="${esc(key)}" value="${esc((ch && ch.passages) || ({ tonte: 20, ramassage: 20, bordures: 6, taillehaie: 2, desherbmassif: 6, desherballee: 4, feuilles: 3 }[p.id] || 1))}" inputmode="numeric"> passages` : ''}</label>`; }).join('') || '<span class="muted">Pas de prestation pour cette zone.</span>'}</div></div>`; }).join('')
        + `<div class="boutons"><button class="btn" data-act="generer:${d.id}">Ajouter les prestations cochées au devis</button></div>`
        : `<div class="vide">Ce client n'a pas encore de zones. <a href="#" data-act="client:${c.id}">Mesure son jardin</a>.</div>`}</div>`;
  }
  h += `<div class="card"><h2>Lignes du devis</h2><div class="tab-wrap"><table><tr><th>Désignation</th><th class="n">Quantité</th><th>Unité</th><th class="n">Temps (min)</th><th class="n">Prix unitaire</th>${passages ? '<th class="n">Passages</th>' : ''}<th class="n">Total</th>${root.entreprise.sap.actif ? '<th>SAP</th>' : ''}<th></th></tr>
    ${d.lignes.map(l => { const b = `dl:${d.id}/${l.id}:`; return `<tr><td>${fige ? esc(l.label) : champ(b + 'label', l.label)}</td><td class="n">${fige ? num(l.qte, 2) : champN(b + 'qte', l.qte)}</td><td>${esc(l.unite)}</td>
      <td class="n">${fige ? dureeTxt(Number(l.minutes) || 0) : champN(b + 'minutes', l.minutes) + (l.minutes >= 60 ? `<div class="petit muted">${dureeTxt(l.minutes)}</div>` : '')}</td>
      <td class="n">${fige ? eurPu(l.pu) : champN(b + 'pu', l.pu)}</td>${passages ? `<td class="n">${fige ? l.passages : champN(b + 'passages', l.passages)}</td>` : ''}<td class="n"><b>${eur(totalLigne(l))}</b></td>
      ${root.entreprise.sap.actif ? `<td>${fige ? sapBadge(l.sap) : choix(b + 'sap', l.sap, SAP_TXT)}</td>` : ''}<td>${fige ? '' : `<button class="btn danger petit" data-act="ligne-:${d.id}:${l.id}" title="Retirer">✕</button>`}</td></tr>`; }).join('')
    || `<tr><td colspan="9" class="vide">Coche des prestations ci-dessus, ou ajoute une ligne.</td></tr>`}</table></div>
    ${fige ? '' : `<div class="boutons"><select id="ajout-presta"><option value="">+ Ajouter une prestation…</option>${root.prestations.map(p => `<option value="${esc(p.id)}">${esc(p.nom)} (${esc(p.unite)})</option>`).join('')}<option value="libre">Ligne libre</option></select></div>
    <p class="petit muted">Le <b>temps</b> se change ligne par ligne, pour ce devis${passages ? ' (temps d\'un seul passage)' : ''} : le prix suit, sauf si tu as mis un prix fixe ou tapé le prix toi-même. Le client ne voit pas ce temps. Pour changer ton rythme sur tous les prochains devis : Réglages › Mes prestations.</p>`}
    <table class="totaux"><tr><td>Total HT</td><td class="n">${eur(t.ht)}</td></tr>${t.franchise ? '' : `<tr><td>TVA ${num(t.taux, 1)} %</td><td class="n">${eur(t.tva)}</td></tr>`}
    <tr class="fort"><td>${t.franchise ? 'Total à payer' : 'Total TTC'}</td><td class="n">${eur(t.ttc)}</td></tr>
    ${d.sapActif && t.sapTtc ? `<tr><td class="petit muted">dont services à la personne</td><td class="n petit">${eur(t.sapTtc)}</td></tr>` : ''}
    <tr><td class="petit muted">Temps de travail estimé</td><td class="n petit">${dureeTxt(min)}</td></tr></table>
    ${t.franchise ? '<p class="petit muted">TVA non applicable, art. 293 B du CGI (franchise en base).</p>' : ''}
    ${d.sapActif && d.lignes.some(l => l.sap === 'verifier') ? '<div class="note warn">Des lignes sont marquées « SAP ? » (abattage, dessouchage…) : les textes ne les citent pas. Elles sont comptées hors services à la personne tant que tu n\'as pas de réponse écrite.</div>' : ''}
    ${d.sapActif && t.sapTtc > REGLES.sapPlafond ? `<div class="note">Le crédit d'impôt du client est plafonné à ${eur(REGLES.sapPlafond)} de dépenses par an pour les petits travaux de jardinage.</div>` : ''}
    <div class="boutons">${actionsDevis(d)}</div></div>`;
  return h;
}
function actionsDevis(d) {
  const b = [], s = d.statut;
  if (s === 'brouillon') b.push(`<button class="btn" data-act="valider-devis:${d.id}" ${d.lignes.length ? '' : 'disabled'}>✔️ ${d.num ? 'Valider les modifications' : 'Valider le devis (numéro)'}</button>`);
  if (s === 'pret' || s === 'envoye' || s === 'refuse') b.push(`<button class="btn sec" data-act="modifier-devis:${d.id}">✏️ Modifier</button>`);
  if (s !== 'brouillon') b.push(`<button class="btn sec" data-act="pdf-devis:${d.id}">📄 PDF</button>`, `<button class="btn sec" data-act="mail-devis:${d.id}">✉️ Envoyer</button>`);
  if (s === 'pret' || s === 'envoye') b.push(`<button class="btn" data-act="signer:${d.id}">✍️ Faire signer sur l'écran</button>`, `<button class="btn sec" data-act="accepte:${d.id}">Accepté (signé sur papier)</button>`, `<button class="btn danger" data-act="refuse:${d.id}">Refusé</button>`);
  if (s === 'pret') b.push(`<button class="btn sec" data-act="envoye:${d.id}">Noter comme envoyé</button>`);
  if (s === 'envoye') { const c = clientDe(d.client); b.push(`<button class="btn sec" data-act="relance:${d.id}">🔔 Relancer${c && c.email ? '' : ' (SMS)'}</button>`); }
  if (s === 'accepte') b.push(`<button class="btn" data-act="planifier:${d.id}">📅 Planifier ${d.type === 'contrat' ? 'les passages' : 'l\'intervention'}</button>`);
  b.push(`<button class="btn sec" data-act="dupliquer:${d.id}">Dupliquer</button>`);
  if (s === 'brouillon' && !d.num) b.push(`<button class="btn danger" data-act="suppr-devis:${d.id}">Supprimer</button>`);
  return b.join('');
}
document.addEventListener('change', e => {
  const d = devisDe(devisSel); if (!d) return;
  if (e.target.dataset.choix) { const k = e.target.dataset.choix; if (e.target.checked) d.choix[k] = { passages: Number(($(`[data-pass="${CSS.escape(k)}"]`) || {}).value) || 1 }; else delete d.choix[k]; save(); }
  if (e.target.dataset.pass) { const k = e.target.dataset.pass; if (d.choix[k]) { d.choix[k].passages = Number(e.target.value) || 1; save(); } }
  if (e.target.id === 'ajout-presta' && e.target.value) {
    const v = e.target.value;
    if (v === 'libre') d.lignes.push({ id: uid(), presta: '', zone: '', label: 'Prestation', qte: 1, unite: 'forfait', pu: 0, passages: 1, sap: 'verifier', minutes: 0 });
    else { const l = ligneDepuis(presta(v), null, 1); l.minutes = Number(presta(v).temps) || 0; d.lignes.push(l); }
    save(); renderTout();
  }
});
function genererLignes(d) {
  const c = clientDe(d.client); let n = 0;
  c.zones.forEach(z => root.prestations.filter(p => p.zone === z.type).forEach(p => {
    const ch = d.choix[z.id + '|' + p.id]; if (!ch) return;
    const l = ligneDepuis(p, z, d.type === 'contrat' ? ch.passages : 1);
    const ancienne = d.lignes.findIndex(x => x.zone === z.id && x.presta === p.id);
    if (ancienne >= 0) d.lignes[ancienne] = { ...l, id: d.lignes[ancienne].id }; else d.lignes.push(l);
    n++;
  }));
  if (!n) { toast('Coche au moins une prestation'); return; }
  if (!d.objet) d.objet = `${d.type === 'contrat' ? 'Contrat d\'entretien du jardin' : 'Travaux de jardin'} : ${[...new Set(d.lignes.map(l => (presta(l.presta) || { nom: l.label }).nom.toLowerCase()))].slice(0, 4).join(', ')}`;
  d.choix = {}; save(); renderTout(); toast(`🌿 ${n} ligne${n > 1 ? 's' : ''} ajoutée${n > 1 ? 's' : ''} au devis`);
}
const resumeLignes = ls => [...new Set((ls || []).map(l => (presta(l.presta) || { nom: l.label }).nom))].join(', ') || '—';
async function creerPdf(promesse) {
  try { return await promesse; }
  catch (err) { alert('Le PDF n\'a pas pu être créé. La première fois, il faut internet pour charger l\'outil PDF ; ensuite il marche hors ligne.\n\n' + err.message); return null; }
}
// bouton « PDF » : téléchargé sur le PC ; sur iPhone, menu Partager (Enregistrer dans Fichiers, Imprimer…)
async function telechargerPdf(promesse, nom) {
  const blob = await creerPdf(promesse); if (!blob) return false;
  return (await partagerOuTelecharger(blob, nom, nom)) !== 'annulé';
}
// envoi : sur iPhone, menu Partager avec le PDF déjà joint (Mail, Messages, WhatsApp) ; sur le PC, PDF téléchargé + messagerie
async function envoyerPdf(promesse, nom, sujet, texte, to) {
  const blob = await creerPdf(promesse); if (!blob) return false;
  if (estIOS) { const r = await partagerOuTelecharger(blob, nom, sujet, texte); if (r === 'partagé') return true; if (r === 'annulé') return false; }
  else telecharger(blob, nom);
  mail(to, sujet, texte + `\n\n(PDF joint : ${nom})`);
  toast('📎 PDF téléchargé : joins-le au message avant d\'envoyer');
  return true;
}
const nomPdfDevis = d => `Devis-${d.num}${d.version > 1 ? `-v${d.version}` : ''}-${nomFichier(nomClient(clientDe(d.client)))}.pdf`;
async function envoyerDevis(d) {
  const c = clientDe(d.client), nom = nomPdfDevis(d), modifie = d.version > 1;
  const ok = await envoyerPdf(pdfDevis(d), nom, `Devis ${d.num} — ${root.entreprise.nom}`, `Bonjour ${nomClient(c)},\n\nVeuillez trouver ci-joint mon devis ${modifie ? 'modifié ' : ''}n° ${d.num} pour ${d.objet || 'l\'entretien de votre jardin'}, d'un montant de ${eur(totaux(d).ttc)}.${modifie ? ' Il remplace celui que vous avez reçu.' : ''}\n\nJe reste à votre disposition pour toute question.\n\n${signature()}`, c && c.email);
  if (ok && d.statut === 'pret') { d.statut = 'envoye'; d.envoyeLe = today(); save(); renderTout(); }
}
const signature = () => `Cordialement,\n${root.entreprise.nom}${root.entreprise.tel ? '\n' + root.entreprise.tel : ''}`;

/* ---------- petite fenêtre de questions (dates avec le calendrier du téléphone) ---------- */
function demander(titre, champs) {
  return new Promise(fini => {
    const o = $('#demande');
    o.querySelector('h2').textContent = titre;
    o.querySelector('.champs').innerHTML = champs.map(c => `<label class="ch">${esc(c.label)}${c.options
      ? `<select data-k="${c.cle}">${Object.entries(c.options).map(([k, v]) => `<option value="${esc(k)}" ${k === c.valeur ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>`
      : `<input data-k="${c.cle}" type="${c.type === 'date' ? 'date' : 'text'}" ${c.type === 'nombre' ? 'inputmode="decimal"' : ''} value="${esc(c.valeur ?? '')}">`}</label>`).join('');
    o.classList.add('on');
    const fin = v => { o.classList.remove('on'); $('#demande-ok').onclick = $('#demande-annuler').onclick = null; fini(v); };
    $('#demande-ok').onclick = () => {
      const r = {};
      for (const c of champs) {
        const v = o.querySelector(`[data-k="${c.cle}"]`).value.trim();
        if (c.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(v)) { alert(`Choisis une date pour « ${c.label} ».`); return; }
        r[c.cle] = c.type === 'nombre' ? Number(v.replace(/\s/g, '').replace(',', '.')) || 0 : v;
      }
      fin(r);
    };
    $('#demande-annuler').onclick = () => fin(null);
  });
}

async function planifier(d) {
  const contrat = d.type === 'contrat', nb0 = contrat ? Math.max(...d.lignes.map(l => Number(l.passages) || 1)) : 1;
  const r = await demander(contrat ? `Planifier ${nb0} passages` : 'Planifier l\'intervention', [
    { cle: 'date', label: contrat ? 'Date du premier passage' : 'Date de l\'intervention', type: 'date', valeur: d.debut || today() },
    ...(contrat ? [{ cle: 'pas', label: 'Un passage toutes les … semaines', type: 'nombre', valeur: '2' }] : [])]);
  if (!r) return;
  const d0 = r.date, nb = nb0, pas = contrat ? Math.max(1, Math.round(r.pas) || 1) : 0;
  for (let i = 0; i < nb; i++) {
    const lignes = d.lignes.filter(l => i < (Number(l.passages) || 1)).map(l => ({ ...l, id: uid(), passages: 1 }));
    root.interventions.push({ id: uid(), client: d.client, devis: d.id, date: addDays(d0, i * pas * 7), lignes, dureePrevue: r2(lignes.reduce((s, l) => s + (Number(l.minutes) || 0), 0)), statut: 'prevue', dureeReelle: '', note: '' });
  }
  d.planifie = true; semaine = lundiDe(d0); save(); aller('planning');
  toast(`📅 ${nb} intervention${nb > 1 ? 's' : ''} au planning. Les lignes avec moins de passages (taille de haie…) sont dans les premiers : déplace-les à la bonne saison.`);
}

/* ---------- signature sur l'écran ---------- */
let signD = null, traits = 0, dernier = null;
const pad = $('#sign-pad'), ctx = pad.getContext('2d');
function padReset() { const r = pad.getBoundingClientRect(), k = devicePixelRatio || 1; pad.width = r.width * k; pad.height = r.height * k; ctx.setTransform(k, 0, 0, k, 0, 0); ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.strokeStyle = '#10204a'; traits = 0; }
function ouvrirSignature(d) {
  signD = d; const t = totaux(d);
  $('#sign-titre').textContent = `Signature du devis n° ${d.num}`;
  $('#sign-info').textContent = `${nomClient(clientDe(d.client))} — ${eur(t.ttc)}.${d.horsEtab ? ' Le client garde 14 jours pour se rétracter, aucun paiement avant 7 jours.' : ''}`;
  $('#sign-nom').value = nomClient(clientDe(d.client));
  $('#sign-ok-txt').textContent = `J'ai lu le devis n° ${d.num} d'un montant de ${eur(t.ttc)} et je l'accepte : bon pour accord.`;
  $('#sign-ok').checked = false; $('#sign-anticipe').checked = false; $('#sign-anticipe-l').style.display = d.horsEtab ? '' : 'none';
  $('#sign-overlay').classList.add('on'); padReset();
}
pad.addEventListener('pointerdown', e => { pad.setPointerCapture(e.pointerId); const r = pad.getBoundingClientRect(); dernier = [e.clientX - r.left, e.clientY - r.top]; });
pad.addEventListener('pointermove', e => { if (!dernier) return; const r = pad.getBoundingClientRect(), p = [e.clientX - r.left, e.clientY - r.top]; ctx.beginPath(); ctx.moveTo(...dernier); ctx.lineTo(...p); ctx.stroke(); dernier = p; traits++; });
['pointerup', 'pointercancel', 'pointerleave'].forEach(t => pad.addEventListener(t, () => dernier = null));
$('#sign-effacer').onclick = padReset;
$('#sign-annuler').onclick = () => { $('#sign-overlay').classList.remove('on'); signD = null; };
$('#sign-valider').onclick = () => {
  const nom = $('#sign-nom').value.trim();
  if (!nom) return alert('Indique le nom du client.');
  if (!$('#sign-ok').checked) return alert('Le client doit cocher « bon pour accord ».');
  if (traits < 15) return alert('Le client doit signer dans le cadre.');
  const out = document.createElement('canvas'); out.width = 480; out.height = 160; const o = out.getContext('2d'); o.fillStyle = '#fff'; o.fillRect(0, 0, 480, 160); o.drawImage(pad, 0, 0, 480, 160);
  signD.signature = { img: out.toDataURL('image/png'), nom, at: new Date().toISOString(), mention: $('#sign-ok-txt').textContent, anticipe: signD.horsEtab && $('#sign-anticipe').checked };
  signD.statut = 'accepte'; signD.accepteLe = today();
  $('#sign-overlay').classList.remove('on'); signD = null; save(); renderTout(); toast('🎉 Devis signé ! Envoie sa copie au client (bouton PDF ou e-mail).', true);
};

/* ---------- planning ---------- */
function renderPlanning() {
  const jours = [0, 1, 2, 3, 4, 5, 6].map(i => addDays(semaine, i)), auj = today();
  const retard = root.interventions.filter(i => i.statut !== 'faite' && i.date < semaine);
  const total = jours.reduce((s, j) => s + root.interventions.filter(i => i.date === j).reduce((t, i) => t + (Number(i.dureePrevue) || 0), 0), 0);
  $('#v-planning').innerHTML = `<div class="card"><div class="hello" style="margin:0"><div><h2 style="font-size:1.3rem">📅 Semaine du ${fmtD(semaine)}</h2><p>${dureeTxt(total)} de travail prévu</p></div>
    <div class="boutons" style="margin:0"><button class="btn sec" data-act="sem:-7">‹ Précédente</button><button class="btn sec" data-act="sem:0">Cette semaine</button><button class="btn sec" data-act="sem:7">Suivante ›</button><button class="btn" data-act="nouvelle-inter:">+ Intervention</button></div></div></div>
    ${retard.length ? `<div class="card"><h2>⏰ Pas encore notées comme faites</h2>${retard.sort((a, b) => a.date.localeCompare(b.date)).map(carteInter).join('')}</div>` : ''}
    <div class="semaine">${jours.map(j => { const its = root.interventions.filter(i => i.date === j); if (new Date(j + 'T12:00').getDay() === 0 && !its.length) return '';
      return `<div class="jour ${j === auj ? 'auj' : ''}"><h3>${JOURS[new Date(j + 'T12:00').getDay()]} ${fmtD(j).slice(0, 5)}</h3>${its.map(carteInter).join('') || '<span class="muted petit">—</span>'}</div>`; }).join('')}</div>`;
}
const lieuItineraire = c => c.jardinAdresse || [c.adresse, [c.cp, c.ville].filter(Boolean).join(' ')].filter(Boolean).join(', ');
function carteInter(i) {
  const c = clientDe(i.client);
  return `<div class="inter ${i.statut === 'faite' ? 'fait' : ''}"><b>${esc(nomClient(c))}</b>${i.date < semaine ? ` <span class="muted">(${fmtD(i.date)})</span>` : ''}<div class="petit">${esc(resumeLignes(i.lignes))}</div>
    <div class="petit muted">${esc((c && (c.jardinAdresse || [c.adresse, c.ville].filter(Boolean).join(', '))) || '')} · ${i.statut === 'faite' ? 'fait en ' + dureeTxt(i.dureeReelle || i.dureePrevue || 0) : 'prévu ' + dureeTxt(i.dureePrevue || 0)}${i.facture ? ' · facturé' : ''}</div>
    <div class="boutons">${i.statut !== 'faite' ? `<button class="btn petit" data-act="fait:${i.id}">✔ Fait</button><button class="btn sec petit" data-act="deplacer:${i.id}">Déplacer</button>` : i.facture ? '' : `<button class="btn sec petit" data-act="pasfait:${i.id}">Annuler « fait »</button>`}
    ${c && c.tel && i.statut !== 'faite' ? `<a class="btn sec petit" href="sms:${esc(c.tel)}?body=${encodeURIComponent(`Bonjour, je passerai le ${fmtD(i.date)} pour l'entretien de votre jardin. ${root.entreprise.nom}`)}">💬 Prévenir</a>` : ''}
    ${c && i.statut !== 'faite' && lieuItineraire(c) ? `<a class="btn sec petit" target="_blank" rel="noopener" href="${estIOS ? 'https://maps.apple.com/?daddr=' : 'https://www.google.com/maps/dir/?api=1&destination='}${encodeURIComponent(lieuItineraire(c))}">🧭 Itinéraire</a>` : ''}
    ${!i.facture ? `<button class="btn danger petit" data-act="suppr-inter:${i.id}">✕</button>` : ''}</div></div>`;
}
async function nouvelleIntervention(clientId) {
  if (!root.clients.length) { alert('Crée d\'abord un client.'); aller('clients'); return; }
  const c0 = clientDe(clientId) || clientDe(clientSel) || root.clients[0];
  const r = await demander('Nouvelle intervention', [
    { cle: 'client', label: 'Client', options: Object.fromEntries(root.clients.map(x => [x.id, nomClient(x)])), valeur: c0.id },
    { cle: 'date', label: 'Date', type: 'date', valeur: today() }, { cle: 'heures', label: 'Durée prévue (heures)', type: 'nombre', valeur: '2' }]);
  if (!r) return;
  const c = clientDe(r.client), heures = r.heures;
  const p = presta('heure') || { id: 'heure', nom: 'Heure de jardinage', unite: 'h', temps: 60, prix: '', sap: 'oui' };
  const l = { ...ligneDepuis(p, null, 1), qte: heures, minutes: 60 };
  root.interventions.push({ id: uid(), client: c.id, devis: '', date: r.date, lignes: [l], dureePrevue: heures * 60, statut: 'prevue', dureeReelle: '', note: '' });
  semaine = lundiDe(r.date); save(); aller('planning');
  toast('📅 Intervention ajoutée, facturée à l\'heure (modifiable sur la facture)');
}

/* ---------- factures ---------- */
function statutFacture(f) {
  if (f.statut === 'brouillon') return badge('Brouillon');
  if (f.type === 'avoir') return badge('Avoir', 'info');
  const r = resteDu(f);
  if (r <= 0) return badge(avoirsDe(f) >= f.ttc ? 'Annulée' : 'Payée', 'ok');
  return f.echeance < today() ? badge('En retard', 'bad') : badge(paye(f) ? 'Payée en partie' : 'À payer', 'warn');
}
function renderFactures() {
  const liste = [...root.factures].sort((a, b) => (b.num || 'Z').localeCompare(a.num || 'Z'));
  const aFacturer = root.clients.map(c => ({ c, its: root.interventions.filter(i => i.client === c.id && i.statut === 'faite' && !i.facture) })).filter(x => x.its.length);
  const f = factureDe(factureSel);
  $('#v-factures').innerHTML = `<div class="grid2"><div><div class="card"><h2>🧾 À facturer</h2>
    ${aFacturer.map(({ c, its }) => `<div class="zone"><b>${esc(nomClient(c))}</b> — ${its.length} intervention${its.length > 1 ? 's' : ''} (${its.map(i => fmtD(i.date).slice(0, 5)).join(', ')})<div class="boutons"><button class="btn petit" data-act="facturer:${c.id}">Faire la facture</button></div></div>`).join('') || '<div class="vide petit">Rien à facturer : note tes interventions comme faites dans le planning.</div>'}
    <div class="boutons"><button class="btn sec petit" data-act="facture-libre">+ Facture sans intervention</button></div></div>
    <div class="card liste"><h2>Mes factures</h2>${liste.map(x => `<button class="item ${x.id === factureSel ? 'on' : ''}" data-act="facture:${x.id}"><b>${esc(x.num || 'Brouillon')}</b> · ${esc(nomClient(clientDe(x.client)))}<div class="sous">${fmtD(x.date)} · ${eur(x.ttc)} ${statutFacture(x)}</div></button>`).join('') || '<div class="vide">Pas encore de facture.</div>'}</div></div>
    <div>${f ? ficheFacture(f) : '<div class="card vide">Choisis une facture, ou fais-en une depuis « À facturer ».</div>'}</div></div>`;
}
function recalculerFacture(f) { const t = totaux(f); f.ht = t.ht; f.ttc = t.ttc; f.sapTtc = t.sapTtc; }
function creerFacture(clientId, interventions) {
  const e = root.entreprise;
  const lignes = interventions.flatMap(i => i.lignes.map(l => ({ ...l, id: uid(), label: interventions.length > 1 ? `${fmtD(i.date).slice(0, 5)} — ${l.label}` : l.label })));
  const f = { id: uid(), num: '', type: 'facture', date: today(), echeance: today(), client: clientId, objet: 'Entretien du jardin', lignes, interventions: interventions.map(i => i.id),
    datesPrestation: [...new Set(interventions.map(i => i.date))].sort(), sapActif: e.sap.actif, tvaFranchise: e.tvaFranchise, tauxTva: e.tauxTva, paiements: [], statut: 'brouillon' };
  recalculerFacture(f); root.factures.push(f); interventions.forEach(i => i.facture = f.id); factureSel = f.id; save(); aller('factures');
}
function ficheFacture(f) {
  const c = clientDe(f.client), k = `fa:${f.id}:`, brouillon = f.statut === 'brouillon', t = totaux(f);
  const clients = Object.fromEntries(root.clients.map(x => [x.id, nomClient(x)]));
  return `<div class="card"><h2>🧾 ${f.type === 'avoir' ? 'Avoir' : 'Facture'} ${esc(f.num || '(brouillon)')} ${statutFacture(f)}</h2>
    ${brouillon ? `<div class="form"><label class="ch">Client${choix(k + 'client', f.client, clients)}</label><label class="ch">Date${champ(k + 'date', f.date, 'type="date"')}</label>
      <label class="ch">Échéance${champ(k + 'echeance', f.echeance, 'type="date"')}</label><label class="ch large">Objet${champ(k + 'objet', f.objet)}</label></div>`
      : `<p class="muted">${esc(nomClient(c))} · le ${fmtD(f.date)}${f.type !== 'avoir' ? ` · échéance ${fmtD(f.echeance)}` : ''} · ${esc(f.objet || '')}</p>`}
    <div class="tab-wrap"><table><tr><th>Désignation</th><th class="n">Quantité</th><th>Unité</th><th class="n">Prix unitaire</th><th class="n">Total</th>${f.sapActif ? '<th>SAP</th>' : ''}<th></th></tr>
    ${f.lignes.map(l => { const b = `fl:${f.id}/${l.id}:`; return `<tr><td>${brouillon ? champ(b + 'label', l.label) : esc(l.label)}</td><td class="n">${brouillon ? champN(b + 'qte', l.qte) : num(l.qte, 2)}</td><td>${esc(l.unite)}</td>
      <td class="n">${brouillon ? champN(b + 'pu', l.pu) : eurPu(l.pu)}</td><td class="n"><b>${eur(totalLigne(l))}</b></td>${f.sapActif ? `<td>${brouillon ? choix(b + 'sap', l.sap, SAP_TXT) : sapBadge(l.sap)}</td>` : ''}
      <td>${brouillon ? `<button class="btn danger petit" data-act="fligne-:${f.id}:${l.id}">✕</button>` : ''}</td></tr>`; }).join('')}</table></div>
    ${brouillon ? '<div class="boutons"><button class="btn sec petit" data-act="fligne+:' + f.id + '">+ Ligne</button></div>' : ''}
    <table class="totaux"><tr><td>Total HT</td><td class="n">${eur(t.ht)}</td></tr>${t.franchise ? '' : `<tr><td>TVA</td><td class="n">${eur(t.tva)}</td></tr>`}<tr class="fort"><td>${t.franchise ? 'Total à payer' : 'Total TTC'}</td><td class="n">${eur(t.ttc)}</td></tr>
    ${f.sapActif && t.sapTtc ? `<tr><td class="petit muted">dont services à la personne</td><td class="n petit">${eur(t.sapTtc)}</td></tr>` : ''}</table>
    <div class="boutons">${brouillon ? `<button class="btn" data-act="emettre:${f.id}">✔️ Valider la facture (numéro définitif)</button><button class="btn danger" data-act="suppr-facture:${f.id}">Supprimer le brouillon</button>`
      : `<button class="btn sec" data-act="pdf-facture:${f.id}">📄 PDF</button><button class="btn sec" data-act="mail-facture:${f.id}">✉️ Envoyer</button>${f.type !== 'avoir' && avoirsDe(f) < f.ttc ? `<button class="btn danger" data-act="avoir:${f.id}">Annuler par un avoir</button>` : ''}`}</div>
    ${brouillon ? '<p class="petit muted">Une facture validée ne se modifie plus et ne se supprime plus : pour la corriger, on fait un avoir.</p>' : ''}</div>
    ${!brouillon && f.type !== 'avoir' ? `<div class="card"><h2>💶 Paiements</h2>
      ${(f.paiements || []).map((p, i) => `<div>✅ ${fmtD(p.date)} — ${eur(p.montant)} — ${MODES[p.mode] || p.mode} <button class="btn danger petit" data-act="paie-:${f.id}:${i}">✕</button></div>`).join('') || '<p class="muted">Aucun paiement reçu.</p>'}
      ${resteDu(f) > 0 ? `<div class="form" style="margin-top:8px"><label class="ch">Reçu le<input type="date" id="paie-date" value="${today()}"></label><label class="ch">Montant<input id="paie-montant" inputmode="decimal" value="${num(resteDu(f), 2).replace(/\s/g, '')}"></label>
        <label class="ch">Moyen<select id="paie-mode">${Object.entries(MODES).map(([k2, v]) => `<option value="${k2}">${v}</option>`).join('')}</select></label></div>
        <div class="boutons"><button class="btn" data-act="paie+:${f.id}">Noter le paiement</button>${c && (c.email || c.tel) && f.echeance < today() ? `<button class="btn sec" data-act="relance-facture:${f.id}">🔔 Relancer</button>` : ''}</div>
        ${f.sapActif && t.sapTtc ? '<p class="petit muted">Services à la personne : un paiement en espèces n\'ouvre pas droit au crédit d\'impôt du client.</p>' : ''}` : '<p class="note ok">Facture soldée.</p>'}</div>` : ''}
    ${f.type === 'avoir' ? `<div class="card"><h2>Remboursement</h2>${f.rembourse ? `<p>Remboursé le ${fmtD(f.rembourse.date)} (${MODES[f.rembourse.mode]}) : compté en moins dans le livre des recettes.</p>` : `<p class="muted">Si le client avait déjà payé et que tu le rembourses, note-le ici.</p><div class="boutons"><button class="btn sec" data-act="rembourse:${f.id}">Noter le remboursement</button></div>`}</div>` : ''}`;
}

/* ---------- compta : livre des recettes, déclarations, seuils, attestations ---------- */
function renderCompta() {
  const an = anCompta, du = `${an}-01-01`, au = `${an}-12-31`, rec = recettes(du, au), ca = caPeriode(du, au), e = root.entreprise;
  const ans = [...new Set([new Date().getFullYear(), ...root.factures.map(f => Number(f.date.slice(0, 4)))])].sort((a, b) => b - a);
  const clientsSap = e.sap.actif ? root.clients.map(c => ({ c, a: attestation(c.id, an) })).filter(x => x.a.montant > 0 || x.a.especes > 0) : [];
  $('#v-compta').innerHTML = `<div class="card"><div class="hello" style="margin:0"><div><h2 style="font-size:1.3rem">📒 Compta ${an}</h2><p>Encaissé : <b>${eur(ca)}</b> · charges sociales estimées : <b>${texteCharges(ca)}</b></p></div>
    <label class="ch">Année<select id="an-compta">${ans.map(a => `<option ${a === an ? 'selected' : ''}>${a}</option>`).join('')}</select></label></div>${jauges(ca)}</div>
    ${estMsa() ? `<div class="card"><h2>🌾 MSA : mon revenu ${an}</h2><table class="totaux" style="margin-left:0"><tr><td>Chiffre d'affaires encaissé</td><td class="n">${eur(ca)}</td></tr>
      <tr><td>Abattement micro-BIC (${num(e.abattement)} %)</td><td class="n">− ${eur(r2(ca - assiette(ca)))}</td></tr><tr class="fort"><td>Revenu professionnel estimé</td><td class="n">${eur(assiette(ca))}</td></tr>
      <tr><td>Charges sociales estimées${tauxCotis() > 0 ? ` (${num(tauxCotis(), 2)} %)` : ''}</td><td class="n">${texteCharges(ca)}</td></tr></table>
      <p class="petit muted">C'est ce revenu que tu déclares chaque année à la MSA (déclaration des revenus professionnels). La MSA calcule tes cotisations sur la moyenne des 3 dernières années, ou sur l'année précédente si tu as choisi cette option. ${tauxCotis() > 0 ? '' : 'Pour voir une estimation des charges, mets le taux donné par ta MSA dans Réglages.'}</p></div>` : ''}
    <div class="card" ${estMsa() ? 'hidden' : ''}><h2>📮 Déclarations du chiffre d'affaires (${e.periodicite === 'mois' ? 'chaque mois' : 'chaque trimestre'})</h2>
    <p class="petit muted">Le chiffre à déclarer est ce que tu as <b>encaissé</b> sur la période. Les charges sont une estimation avec tes taux (${num(tauxCotis(), 2)} %) : le montant exact est calculé ${e.regime === 'micro' ? 'sur autoentrepreneur.urssaf.fr' : 'par ta caisse'}.</p>
    <div class="tab-wrap"><table><tr><th>Période</th><th class="n">Encaissé</th><th class="n">Charges estimées</th><th>À déclarer avant le</th><th>Faite</th></tr>
    ${periodes(an).map(p => { const v = caPeriode(p.du, p.au), dec = root.declarations[p.cle] || {}, passe = p.au < today();
      return `<tr><td>${esc(p.nom)}</td><td class="n">${eur(v)}</td><td class="n">${texteCharges(v)}</td><td>${fmtD(p.limite)} ${passe && !dec.fait && p.limite < today() && (root.entreprise.debutActivite ? p.au >= root.entreprise.debutActivite : v > 0) ? badge('en retard', 'bad') : ''}</td>
      <td>${passe ? `<label class="coche"><input type="checkbox" data-decl="${p.cle}" ${dec.fait ? 'checked' : ''}>${dec.fait ? fmtD(dec.fait) : ''}</label>` : '<span class="muted petit">en cours</span>'}</td></tr>`; }).join('')}</table></div>
    <p class="petit muted">Dates limites habituelles : fin du mois qui suit (déclaration mensuelle) ; 30 avril, 31 juillet, 31 octobre et 31 janvier (trimestrielle). Vérifie-les sur ton espace en ligne.</p></div>
    <div class="card"><h2>📗 Livre des recettes ${an}</h2><p class="petit muted">Obligatoire : chaque encaissement, dans l'ordre des dates, avec le client, la facture, le montant et le moyen de paiement. À garder 10 ans.</p>
    <div class="tab-wrap"><table><tr><th>Date</th><th>Client</th><th>Pièce</th><th>Nature</th><th class="n">Montant</th><th>Moyen</th></tr>
    ${rec.map(r => `<tr><td>${fmtD(r.date)}</td><td>${esc(nomClient(clientDe(r.facture.client)))}</td><td>${esc(r.facture.num)}</td><td>${r.montant < 0 ? 'Remboursement (avoir)' : 'Prestations de services'}</td><td class="n">${eur(r.montant)}</td><td>${esc(MODES[r.mode] || r.mode)}</td></tr>`).join('') || '<tr><td colspan="6" class="vide">Aucun encaissement cette année.</td></tr>'}
    <tr><td colspan="4"><b>Total</b></td><td class="n"><b>${eur(ca)}</b></td><td></td></tr></table></div>
    <div class="boutons"><button class="btn sec" data-act="export-recettes">⬇️ Exporter pour Excel (CSV)</button><button class="btn sec" data-act="imprimer">🖨️ Imprimer</button></div></div>
    ${e.sap.actif ? `<div class="card"><h2>📄 Attestations fiscales ${an} (services à la personne)</h2><p class="petit muted">À remettre à chaque client avant le 31 mars ${an + 1}. Montant = ce que le client a payé en ${an} pour les petits travaux de jardinage, hors espèces.</p>
      ${clientsSap.map(({ c, a }) => `<div class="zone"><b>${esc(nomClient(c))}</b> — ${eur(a.montant)}${a.especes ? ` <span class="muted petit">(+ ${eur(a.especes)} en espèces, non attestés)</span>` : ''}
        ${root.vus[`att-${an}-${c.id}`] ? badge('remise le ' + fmtD(root.vus[`att-${an}-${c.id}`]), 'ok') : ''}<div class="boutons"><button class="btn sec petit" data-act="attestation:${c.id}:${an}">📄 PDF</button><button class="btn sec petit" data-act="att-mail:${c.id}:${an}">✉️ Envoyer</button>
        ${root.vus[`att-${an}-${c.id}`] ? '' : `<button class="btn sec petit" data-act="att-faite:${c.id}:${an}">Noter comme remise</button>`}</div></div>`).join('') || '<div class="vide">Aucun paiement de services à la personne cette année.</div>'}</div>` : ''}`;
}
document.addEventListener('change', e => {
  if (e.target.id === 'an-compta') { anCompta = Number(e.target.value); renderTout(); }
  if (e.target.dataset.decl) { const k = e.target.dataset.decl; root.declarations[k] = e.target.checked ? { fait: today() } : {}; save(); renderTout(); }
});

/* ---------- réglages ---------- */
/* ---------- synchronisation iPhone ↔ PC (carte des Réglages) ---------- */
function carteSynchro() {
  const s = synchroEtat(), ligne = (e, t) => `<div class="ligne-etat"><span class="e">${e}</span><span>${t}</span></div>`;
  const quand = t => t ? new Date(t).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : 'jamais';
  let h = '<div class="card"><h2>📲 Synchronisation iPhone ↔ PC</h2>';
  if (BUREAU) {
    h += synchroPC && synchroPC.dossier
      ? ligne('✅', `<b>Synchronisation automatique active</b> avec le dossier <b>${esc(synchroPC.dossier)}</b>. Ce PC y dépose ses données et reprend celles que l'iPhone y envoie, tout seul, toutes les 15 secondes.`)
        + ligne('📤', `Dernier envoi pour l'iPhone : ${quand(s.envoyeLe)}`) + ligne('📥', `Dernière réception de l'iPhone : ${quand(s.recuLe)}`)
      : ligne('⚠️', `<b>iCloud pour Windows n'est pas installé</b> (ou iCloud Drive n'est pas activé). Pour que ce PC et l'iPhone se parlent : installe « iCloud » depuis le Microsoft Store (gratuit), connecte-toi avec le même compte Apple que l'iPhone, active iCloud Drive, puis rouvre Sellbird Jardin.`);
  } else {
    h += ligne('ℹ️', `Le PC (avec iCloud pour Windows) partage ses données dans <b>iCloud Drive › Sellbird Jardin</b>. Sur ${APPAREIL === 'iphone' ? 'ce téléphone' : 'cet appareil'} :<br>
      <b>📥 Recevoir du PC</b> : choisis le fichier <i>${FICHIER_DU_PC}</i> dans ce dossier.<br>
      <b>📤 Envoyer au PC</b> : choisis « Enregistrer dans Fichiers » › iCloud Drive › Sellbird Jardin, et accepte de <b>remplacer</b> l'ancien fichier.`)
      + ligne('🔄', `Dernier envoi : ${quand(s.envoyeLe)}${s.envoye && s.envoye !== root.majLe ? ' — <b>des changements ne sont pas encore envoyés</b>' : ''} · dernière réception : ${quand(s.recuLe)}`)
      + `<div class="boutons"><button class="btn" data-act="synchro-envoyer">📤 Envoyer au PC</button><label class="btn sec">📥 Recevoir du PC<input type="file" id="fichier-synchro" accept=".json,application/json" hidden></label></div>`;
  }
  h += `<p class="petit muted">Conseil : avant de travailler sur l'autre appareil, synchronise. Si les deux ont été modifiés en même temps, Sellbird Jardin te demande lesquels garder et met l'autre version de côté.</p>`;
  let mis = null; try { mis = JSON.parse(localStorage.getItem(STORE + '-mis-de-cote')); } catch (e) {}
  if (mis) h += ligne('📦', `Une version a été mise de côté le ${quand(mis.date)}.`) + '<div class="boutons"><button class="btn sec petit" data-act="mis-de-cote">⬇️ Enregistrer la version mise de côté</button></div>';
  return h + '</div>';
}
function renderReglages() {
  const e = root.entreprise, k = 'ent::', s = 'sap::';
  $('#v-reglages').innerHTML = `
  <div class="card"><h2>🪪 Mon entreprise</h2><p class="petit muted">Ces informations sont imprimées sur tes devis et factures. « EI » (entrepreneur individuel) est ajouté après ton nom, comme la loi le demande.</p><div class="form">
    <label class="ch">Nom et prénom (ou nom commercial)${champ(k + 'nom', e.nom)}</label><label class="ch">Activité${champ(k + 'activite', e.activite)}</label>
    <label class="ch">SIRET (ou SIREN)${champ(k + 'siren', e.siren, 'inputmode="numeric" placeholder="14 chiffres"')}${e.siren && !idValide(e.siren) ? '<span style="color:var(--bad)">⚠️ numéro incorrect : vérifie les chiffres</span>' : ''}</label><label class="ch">Début d'activité${champ(k + 'debutActivite', e.debutActivite, 'type="date"')}</label>
    <label class="ch large">Adresse${champ(k + 'adresse', e.adresse)}</label><label class="ch">Code postal${champ(k + 'cp', e.cp)}</label><label class="ch">Ville${champ(k + 'ville', e.ville)}</label>
    <label class="ch">Téléphone${champ(k + 'tel', e.tel)}</label><label class="ch">E-mail${champ(k + 'email', e.email)}</label><label class="ch large">IBAN (pour les virements, imprimé sur les factures)${champ(k + 'iban', e.iban)}</label>
    <label class="ch">Médiateur de la consommation${champ(k + 'mediateur', e.mediateur, 'placeholder="obligatoire avec des particuliers"')}</label><label class="ch">Site du médiateur${champ(k + 'mediateurSite', e.mediateurSite)}</label></div>
    <p class="petit muted">Le médiateur : tout professionnel qui travaille pour des particuliers doit en proposer un gratuitement à ses clients (adhésion à un médiateur référencé, liste sur economie.gouv.fr).</p></div>
  <div class="card"><h2>💶 Mes prix</h2><div class="form"><label class="ch">Taux horaire (€ de l'heure)${champN(k + 'tauxHoraire', e.tauxHoraire, 'placeholder="ex. 35"')}</label>
    <label class="ch">Déplacement (forfait €)${champN(k + 'deplacement', e.deplacement)}</label><label class="ch">Validité des devis (jours)${champN(k + 'validite', e.validite)}</label>
    <label class="ch large">Conditions de paiement${champ(k + 'paiement', e.paiement)}</label></div></div>
  <div class="card"><h2>⏱️ Mes prestations</h2><p class="petit muted">Le <b>temps</b> est ton rythme de travail (minutes par unité) : prix = temps × taux horaire. Ou mets un <b>prix fixe</b> qui passe avant. Les temps proposés sont des exemples : règle-les sur ta façon de travailler. Haies et arbres : le prix est multiplié selon la hauteur (haie : ×1,6 de 2 à 3 m, ×2,5 au-delà ; arbre : ×2 de 5 à 10 m, ×3,5 au-delà).</p>
    <div class="tab-wrap"><table><tr><th>Prestation</th><th>Zone</th><th>Unité</th><th class="n">Minutes / unité</th><th class="n">Prix fixe</th><th class="n">Prix appliqué</th>${e.sap.actif ? '<th>SAP</th>' : ''}<th></th></tr>
    ${root.prestations.map(p => { const b = `pr:${p.id}:`; return `<tr><td>${champ(b + 'nom', p.nom)}</td><td>${choix(b + 'zone', p.zone, { ...Object.fromEntries(Object.entries(ZONES).map(([z, v]) => [z, v.nom])), tous: 'Toutes' })}</td>
      <td>${choix(b + 'unite', p.unite, { 'm²': 'm²', ml: 'ml', u: 'unité', h: 'heure', 'm³': 'm³', forfait: 'forfait' })}</td><td class="n">${champN(b + 'temps', p.temps)}</td><td class="n">${champN(b + 'prix', p.prix, 'placeholder="—"')}</td>
      <td class="n">${eurPu(prixUnitaire(p))} / ${esc(p.unite)}</td>${e.sap.actif ? `<td>${choix(b + 'sap', p.sap, SAP_TXT)}</td>` : ''}<td><button class="btn danger petit" data-act="presta-:${p.id}">✕</button></td></tr>`; }).join('')}</table></div>
    <div class="boutons"><button class="btn sec" data-act="presta+">+ Prestation</button>${!root.vus.prix ? '<button class="btn" data-act="vu:prix">J\'ai vérifié mes temps et mes prix</button>' : ''}</div></div>
  <div class="card"><h2>🏛️ Mon régime et mes charges</h2>${noteMsa(false)}<div class="form">
    <label class="ch">Régime social${choix(k + 'regime', e.regime, { micro: 'Micro-entreprise (URSSAF)', msa: 'Régime agricole (MSA)', autre: 'Autre' })}</label>
    ${estMsa() ? `<label class="ch">Abattement micro-BIC (%)${champN(k + 'abattement', e.abattement)}</label>` : `<label class="ch">Déclaration du chiffre d'affaires${choix(k + 'periodicite', e.periodicite, { trimestre: 'Chaque trimestre', mois: 'Chaque mois' })}</label>`}</div>
    ${estMsa() ? '<p class="petit muted">Abattement : 50 % pour des prestations de services au régime fiscal micro-BIC. Si ton comptable te met au régime réel, demande-lui le bon calcul.</p>' : ''}
    <h3>${estMsa() ? 'Taux de charges sur ton revenu professionnel' : 'Taux de charges sur ce que tu encaisses'}</h3><table>${e.cotisations.map((c, i) => `<tr><td>${champ(`ct:${i}:nom`, c.nom)}</td><td class="n">${champN(`ct:${i}:taux`, c.taux)} %</td><td><button class="btn danger petit" data-act="cotis-:${i}">✕</button></td></tr>`).join('')}
    <tr><td><b>Total</b></td><td class="n"><b>${num(tauxCotis(), 2)} %</b></td><td></td></tr></table>
    <div class="boutons"><button class="btn sec petit" data-act="cotis+">+ Ligne</button>${estMsa() ? '' : '<button class="btn sec petit" data-act="cotis-defaut">Remettre les taux micro-entreprise 2026</button>'}</div>
    ${estMsa() ? '<p class="petit muted">Le taux MSA dépend de ta situation (cotisations maladie, accidents du travail, retraite, CSG-CRDS…) : demande-le à ta caisse ou regarde ton dernier appel de cotisations, puis mets-le ici. Le logiciel s\'en sert seulement pour t\'aider à mettre de côté.</p>' : ''}
    <p class="petit muted" ${estMsa() ? 'hidden' : ''}>Taux micro-entreprise 2026 pour des prestations de services artisanales (BIC) : 21,2 % de cotisations, 0,3 % de formation professionnelle, 0,48 % de chambre de métiers. Avec l'ACRE (la 1re année), le taux de cotisations est réduit : 10,6 % pour une création avant le 1er juillet 2026, 15,9 % à partir du 1er juillet 2026. Si tu es à la MSA, remplace ces taux par ceux de ta caisse.</p>
    <h3>TVA</h3>${coche(k + 'tvaFranchise', e.tvaFranchise, `Franchise en base de TVA : je ne facture pas la TVA (« TVA non applicable, art. 293 B du CGI »)`)}
    ${e.tvaFranchise ? `<p class="petit muted">Possible tant que tu encaisses moins de ${eur(REGLES.tvaSeuil)} par an (seuil majoré ${eur(REGLES.tvaSeuilMajore)}) : la jauge de l'accueil te prévient.</p>` : `<div class="form"><label class="ch">Taux de TVA (%)${choix(k + 'tauxTva', e.tauxTva, { 20: '20 %', 10: '10 %', 5.5: '5,5 %' })}</label></div><p class="petit muted">Vérifie le bon taux pour tes prestations auprès de ton service des impôts.</p>`}</div>
  <div class="card"><h2>🤝 Services à la personne (SAP)</h2>
    ${coche(s + 'actif', e.sap.actif, '<b>J\'ai déclaré mon activité en services à la personne</b> : mes clients ont droit au crédit d\'impôt de 50 %')}
    ${e.sap.actif ? `<div class="form" style="margin-top:8px"><label class="ch">N° de déclaration SAP${champ(s + 'numero', e.sap.numero, 'placeholder="ex. SAP123456789"')}</label><label class="ch">Date de la déclaration${champ(s + 'date', e.sap.date, 'type="date"')}</label>
      <label class="ch">Nom de l'intervenant (attestations)${champ(k + 'intervenant', e.intervenant, 'placeholder="ton nom si tu travailles seul"')}</label></div>
      <div class="note"><b>Ce que le logiciel fait pour toi</b>Le n° SAP est imprimé sur les devis et factures ; les prestations SAP sont séparées des autres ; le crédit d'impôt est indiqué à part, en petit ; chaque année, l'écran Compta prépare l'attestation fiscale de chaque client (à remettre avant le 31 mars).</div>
      <div class="note warn"><b>Ce qui compte comme « petits travaux de jardinage »</b>Entretien courant des jardins de particuliers : tonte, taille des haies et des arbres, débroussaillage, désherbage, avec l'évacuation des déchets de ces travaux. <b>Exclus</b> : élagage, création de jardins (conception, réalisation), terrassement, vente de plantes ou de matériel. Abattage et dessouchage ne sont pas cités par les textes : marqués « à vérifier ». Plafond : ${eur(REGLES.sapPlafond)} de dépenses par an et par foyer. Paiement en espèces : pas de crédit d'impôt.</div>`
      : '<p class="petit muted">Si tu n\'es pas sûr, laisse décoché. La déclaration SAP se fait gratuitement en ligne sur NOVA (servicesalapersonne.gouv.fr). Une fois déclaré, coche la case : le logiciel ajoute tout seul ce qu\'il faut.</p>'}</div>
  <div class="card"><h2>🍂 Déchets verts</h2><p>Le brûlage des déchets verts est interdit, pour les particuliers comme pour les professionnels (amende jusqu'à 750 €). Solutions : broyage sur place (paillage), dépôt en déchèterie (vérifie les conditions d'accès des professionnels), compostage ou valorisation. Ajoute la ligne « Évacuation des déchets verts » à tes devis.</p></div>
  <div class="card"><h2>💾 Sauvegarde</h2>
    <div class="ligne-etat"><span class="e">${root.derniereSauvegarde ? '✅' : '⚠️'}</span><span>${root.derniereSauvegarde ? `Dernière sauvegarde le ${fmtD(root.derniereSauvegarde)}.` : 'Aucune sauvegarde pour l\'instant.'}</span></div>
    ${BUREAU ? `<div class="ligne-etat"><span class="e">📁</span><span>Tes données sont enregistrées sur ce PC dans <b>${esc(BUREAU.dossier)}</b>, avec une copie par jour dans « historique ». Le bouton ci-dessous range une sauvegarde complète dans « sauvegardes ».</span></div>` : estIOS ? '<div class="ligne-etat"><span class="e">📱</span><span>Tes données sont gardées <b>sur ce téléphone</b>. Envoie-les au PC au moins une fois par semaine (Synchronisation, ci-dessous) : le PC les sauvegarde sur la clé USB. Sans PC : « Sauvegarder mes données » › Enregistrer dans Fichiers › <b>iCloud Drive</b>.</span></div>' : '<div class="ligne-etat"><span class="e">🌐</span><span>Version navigateur : tes données restent dans ce navigateur. Sauvegarde souvent.</span></div>'}
    <div id="cle-status"></div>
    <div class="boutons"><button class="btn" data-act="sauvegarder">💾 Sauvegarder mes données</button><label class="btn sec">📂 Restaurer une sauvegarde<input type="file" id="fichier-restaurer" accept=".json,application/json" hidden></label></div></div>
  ${carteSynchro()}
  <div class="card"><h2>🔤 Affichage</h2><div class="boutons">${[[0.9, 'Petit'], [1, 'Normal'], [1.15, 'Grand'], [1.3, 'Très grand']].map(([v, l]) => `<button class="btn ${root.prefs.taille === v ? '' : 'sec'}" data-act="taille:${v}">${l}</button>`).join('')}</div>
    <p class="petit muted" style="margin-top:10px">Sellbird Jardin ${APP_VERSION}${BUREAU ? ' — version installée sur ce PC' : ''}.</p></div>`;
  renderCle();
}
document.addEventListener('change', e => { if (e.target.id === 'fichier-restaurer' && e.target.files[0]) restaurer(e.target.files[0]); });

/* ---------- toutes les actions des boutons : data-act="action:arg1:arg2" ---------- */
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  if (el.tagName === 'A') e.preventDefault();
  const [act, a, b] = el.dataset.act.split(':');
  const d = devisDe(a), f = factureDe(a), it = root.interventions.find(x => x.id === a);
  switch (act) {
    case 'aller': return aller(a);
    case 'vu': root.vus[a] = today(); save(); return renderTout();
    case 'sauvegarder': return sauvegarder();
    case 'synchro-envoyer': return envoyerAuPC();
    case 'mis-de-cote': { const t = localStorage.getItem(STORE + '-mis-de-cote'); if (!t) return; const r = await partagerOuTelecharger(new Blob([t], { type: 'application/json' }), `Sellbird-Jardin-mis-de-cote-${today()}.json`, 'Version mise de côté', null, estIOS);
      if (r !== 'annulé' && confirm('Fichier enregistré. Le retirer du téléphone ? (pour le reprendre plus tard : Réglages › Restaurer une sauvegarde, avec ce fichier)')) { localStorage.removeItem(STORE + '-mis-de-cote'); renderTout(); } return; }
    case 'imprimer': return print();
    case 'taille': root.prefs.taille = Number(a); save(); return renderTout();
    case 'nouveau-client': return nouveauClient();
    case 'client': clientSel = a; return aller('clients');
    case 'suppr-client': {
      const c = clientDe(a);
      if (root.factures.some(x => x.client === a) || root.devis.some(x => x.client === a && x.num)) return alert('Ce client a des devis ou des factures : on le garde (obligation de conservation).');
      if (!confirm(`Supprimer ${nomClient(c)} et son jardin ?`)) return;
      root.clients = root.clients.filter(x => x.id !== a); root.devis = root.devis.filter(x => x.client !== a); root.interventions = root.interventions.filter(x => x.client !== a); clientSel = null; save(); return renderTout();
    }
    case 'zone+': { const c = clientDe(a); const z = { id: uid(), type: b, nom: '' }; if (b === 'haie') { z.faces = '2'; z.dessus = 'non'; } c.zones.push(z); save(); return renderTout(); }
    case 'zone-': { const c = clientDe(a); if (!confirm('Retirer cette zone ?')) return; c.zones = c.zones.filter(z => z.id !== b); save(); return renderTout(); }
    case 'nouveau-devis': if (!root.clients.length) { alert('Crée d\'abord un client.'); return aller('clients'); } return nouveauDevis(a || clientSel);
    case 'devis': devisSel = a; return aller('devis');
    case 'generer': return genererLignes(d);
    case 'ligne-': { const dv = devisDe(a); dv.lignes = dv.lignes.filter(l => l.id !== b); save(); return renderTout(); }
    case 'valider-devis': {
      if (entrepriseIncomplete() && !confirm('Ta fiche entreprise n\'est pas complète (nom, SIRET, taux horaire). Valider quand même ?')) return;
      if (d.lignes.some(l => !(Number(l.pu) > 0)) && !confirm('Certaines lignes sont à 0 €. Valider quand même ?')) return;
      if (!d.num) d.num = prochainNumero('devis'); d.statut = 'pret'; save(); renderTout(); return toast(`✔️ Devis ${d.num} prêt : télécharge le PDF ou envoie-le`);
    }
    case 'modifier-devis': {
      if (!['pret', 'envoye', 'refuse'].includes(d.statut)) return;   // accepté par le client : plus de modification
      const dejaVu = d.statut !== 'pret';
      if (dejaVu && !confirm(`Le client a déjà reçu le devis ${d.num}. Le modifier ? Il garde son numéro, passe en version ${(d.version || 1) + 1} à la date d'aujourd'hui, et il faudra le renvoyer au client.`)) return;
      if (dejaVu) { d.version = (d.version || 1) + 1; d.date = today(); d.envoyeLe = ''; }
      d.statut = 'brouillon'; d.choix = {}; save(); renderTout(); return toast('✏️ Tu peux modifier le devis');
    }
    case 'pdf-devis': return telechargerPdf(pdfDevis(d), nomPdfDevis(d));
    case 'mail-devis': return envoyerDevis(d);
    case 'envoye': d.statut = 'envoye'; d.envoyeLe = today(); save(); return renderTout();
    case 'accepte': if (!confirm('Le client a signé le devis sur papier ? Garde l\'exemplaire signé.')) return; d.statut = 'accepte'; d.accepteLe = today(); save(); renderTout(); return toast('🎉 Devis accepté !', true);
    case 'refuse': d.statut = 'refuse'; save(); return renderTout();
    case 'signer': return ouvrirSignature(d);
    case 'relance': {
      const c = clientDe(d.client), txt = `Bonjour ${nomClient(c)},\n\nJe me permets de revenir vers vous au sujet de mon devis n° ${d.num} du ${fmtD(d.date)} (${eur(totaux(d).ttc)}). Avez-vous pu le regarder ? Je reste disponible pour en parler.\n\n${signature()}`;
      if (c.email) mail(c.email, `Votre devis ${d.num}`, txt); else if (c.tel) location.href = `sms:${c.tel}?body=${encodeURIComponent(txt)}`; else copier(txt);
      d.envoyeLe = today(); save(); return renderTout();
    }
    case 'planifier': if (d.planifie && !confirm('Ce devis est déjà au planning. Ajouter encore des interventions ?')) return; return planifier(d);
    case 'dupliquer': { const n = { ...structuredClone(d), id: uid(), num: '', date: today(), statut: 'brouillon', signature: null, envoyeLe: '', accepteLe: '', planifie: false, version: 1, choix: {} }; n.lignes.forEach(l => l.id = uid()); root.devis.push(n); devisSel = n.id; save(); return renderTout(); }
    case 'suppr-devis': if (!confirm('Supprimer ce brouillon ?')) return; root.devis = root.devis.filter(x => x.id !== a); devisSel = null; save(); return renderTout();
    case 'sem': semaine = a === '0' ? lundiDe(today()) : addDays(semaine, Number(a)); return renderTout();
    case 'nouvelle-inter': return nouvelleIntervention(a);
    case 'fait': { const r = await demander('Intervention faite', [{ cle: 'h', label: 'Temps passé (heures, ex. 1,5)', type: 'nombre', valeur: num((it.dureePrevue || 60) / 60, 2).replace(/\s/g, '') }]); if (!r) return; it.dureeReelle = Math.round(r.h * 60); it.statut = 'faite'; save(); renderTout(); return toast('✔️ Noté. Il apparaît dans « À facturer ».'); }
    case 'pasfait': it.statut = 'prevue'; save(); return renderTout();
    case 'deplacer': { const r = await demander('Déplacer l\'intervention', [{ cle: 'date', label: 'Nouvelle date', type: 'date', valeur: it.date }]); if (!r) return; it.date = r.date; save(); return renderTout(); }
    case 'suppr-inter': if (!confirm('Supprimer cette intervention ?')) return; root.interventions = root.interventions.filter(x => x.id !== a); save(); return renderTout();
    case 'facturer': return creerFacture(a, root.interventions.filter(i => i.client === a && i.statut === 'faite' && !i.facture).sort((x, y) => x.date.localeCompare(y.date)));
    case 'facture-libre': { const c = clientDe(clientSel) || root.clients[0]; if (!c) return alert('Crée d\'abord un client.'); creerFacture(c.id, []); const nf = factureDe(factureSel); nf.lignes.push({ id: uid(), presta: '', label: 'Prestation', qte: 1, unite: 'forfait', pu: 0, passages: 1, sap: 'verifier', minutes: 0 }); save(); return renderTout(); }
    case 'facture': factureSel = a; return aller('factures');
    case 'fligne-': { const fa = factureDe(a); fa.lignes = fa.lignes.filter(l => l.id !== b); recalculerFacture(fa); save(); return renderTout(); }
    case 'fligne+': f.lignes.push({ id: uid(), presta: '', label: 'Prestation', qte: 1, unite: 'forfait', pu: 0, passages: 1, sap: 'verifier', minutes: 0 }); save(); return renderTout();
    case 'suppr-facture': if (!confirm('Supprimer ce brouillon de facture ?')) return; root.interventions.forEach(i => { if (i.facture === a) i.facture = ''; }); root.factures = root.factures.filter(x => x.id !== a); factureSel = null; save(); return renderTout();
    case 'emettre': {
      recalculerFacture(f); if (!f.lignes.length || !(f.ttc > 0)) return alert('La facture est vide ou à 0 €.');
      if (entrepriseIncomplete() && !confirm('Ta fiche entreprise n\'est pas complète (nom, SIRET). Valider quand même ?')) return;
      if (!confirm(`Valider la facture de ${eur(f.ttc)} pour ${nomClient(clientDe(f.client))} ? Elle ne pourra plus être modifiée.`)) return;
      f.num = prochainNumero('facture'); f.date = f.date > today() ? today() : f.date; f.statut = 'emise'; save(); renderTout(); return toast(`🧾 Facture ${f.num} créée`, true);
    }
    case 'pdf-facture': return telechargerPdf(pdfFacture(f), `${f.type === 'avoir' ? 'Avoir' : 'Facture'}-${f.num}-${nomFichier(nomClient(clientDe(f.client)))}.pdf`);
    case 'mail-facture': {
      const c = clientDe(f.client), nom = `${f.type === 'avoir' ? 'Avoir' : 'Facture'}-${f.num}-${nomFichier(nomClient(c))}.pdf`;
      return envoyerPdf(pdfFacture(f), nom, `${f.type === 'avoir' ? 'Avoir' : 'Facture'} ${f.num} — ${root.entreprise.nom}`, `Bonjour ${nomClient(c)},\n\nVeuillez trouver ci-joint ${f.type === 'avoir' ? 'l\'avoir' : 'la facture'} n° ${f.num} d'un montant de ${eur(f.ttc)}${f.type !== 'avoir' ? `, à régler avant le ${fmtD(f.echeance)}` : ''}.\n\nMerci de votre confiance.\n\n${signature()}`, c && c.email);
    }
    case 'relance-facture': {
      const c = clientDe(f.client), txt = `Bonjour ${nomClient(c)},\n\nSauf erreur de ma part, la facture n° ${f.num} du ${fmtD(f.date)} (${eur(resteDu(f))} restant dus) n'est pas encore réglée. Merci de faire le nécessaire.\n\n${signature()}`;
      if (c.email) mail(c.email, `Facture ${f.num}`, txt); else location.href = `sms:${c.tel}?body=${encodeURIComponent(txt)}`; return;
    }
    case 'paie+': {
      const montant = Number(String($('#paie-montant').value).replace(/\s/g, '').replace(',', '.')) || 0, mode = $('#paie-mode').value;
      if (!(montant > 0)) return alert('Indique le montant reçu.');
      if (montant > resteDu(f) + 0.01 && !confirm('Ce montant dépasse ce qui reste à payer. Continuer ?')) return;
      if (f.sapActif && f.sapTtc > 0 && mode === 'especes' && !confirm('Paiement en espèces : le client n\'aura pas de crédit d\'impôt sur cette somme. Continuer ?')) return;
      f.paiements.push({ date: $('#paie-date').value || today(), montant: r2(montant), mode }); save(); renderTout(); return toast(resteDu(f) <= 0 ? '🎉 Facture payée !' : '💶 Paiement noté', resteDu(f) <= 0);
    }
    case 'paie-': { const fa = factureDe(a); if (!confirm('Retirer ce paiement ?')) return; fa.paiements.splice(Number(b), 1); save(); return renderTout(); }
    case 'avoir': {
      if (!confirm(`Créer un avoir qui annule la facture ${f.num} (${eur(f.ttc - avoirsDe(f))}) ?`)) return;
      const av = { ...structuredClone(f), id: uid(), type: 'avoir', num: prochainNumero('avoir'), date: today(), origine: f.id, origineNum: f.num, paiements: [], statut: 'emise', interventions: [], objet: `Annulation de la facture ${f.num}` };
      av.lignes.forEach(l => { l.id = uid(); l.pu = -Math.abs(l.pu); }); recalculerFacture(av); root.factures.push(av); factureSel = av.id; save(); return renderTout();
    }
    case 'rembourse': { const r = await demander('Remboursement du client', [{ cle: 'date', label: 'Remboursé le', type: 'date', valeur: today() }, { cle: 'mode', label: 'Comment', options: MODES, valeur: 'virement' }]); if (!r) return; f.rembourse = { date: r.date, mode: r.mode, montant: Math.abs(f.ttc) }; save(); return renderTout(); }
    case 'export-recettes': {
      const rec = recettes(`${anCompta}-01-01`, `${anCompta}-12-31`);
      partagerOuTelecharger(csvBlob([['Date', 'Client', 'Pièce', 'Nature', 'Montant', 'Moyen de paiement'], ...rec.map(r => [fmtD(r.date), nomClient(clientDe(r.facture.client)), r.facture.num, r.montant < 0 ? 'Remboursement' : 'Prestations de services', num(r.montant, 2), MODES[r.mode] || r.mode])]), `Livre-des-recettes-${anCompta}.csv`);
      return;
    }
    case 'attestation': return telechargerPdf(pdfAttestation(a, Number(b)), `Attestation-fiscale-${b}-${nomFichier(nomClient(clientDe(a)))}.pdf`);
    case 'att-mail': {
      const c = clientDe(a), nom = `Attestation-fiscale-${b}-${nomFichier(nomClient(c))}.pdf`;
      if (!await envoyerPdf(pdfAttestation(a, Number(b)), nom, `Attestation fiscale ${b} — services à la personne`, `Bonjour ${nomClient(c)},\n\nVeuillez trouver ci-jointe votre attestation fiscale ${b} pour les travaux de jardinage, à conserver pour votre déclaration de revenus (crédit d'impôt).\n\n${signature()}`, c.email)) return;
      root.vus[`att-${b}-${a}`] = today(); save(); return renderTout();
    }
    case 'att-faite': root.vus[`att-${b}-${a}`] = today(); save(); return renderTout();
    case 'presta+': root.prestations.push({ id: uid(), nom: 'Nouvelle prestation', zone: 'autre', unite: 'u', temps: 30, prix: '', sap: 'verifier', calc: '' }); save(); return renderTout();
    case 'presta-': if (!confirm('Retirer cette prestation de ta liste ? (les devis déjà faits ne changent pas)')) return; root.prestations = root.prestations.filter(p => p.id !== a); save(); return renderTout();
    case 'cotis+': root.entreprise.cotisations.push({ nom: 'Autre', taux: 0 }); save(); return renderTout();
    case 'cotis-': root.entreprise.cotisations.splice(Number(a), 1); save(); return renderTout();
    case 'cotis-defaut': root.entreprise.cotisations = COTIS_DEFAUT.map(c => ({ ...c })); save(); return renderTout();
  }
});

/* ---------- démarrage ---------- */
renderTout();
