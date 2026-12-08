/* Codir d'Agora · by Stephen
 * Envoi du compte rendu détaillé en PDF par e-mail.
 *
 * 1) Colle ce fichier dans ton projet Apps Script (nouveau fichier « PDF »).
 * 2) Dans le doPost du Codir, là où tu gères les actions (close, ask...), après la vérification
 *    du code d'accès de l'appareil, ajoute :
 *        if (p.action === 'mail_pdf') return json_(compteRenduPdf_(p));
 *    (remplace json_ par la fonction qui renvoie ta réponse JSON ; p = la requête déjà lue)
 * 3) Déployer > Gérer les déploiements > crayon > Nouvelle version > Déployer, puis accepte
 *    l'autorisation d'envoi d'e-mail si Google la demande.
 *
 * Le PDF part TOUJOURS vers ton adresse (propriétaire du script), jamais vers une adresse reçue
 * de la page. Pour un autre e-mail : Paramètres du projet > Propriétés du script > OWNER_EMAIL.
 */
function compteRenduPdf_(p) {
  var d = p.data || {};
  var to = PropertiesService.getScriptProperties().getProperty('OWNER_EMAIL') || Session.getEffectiveUser().getEmail();
  var quand = d.date ? new Date(d.date) : new Date();
  var jour = Utilities.formatDate(quand, 'Europe/Paris', 'dd/MM/yyyy');
  var nom = 'Codir-Agora-' + Utilities.formatDate(quand, 'Europe/Paris', 'yyyy-MM-dd-HHmm') + '.pdf';
  var pdf = Utilities.newBlob(codirHtml_(d, jour), 'text/html', 'cr.html').getAs('application/pdf').setName(nom);
  MailApp.sendEmail({
    to: to,
    subject: 'Codir d\'Agora · compte rendu du ' + jour,
    htmlBody: '<p>Bonjour Stephen,</p><p>Voici le compte rendu détaillé de la séance du Codir du ' + jour + ', en pièce jointe (PDF).</p>' +
      '<p><b>Résumé :</b> ' + esc_(String(d.resume || '').slice(0, 600)) + '</p><p>Le secrétaire du Codir · Agora by Stephen</p>',
    attachments: [pdf]
  });
  return { ok: true, to: to.replace(/^(.).*(@.*)$/, '$1***$2') };
}

function esc_(s) { return String(s === undefined || s === null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function liste_(titre, a) {
  a = (a || []).slice(0, 60);
  if (!a.length) return '<h2>' + titre + '</h2><p class="v">Aucun.</p>';
  return '<h2>' + titre + '</h2><ul>' + a.map(function (x) { return '<li>' + esc_(String(x).slice(0, 1500)) + '</li>'; }).join('') + '</ul>';
}
function codirHtml_(d, jour) {
  var plan = (d.plan || []).slice(0, 40);
  var tr = (d.transcript || []).slice(-300);
  var h = '<html><head><meta charset="utf-8"><style>' +
    'body{font-family:Arial,Helvetica,sans-serif;color:#1c1a24;font-size:11pt;line-height:1.45}' +
    'h1{font-size:22pt;margin:0;color:#3b1d2a}.sub{color:#7a6a74;margin:2px 0 14px}' +
    'h2{font-size:14pt;color:#3b1d2a;border-bottom:2px solid #d9a93b;padding-bottom:3px;margin:22px 0 8px}' +
    'ul{margin:4px 0 0 18px;padding:0}li{margin:0 0 5px}.v{color:#7a6a74}' +
    'table{width:100%;border-collapse:collapse}td,th{border:1px solid #d9d3d7;padding:6px 8px;vertical-align:top;font-size:10.5pt;text-align:left}th{background:#f3eef1}' +
    '.m{margin:0 0 9px}.m b{color:#3b1d2a}.m .t{color:#7a6a74;font-size:9pt}.pr{background:#f6f1f4;padding:6px 9px;border-left:4px solid #d9a93b}' +
    '.f{margin-top:26px;color:#7a6a74;font-size:9pt;border-top:1px solid #d9d3d7;padding-top:6px}</style></head><body>' +
    '<h1>Codir d\'Agora</h1><div class="sub">Compte rendu détaillé de la séance du ' + jour + ' · Agora by Stephen</div>' +
    '<h2>Résumé de la séance</h2><p>' + esc_(d.resume || 'Aucun résumé.') + '</p>' +
    liste_('Décisions prises', d.decisions) + liste_('Ce que Stephen a imposé ou refusé', d.imposes) +
    liste_('Points ouverts à clarifier', d.ouverts) + liste_('Actions à mener', d.actions) +
    '<h2>Plan du chef de projet</h2>';
  if (plan.length) {
    h += '<table><tr><th style="width:22%">Quand</th><th>Quoi</th><th style="width:20%">Qui</th></tr>' +
      plan.map(function (s) { return '<tr><td>' + esc_(s.quand) + '</td><td>' + esc_(s.quoi) + '</td><td>' + esc_(s.qui || s.owner || '') + '</td></tr>'; }).join('') + '</table>';
  } else h += '<p class="v">Aucun plan.</p>';
  h += '<h2>Déroulé complet de la réunion</h2>';
  tr.forEach(function (m) {
    var hm = '';
    try { hm = Utilities.formatDate(new Date(m.ts), 'Europe/Paris', 'HH:mm'); } catch (e) { }
    h += '<div class="m' + (m.n === 'Stephen Anderson' ? ' pr' : '') + '"><b>' + esc_(m.n) + '</b> <span class="t">' + esc_(hm) + (m.k ? ' · ' + esc_(m.k) : '') + '</span><br>' + esc_(String(m.t).slice(0, 2500)) + '</div>';
  });
  if (!tr.length) h += '<p class="v">Aucun échange enregistré.</p>';
  return h + '<div class="f">Document généré par le secrétaire du Codir · Agora by Stephen</div></body></html>';
}
