/* Sellbird Jardin — le métier : le jardin du client (zones), les prestations, le calcul des devis,
   la micro-entreprise (chiffre d'affaires, seuils, cotisations) et les services à la personne (SAP). */
'use strict';

/* ---------- règles officielles (relevées le 14/12/2026, sources dans le README) ---------- */
const REGLES = {
  plafondMicro: 83600,       // plafond de chiffre d'affaires micro-entreprise, prestations de services (autoentrepreneur.urssaf.fr, 2026)
  tvaSeuil: 37500,           // franchise en base de TVA, prestations de services (impots.gouv.fr)
  tvaSeuilMajore: 41250,     // seuil majoré : au-delà, la TVA est due dès le 1er jour du dépassement
  sapPlafond: 5000,          // petits travaux de jardinage : 5 000 € de dépenses par an et par foyer (servicesalapersonne.gouv.fr)
  sapCredit: 50,             // crédit d'impôt de 50 %
};
const COTIS_DEFAUT = [
  { nom: 'Cotisations sociales (prestations de services artisanales, BIC)', taux: 21.2 },
  { nom: 'Contribution à la formation professionnelle (artisan)', taux: 0.3 },
  { nom: 'Taxe pour frais de chambre de métiers (prestations artisanales)', taux: 0.48 },
];
// MSA (entreprise de travaux paysagers) : les cotisations sont calculées chaque année sur le revenu professionnel,
// pas sur le chiffre d'affaires. Le taux dépend de la situation : il est à demander à la caisse MSA.
const COTIS_MSA = [{ nom: 'Cotisations et contributions MSA (taux donné par ta caisse)', taux: '' }];
function entrepriseVide() {
  return { nom: '', activite: 'Entretien de parcs et jardins', adresse: '', cp: '', ville: '', siren: '', tel: '', email: '', iban: '',
    mediateur: '', mediateurSite: '', regime: 'msa', abattement: 50, tvaFranchise: true, tauxTva: 20, cotisations: COTIS_MSA.map(c => ({ ...c })),
    acre: false, periodicite: 'trimestre', debutActivite: '', tauxHoraire: '', deplacement: '', validite: 30, paiement: 'À réception de la facture',
    sap: { actif: false, numero: '', date: '' }, intervenant: '' };
}

/* ---------- le jardin du client : des zones mesurées ---------- */
const ZONES = {
  pelouse: { nom: 'Pelouse', ico: '🌱', champs: [['surface', 'Surface', 'm²'], ['bordures', 'Bordures à reprendre', 'ml']] },
  haie: { nom: 'Haie', ico: '🌳', champs: [['longueur', 'Longueur', 'ml'], ['hauteur', 'Hauteur', 'm'], ['faces', 'Faces à tailler', '1 ou 2'], ['dessus', 'Dessus à tailler', 'oui/non']] },
  arbre: { nom: 'Arbres', ico: '🌲', champs: [['nombre', 'Nombre', 'arbres'], ['hauteur', 'Hauteur', 'm']] },
  massif: { nom: 'Massifs et arbustes', ico: '🌷', champs: [['surface', 'Surface', 'm²']] },
  friche: { nom: 'Friche, ronces', ico: '🌾', champs: [['surface', 'Surface', 'm²']] },
  feuilles: { nom: 'Feuilles mortes', ico: '🍂', champs: [['surface', 'Surface', 'm²']] },
  allee: { nom: 'Allées, cour', ico: '🪨', champs: [['surface', 'Surface', 'm²']] },
  potager: { nom: 'Potager', ico: '🥕', champs: [['surface', 'Surface', 'm²']] },
  autre: { nom: 'Autre', ico: '🧰', champs: [] },
};
const zoneTexte = z => {
  const t = ZONES[z.type]; if (!t) return '';
  return t.champs.filter(([k]) => z[k] !== '' && z[k] != null).map(([k, l, u]) => `${l.toLowerCase()} ${z[k]}${u.includes('/') ? '' : ' ' + u}`).join(', ');
};
const hauteurHaie = h => (Number(h) || 0) > 3 ? 2.5 : (Number(h) || 0) > 2 ? 1.6 : 1;   // plus haute = plus longue à tailler
const hauteurArbre = h => (Number(h) || 0) > 10 ? 3.5 : (Number(h) || 0) > 5 ? 2 : 1;

/* ---------- les prestations : temps par unité (ton rythme) ou prix fixe ----------
   sap : 'oui' = petits travaux de jardinage ouvrant droit au crédit d'impôt, 'non' = exclu (élagage, création…),
   'verifier' = les textes ne le citent pas : compté hors SAP tant que tu n'as pas eu de réponse écrite. */
// SIREN (9 chiffres) ou SIRET (14 chiffres) : la clé de contrôle (formule de Luhn) détecte une faute de frappe
const chiffresId = s => String(s || '').replace(/\s/g, '');
function idValide(s) {
  const v = chiffresId(s); if (!/^(\d{9}|\d{14})$/.test(v)) return false;
  let t = 0; [...v].reverse().forEach((c, i) => { let d = Number(c); if (i % 2) { d *= 2; if (d > 9) d -= 9; } t += d; });
  return t % 10 === 0;
}
const idEntreprise = s => `${chiffresId(s).length === 14 ? 'SIRET' : 'SIREN'} ${chiffresId(s)}`;
const SAP_TXT = { oui: 'Oui', non: 'Non', verifier: 'À vérifier' };
function prestationsDefaut() {
  const p = (id, nom, zone, unite, temps, sap, calc) => ({ id, nom, zone, unite, temps, prix: '', sap, calc: calc || '' });
  return [
    p('tonte', 'Tonte de la pelouse', 'pelouse', 'm²', 0.12, 'oui'),
    p('ramassage', 'Ramassage de l\'herbe coupée', 'pelouse', 'm²', 0.04, 'oui'),
    p('bordures', 'Coupe des bordures', 'pelouse', 'ml', 0.4, 'oui', 'bordures'),
    p('scarif', 'Scarification', 'pelouse', 'm²', 0.3, 'oui'),
    p('taillehaie', 'Taille de haie', 'haie', 'ml', 1.5, 'oui', 'haie'),
    p('taillearbre', 'Taille d\'arbre ou d\'arbuste', 'arbre', 'u', 30, 'oui', 'arbre'),
    p('elagage', 'Élagage', 'arbre', 'u', 120, 'non', 'arbre'),
    p('abattage', 'Abattage d\'arbre', 'arbre', 'u', 180, 'verifier', 'arbre'),
    p('dessouchage', 'Dessouchage', 'arbre', 'u', 120, 'verifier', 'arbre'),
    p('desherbmassif', 'Désherbage manuel des massifs', 'massif', 'm²', 1.5, 'oui'),
    p('entretienmassif', 'Taille et entretien des massifs', 'massif', 'm²', 1, 'oui'),
    p('paillage', 'Paillage', 'massif', 'm²', 0.5, 'oui'),
    p('debrous', 'Débroussaillage', 'friche', 'm²', 0.3, 'oui'),
    p('feuilles', 'Ramassage des feuilles', 'feuilles', 'm²', 0.1, 'oui'),
    p('desherballee', 'Désherbage des allées', 'allee', 'm²', 0.8, 'oui'),
    p('potager', 'Entretien du potager (bêchage, désherbage)', 'potager', 'm²', 1.2, 'oui'),
    p('heure', 'Heure de jardinage', 'autre', 'h', 60, 'oui'),
    p('dechets', 'Évacuation des déchets verts en déchèterie', 'tous', 'm³', 20, 'oui'),
    p('deplacement', 'Déplacement', 'tous', 'forfait', 0, 'verifier'),
  ];
}
const presta = id => root.prestations.find(p => p.id === id);
// prix unitaire : prix fixe s'il est donné, sinon temps × taux horaire
function prixUnitaire(p) {
  if (p.prix !== '' && p.prix != null) return Number(p.prix) || 0;
  if (p.id === 'deplacement' && root.entreprise.deplacement !== '') return Number(root.entreprise.deplacement) || 0;
  return (Number(p.temps) || 0) / 60 * (Number(root.entreprise.tauxHoraire) || 0);
}
const eurPu = v => fin((Number(v) || 0).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 3 }));
// quantité et coefficient de difficulté d'une prestation sur une zone
function quantite(p, z) {
  const n = k => Number(z[k]) || 0;
  if (p.calc === 'haie') { const faces = Math.min(2, Math.max(1, n('faces') || 1)); return { qte: r2(n('longueur') * (faces + (/^o/i.test(z.dessus || '') ? 1 : 0))), k: hauteurHaie(z.hauteur), note: `${n('longueur')} ml × ${faces} face${faces > 1 ? 's' : ''}${/^o/i.test(z.dessus || '') ? ' + dessus' : ''}, haut. ${String(z.hauteur || '?').replace('.', ',')} m` }; }
  if (p.calc === 'arbre') return { qte: n('nombre'), k: hauteurArbre(z.hauteur), note: z.hauteur ? `hauteur ${String(z.hauteur).replace('.', ',')} m` : '' };
  if (p.calc === 'bordures') return { qte: n('bordures'), k: 1 };
  if (p.unite === 'm²') return { qte: n('surface'), k: 1 };
  return { qte: 1, k: 1 };
}
const arrondiPu = v => v < 1 ? Math.round(v * 1000) / 1000 : r2(v);   // prix au m² : 3 décimales (0,072 €)
// une ligne de devis à partir d'une prestation et d'une zone
function ligneDepuis(p, z, passages) {
  const q = z ? quantite(p, z) : { qte: 1, k: 1 };
  const pu = arrondiPu(prixUnitaire(p) * q.k), tempsU = (Number(p.temps) || 0) * q.k;
  return { id: uid(), presta: p.id, zone: z ? z.id : '', label: p.nom + (z && z.nom ? ` — ${z.nom}` : '') + (q.note ? ` (${q.note})` : ''),
    qte: q.qte, unite: p.unite, pu, passages: passages || 1, sap: p.sap, tempsU, minutes: r2(tempsU * q.qte) };
}
// temps par unité d'une ligne ; les lignes faites avant la version 1.3 ne l'ont pas : on le retrouve avec la quantité
const tempsUnite = (l, qte) => l.tempsU != null ? Number(l.tempsU) || 0 : Number(qte) > 0 ? (Number(l.minutes) || 0) / Number(qte) : Number(l.minutes) || 0;
// après une saisie dans une ligne de devis (avant = la valeur remplacée) :
// - quantité changée : le temps suit ; - temps changé : le prix suit, sauf s'il est fixe ou a été tapé à la main
function ajusterLigne(l, cle, avant) {
  if (cle === 'qte') { l.tempsU = tempsUnite(l, avant); l.minutes = r2(l.tempsU * (Number(l.qte) || 0)); }
  if (cle === 'minutes') {
    const qte = Number(l.qte) || 0; if (!(qte > 0)) return;
    const taux = (Number(root.entreprise.tauxHoraire) || 0) / 60, p = presta(l.presta), pu = Number(l.pu) || 0;
    const ancienPu = arrondiPu(tempsUnite({ ...l, minutes: avant }, qte) * taux);
    const fixe = p && ((p.prix !== '' && p.prix != null) || (p.id === 'deplacement' && root.entreprise.deplacement !== ''));
    l.tempsU = (Number(l.minutes) || 0) / qte;
    if (!fixe && taux > 0 && Math.abs(pu - ancienPu) <= 0.0006 + ancienPu * 0.01) l.pu = arrondiPu(l.tempsU * taux);
  }
}
const totalLigne = l => r2((Number(l.qte) || 0) * (Number(l.pu) || 0) * (Number(l.passages) || 1));
const estSap = l => root.entreprise.sap.actif && l.sap === 'oui';

/* ---------- totaux d'un document (devis ou facture) ---------- */
function totaux(doc) {
  const ht = r2(doc.lignes.reduce((s, l) => s + totalLigne(l), 0));
  const franchise = doc.tvaFranchise ?? root.entreprise.tvaFranchise;
  const taux = franchise ? 0 : Number(doc.tauxTva ?? root.entreprise.tauxTva) || 0;
  const tva = r2(ht * taux / 100), ttc = r2(ht + tva);
  const sapHt = r2(doc.lignes.filter(l => doc.sapActif && l.sap === 'oui').reduce((s, l) => s + totalLigne(l), 0));
  const sapTtc = r2(sapHt * (1 + taux / 100));
  return { ht, tva, ttc, taux, franchise, sapTtc, horsSap: r2(ttc - sapTtc) };
}
const minutesDoc = doc => doc.lignes.reduce((s, l) => s + (Number(l.minutes) || 0) * (Number(l.passages) || 1), 0);
const dureeTxt = min => { const h = Math.floor(min / 60), m = Math.round(min % 60); return h ? `${h} h${m ? String(m).padStart(2, '0') : ''}` : `${m} min`; };

/* ---------- numérotation continue, par année ---------- */
function prochainNumero(type) {
  const an = new Date().getFullYear(), k = `${type}-${an}`;
  root.compteurs[k] = (root.compteurs[k] || 0) + 1;
  return `${type === 'facture' ? 'F' : type === 'avoir' ? 'A' : 'D'}-${an}-${String(root.compteurs[k]).padStart(3, '0')}`;
}

/* ---------- paiements, chiffre d'affaires, seuils ---------- */
const MODES = { virement: 'Virement', cheque: 'Chèque', carte: 'Carte bancaire', especes: 'Espèces', cesu: 'CESU', prelevement: 'Prélèvement' };
const MODES_SAP = ['virement', 'cheque', 'carte', 'cesu', 'prelevement'];   // modes admis pour le crédit d'impôt
const paye = f => r2((f.paiements || []).reduce((s, p) => s + (Number(p.montant) || 0), 0));
const resteDu = f => f.type === 'avoir' ? 0 : r2(f.ttc - paye(f) - avoirsDe(f));
const avoirsDe = f => r2(root.factures.filter(a => a.type === 'avoir' && a.origine === f.id).reduce((s, a) => s + Math.abs(a.ttc), 0));
// recettes : un encaissement = une ligne du livre des recettes (le chiffre d'affaires d'une micro-entreprise de services = ce qui est encaissé)
function recettes(du, au) {
  const out = [];
  root.factures.forEach(f => (f.paiements || []).forEach(p => { if (p.date >= du && p.date <= au) out.push({ ...p, facture: f }); }));
  root.factures.filter(f => f.type === 'avoir' && f.rembourse && f.rembourse.date >= du && f.rembourse.date <= au)
    .forEach(f => out.push({ ...f.rembourse, montant: -Math.abs(f.ttc), facture: f }));
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
const caPeriode = (du, au) => r2(recettes(du, au).reduce((s, r) => s + r.montant, 0));
const caAnnee = an => caPeriode(`${an}-01-01`, `${an}-12-31`);
const tauxCotis = () => r2(root.entreprise.cotisations.reduce((s, c) => s + (Number(c.taux) || 0), 0));
// base des charges : micro-entreprise = chiffre d'affaires encaissé ; MSA au micro-BIC = chiffre d'affaires moins l'abattement (50 % pour des services)
const estMsa = () => root.entreprise.regime === 'msa';
const assiette = ca => estMsa() ? r2(ca * (1 - (Number(root.entreprise.abattement) || 0) / 100)) : ca;
const chargesEstimees = ca => r2(assiette(ca) * tauxCotis() / 100);
const texteCharges = ca => tauxCotis() > 0 ? eur(chargesEstimees(ca)) : 'taux à régler';
// périodes de déclaration et date limite (micro-entreprise : fin du mois suivant ; trimestre : 30 avril, 31 juillet, 31 octobre, 31 janvier)
function periodes(an) {
  const fin = (a, m) => iso(new Date(a, m, 0));
  if (root.entreprise.periodicite === 'mois') return MOIS.map((nom, i) => ({ cle: `${an}-M${i + 1}`, nom: `${nom} ${an}`, du: `${an}-${String(i + 1).padStart(2, '0')}-01`, au: fin(an, i + 1), limite: fin(i === 11 ? an + 1 : an, i === 11 ? 1 : i + 2) }));
  return [0, 1, 2, 3].map(t => ({ cle: `${an}-T${t + 1}`, nom: `${t + 1}${t ? 'e' : 'er'} trimestre ${an}`, du: `${an}-${String(t * 3 + 1).padStart(2, '0')}-01`, au: fin(an, t * 3 + 3), limite: t === 3 ? `${an + 1}-01-31` : fin(an, t * 3 + 4) }));
}

/* ---------- services à la personne : attestation fiscale annuelle ----------
   Montant attesté = paiements de l'année (hors espèces), au prorata de la part SAP de chaque facture. */
function attestation(clientId, an) {
  const lignes = [], interventions = [];
  let montant = 0, especes = 0;
  root.factures.filter(f => f.client === clientId && f.type !== 'avoir' && f.sapTtc > 0).forEach(f => {
    const part = f.ttc ? f.sapTtc / f.ttc : 0;
    (f.paiements || []).filter(p => p.date.startsWith(an + '-')).forEach(p => {
      const m = r2(p.montant * part);
      if (MODES_SAP.includes(p.mode)) { montant += m; lignes.push({ date: p.date, facture: f.num, mode: p.mode, montant: m }); } else especes += m;
    });
    (f.interventions || []).forEach(id => { const it = root.interventions.find(x => x.id === id); if (it) interventions.push(it); });
  });
  interventions.sort((a, b) => a.date.localeCompare(b.date));
  return { montant: r2(montant), especes: r2(especes), lignes, interventions };
}
