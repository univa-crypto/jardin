/* Sellbird Jardin — les PDF : devis, facture, attestation fiscale annuelle (services à la personne). */
'use strict';
const PDFMAKE = 'https://cdn.jsdelivr.net/npm/pdfmake@0.3.16/build/';
async function pdfMakeDoc(dd) {
  if (!window.pdfMake) { await loadScript(PDFMAKE + 'pdfmake.min.js'); await loadScript(PDFMAKE + 'vfs_fonts.js'); }
  const doc = pdfMake.createPdf({ pageSize: 'A4', pageMargins: [40, 40, 40, 50], defaultStyle: { fontSize: 9.5 }, ...dd });
  return new Promise((ok, ko) => { try { const r = doc.getBlob(ok); if (r && r.then) r.then(ok, ko); } catch (err) { ko(err); } });
}
const GRIS = '#5d6b62', TRAIT = { hLineColor: '#e1e8e0', vLineColor: '#e1e8e0' };
// l'entreprise : nom suivi de « EI » (entrepreneur individuel), SIRET ou SIREN, adresse, contact
function vendeur() {
  const e = root.entreprise;
  return [`${e.nom || '[ton nom]'} (EI)`, e.activite, e.adresse, [e.cp, e.ville].filter(Boolean).join(' '),
    e.siren ? idEntreprise(e.siren) : 'SIRET : [à compléter]', e.tel && `Tél. ${e.tel}`, e.email,
    e.sap.actif && e.sap.numero ? `Services à la personne : déclaration n° ${e.sap.numero}${e.sap.date ? ' du ' + fmtD(e.sap.date) : ''}` : ''].filter(Boolean);
}
function clientBloc(c) {
  if (!c) return ['[client]'];
  return [`${c.civilite ? c.civilite + ' ' : ''}${c.prenom || ''} ${c.nom || ''}`.trim(), c.adresse, [c.cp, c.ville].filter(Boolean).join(' '), c.tel, c.email].filter(Boolean);
}
const adresseJardin = c => c && c.jardinAdresse ? c.jardinAdresse : '';
function entete(titre, numero, infos, c) {
  return [
    { columns: [
      { stack: vendeur().map((v, i) => i ? { text: v, color: GRIS } : { text: v, bold: true, fontSize: 13 }) },
      { stack: [{ text: `${titre}${numero ? ' n° ' + numero : ' (brouillon)'}`, bold: true, fontSize: 15, alignment: 'right' }, ...infos.map(([k, v]) => ({ text: `${k} : ${v}`, alignment: 'right' }))] },
    ] },
    { margin: [0, 14, 0, 10], table: { widths: ['*'], body: [[{ stack: [{ text: 'Client', bold: true }, ...clientBloc(c), ...(adresseJardin(c) ? [{ text: `Lieu d'intervention : ${adresseJardin(c)}`, margin: [0, 3, 0, 0] }] : [])], margin: [6, 4, 6, 4] }]] }, layout: TRAIT },
  ];
}
// lignes groupées : services à la personne d'un côté, le reste de l'autre (obligation de bien les séparer)
function tableauLignes(doc) {
  const avecPassages = doc.lignes.some(l => (Number(l.passages) || 1) > 1);
  const body = [[{ text: 'Désignation', bold: true }, { text: 'Quantité', bold: true, alignment: 'right' }, { text: 'Prix unitaire', bold: true, alignment: 'right' }, ...(avecPassages ? [{ text: 'Passages', bold: true, alignment: 'right' }] : []), { text: 'Total', bold: true, alignment: 'right' }]];
  const n = avecPassages ? 5 : 4;
  const groupe = (titre, ls) => {
    if (!ls.length) return;
    if (titre) body.push([{ text: titre, bold: true, colSpan: n, fillColor: '#eef5ee' }, ...Array(n - 1).fill({})]);
    ls.forEach(l => body.push([l.label, { text: `${num(l.qte, l.qte % 1 ? 2 : 0)} ${l.unite}`, alignment: 'right' }, { text: eurPu(l.pu), alignment: 'right' },
      ...(avecPassages ? [{ text: String(l.passages || 1), alignment: 'right' }] : []), { text: eur(totalLigne(l)), alignment: 'right' }]));
  };
  if (doc.sapActif) {
    groupe('Services à la personne : petits travaux de jardinage', doc.lignes.filter(l => l.sap === 'oui'));
    groupe('Autres prestations (hors services à la personne)', doc.lignes.filter(l => l.sap !== 'oui'));
  } else groupe('', doc.lignes);
  return { table: { headerRows: 1, widths: ['*', 70, 70, ...(avecPassages ? [50] : []), 70], body }, layout: { ...TRAIT, fillColor: i => i === 0 ? '#f6f8f5' : null } };
}
function blocTotaux(t) {
  const rows = t.franchise ? [['Total HT', t.ht], ['TVA', 0], ['Total à payer', t.ttc, 1]] : [['Total HT', t.ht], [`TVA ${num(t.taux, t.taux % 1 ? 1 : 0)} %`, t.tva], ['Total TTC', t.ttc, 1]];
  return { margin: [0, 10, 0, 0], columns: [{ width: '*', text: '' }, { width: 230, table: { widths: ['*', 85], body: rows.map(([k, v, b]) => [{ text: k, bold: !!b }, { text: eur(v), bold: !!b, alignment: 'right' }]) }, layout: 'noBorders' }] };
}
const mentionTva = t => t.franchise ? 'TVA non applicable, art. 293 B du CGI.' : '';
const petites = ls => ({ margin: [0, 16, 0, 0], stack: ls.filter(Boolean).map(t => ({ text: t, fontSize: 7.5, color: GRIS, margin: [0, 0, 0, 2] })) });
// l'avantage fiscal : détaché du prix et en plus petits caractères que les prix
function texteCreditImpot(t) {
  return `Avantage fiscal : les sommes versées pour les petits travaux de jardinage ouvrent droit à un crédit d'impôt de ${REGLES.sapCredit} %, dans la limite de ${num(REGLES.sapPlafond)} € de dépenses par an et par foyer (article 199 sexdecies du code général des impôts). Part de ce document concernée : ${eur(t.sapTtc)}. Une attestation fiscale vous sera remise chaque année avant le 31 mars.`;
}
function mentionsDevis(d, t) {
  const e = root.entreprise, fin = addDays(d.date, Number(d.validite) || 30);
  return [
    'Devis gratuit.', `Offre valable ${d.validite || 30} jours, jusqu'au ${fmtD(fin)}.`, mentionTva(t),
    `Conditions de paiement : ${e.paiement}. Moyens de paiement acceptés : virement, chèque${e.sap.actif ? ', CESU' : ''}.`,
    d.type === 'contrat' ? `Contrat d'entretien : ${d.duree || 'durée à préciser'}. Les passages sont facturés au fur et à mesure qu'ils sont réalisés.` : '',
    d.lignes.some(l => l.presta === 'dechets') ? 'Les déchets verts sont emportés en déchèterie ou valorisés : ils ne sont jamais brûlés.' : '',
    e.mediateur ? `En cas de litige, vous pouvez recourir gratuitement au médiateur de la consommation : ${e.mediateur}${e.mediateurSite ? ', ' + e.mediateurSite : ''}.` : 'Médiateur de la consommation : [à compléter dans les réglages].',
    d.horsEtab ? 'Contrat conclu hors établissement : vous disposez d\'un délai de 14 jours à compter de la signature pour vous rétracter, avec le formulaire joint ou par toute déclaration claire. Aucun paiement ne peut être exigé avant 7 jours.' : '',
    d.sapActif && t.sapTtc > 0 ? texteCreditImpot(t) : '',
  ];
}
function formulaireRetractation() {
  const e = root.entreprise;
  return ['(Veuillez compléter et renvoyer le présent formulaire uniquement si vous souhaitez vous rétracter du contrat.)',
    `A l'attention de ${[e.nom || '[nom]', [e.adresse, e.cp, e.ville].filter(Boolean).join(' ') || '[adresse]', e.email || '[adresse électronique]'].join(', ')} :`,
    'Je/nous (*) vous notifie/notifions (*) par la présente ma/notre (*) rétractation du contrat portant sur la prestation de services ci-dessous :',
    'Commandé le :', 'Nom du (des) consommateur(s) :', 'Adresse du (des) consommateur(s) :',
    'Signature du (des) consommateur(s) (uniquement en cas de notification du présent formulaire sur papier) :', 'Date :', '(*) Rayez la mention inutile.'];
}
async function pdfDevis(d) {
  const c = root.clients.find(x => x.id === d.client), t = totaux(d);
  const content = [
    ...entete('Devis', d.num, [['Date', fmtD(d.date)], ...(d.version > 1 ? [['Version', `${d.version} (remplace la précédente)`]] : []), ...(d.debut ? [['Début prévu', fmtD(d.debut)]] : [])], c),
    { text: [{ text: 'Objet : ', bold: true }, (d.objet || 'Travaux d\'entretien du jardin') + '.'], margin: [0, 0, 0, 8] },
    tableauLignes(d), blocTotaux(t),
    d.signature ? { margin: [0, 16, 0, 0], unbreakable: true, table: { widths: [170, '*'], body: [[{ image: d.signature.img, width: 160, margin: [4, 4, 4, 4] },
      { stack: [{ text: 'Bon pour accord', bold: true }, { text: `Signé à l'écran par ${d.signature.nom}, le ${new Date(d.signature.at).toLocaleString('fr-FR')}.`, fontSize: 8 }, { text: `« ${d.signature.mention} »`, fontSize: 8 },
        ...(d.signature.anticipe ? [{ text: 'Le client a demandé que les travaux commencent avant la fin du délai de rétractation.', fontSize: 8 }] : [])], margin: [4, 4, 4, 4] }]] }, layout: TRAIT }
      : { margin: [0, 16, 0, 0], columns: [{ width: '*', text: '' }, { width: 230, table: { widths: ['*'], heights: [60], body: [[{ text: 'Bon pour accord : date et signature du client', color: GRIS }]] } }] },
    petites(mentionsDevis(d, t)),
    ...(d.horsEtab ? [{ pageBreak: 'before', stack: [{ text: 'FORMULAIRE DE RÉTRACTATION', bold: true, fontSize: 12, margin: [0, 0, 0, 4] }, { text: `Joint au devis n° ${d.num || '(brouillon)'}`, color: GRIS, margin: [0, 0, 0, 12] }, ...formulaireRetractation().map(x => ({ text: x, margin: [0, 0, 0, 14] }))] }] : []),
  ];
  return pdfMakeDoc({ content, footer: (p, n) => ({ text: `Devis ${d.num || '(brouillon)'} — page ${p}/${n}`, alignment: 'center', fontSize: 8, color: GRIS, margin: [0, 15, 0, 0] }) });
}
async function pdfFacture(f) {
  const c = root.clients.find(x => x.id === f.client), t = totaux(f), e = root.entreprise;
  const titre = f.type === 'avoir' ? 'Avoir' : 'Facture';
  const dates = f.datesPrestation && f.datesPrestation.length ? f.datesPrestation.map(fmtD).join(', ') : fmtD(f.date);
  const infos = [['Date', fmtD(f.date)], ['Prestations réalisées le', dates], ...(f.type === 'avoir' ? [['Annule la facture', f.origineNum || '']] : [['Échéance', fmtD(f.echeance)]])];
  const content = [
    ...entete(titre, f.num, infos, c),
    { text: [{ text: 'Objet : ', bold: true }, (f.objet || 'Prestations de services : entretien du jardin') + '.'], margin: [0, 0, 0, 8] },
    tableauLignes(f), blocTotaux(t),
    ...(paye(f) > 0 ? [{ margin: [0, 6, 0, 0], text: `Déjà réglé : ${eur(paye(f))} (${f.paiements.map(p => `${fmtD(p.date)}, ${MODES[p.mode] || p.mode}`).join(' ; ')}). Reste à payer : ${eur(resteDu(f))}.`, alignment: 'right' }] : []),
    petites([mentionTva(t), f.type !== 'avoir' ? `Conditions de paiement : ${e.paiement}.` : '', e.iban && f.type !== 'avoir' ? `Paiement par virement : IBAN ${e.iban}.` : '',
      f.sapActif && t.sapTtc > 0 ? 'Le paiement en espèces n\'ouvre pas droit au crédit d\'impôt.' : '', f.sapActif && t.sapTtc > 0 ? texteCreditImpot(t) : '']),
  ];
  return pdfMakeDoc({ content, footer: (p, n) => ({ text: `${titre} ${f.num || '(brouillon)'} — page ${p}/${n}`, alignment: 'center', fontSize: 8, color: GRIS, margin: [0, 15, 0, 0] }) });
}
// attestation fiscale annuelle (art. D.7233-4 du code du travail), sur le modèle de service-public.fr
async function pdfAttestation(clientId, an) {
  const c = root.clients.find(x => x.id === clientId), e = root.entreprise, a = attestation(clientId, an);
  const inter = a.interventions.length ? { table: { headerRows: 1, widths: [80, '*', 70], body: [[{ text: 'Date', bold: true }, { text: 'Intervenant', bold: true }, { text: 'Durée', bold: true, alignment: 'right' }],
    ...a.interventions.map(i => [fmtD(i.date), `${e.intervenant || e.nom}${e.siren ? ' (' + idEntreprise(e.siren) + ')' : ''}`, { text: dureeTxt(i.dureeReelle || i.dureePrevue || 0), alignment: 'right' }])] }, layout: TRAIT } : { text: 'Aucune intervention enregistrée.', color: GRIS };
  const content = [
    { text: `ATTESTATION FISCALE ANNUELLE ${an}`, bold: true, fontSize: 15, alignment: 'center', margin: [0, 0, 0, 4] },
    { text: 'Services à la personne — petits travaux de jardinage', alignment: 'center', color: GRIS, margin: [0, 0, 0, 16] },
    { text: 'Organisme', bold: true }, ...vendeur().map(v => ({ text: v })),
    { text: 'Bénéficiaire', bold: true, margin: [0, 12, 0, 0] }, ...clientBloc(c).map(v => ({ text: v })),
    { margin: [0, 14, 0, 6], text: `Je soussigné(e) ${e.nom || '[nom]'}, entrepreneur individuel, déclaré(e) sous le n° ${e.sap.numero || '[à compléter]'}${e.sap.date ? ' du ' + fmtD(e.sap.date) : ''}, atteste que ${clientBloc(c)[0]} a bénéficié en ${an} de services à la personne (petits travaux de jardinage) à son domicile.` },
    { text: `Montant effectivement acquitté en ${an} au titre de ces services : ${eur(a.montant)}.`, bold: true, fontSize: 11, margin: [0, 4, 0, 8] },
    ...(a.lignes.length ? [{ table: { headerRows: 1, widths: [80, 90, '*', 80], body: [[{ text: 'Payé le', bold: true }, { text: 'Facture', bold: true }, { text: 'Moyen de paiement', bold: true }, { text: 'Montant', bold: true, alignment: 'right' }],
      ...a.lignes.map(l => [fmtD(l.date), l.facture, MODES[l.mode] || l.mode, { text: eur(l.montant), alignment: 'right' }])] }, layout: TRAIT, margin: [0, 0, 0, 10] }] : []),
    { text: 'Récapitulatif des interventions', bold: true, margin: [0, 6, 0, 4] }, inter,
    petites([a.especes > 0 ? `${eur(a.especes)} payés en espèces ne sont pas comptés : ce moyen de paiement n'ouvre pas droit à l'avantage fiscal.` : '',
      `Les sommes versées ouvrent droit à un crédit d'impôt de ${REGLES.sapCredit} % dans la limite de ${num(REGLES.sapPlafond)} € par an et par foyer pour les petits travaux de jardinage (article 199 sexdecies du code général des impôts). Conservez cette attestation : elle peut vous être demandée par l'administration fiscale.`]),
    { margin: [0, 24, 0, 0], text: `Fait le ${fmtD(today())}, ${e.nom || ''}`, alignment: 'right' },
  ];
  return pdfMakeDoc({ content });
}
