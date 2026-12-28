import subprocess
from screens import OUT,shot
from kit import LIGHT,BR
import json,sys
def sheet(name,title,sub,items,cols=4,w=390,h=844,scale=2):
  st=''.join(f'--{k}:{v};' for k,v in LIGHT.items())
  c=''.join(f'<div class="i"><div class="k"><b>{code}</b><span>{t}</span></div><p>{"<em>Recommandé</em> " if rec else ""}{d}</p><img src="file://{OUT}/{f}.png"></div>' for code,t,d,f,rec in items)
  W=cols*w+(cols+1)*32; rows=-(-len(items)//cols); H=166+rows*(h+104+44)+4
  html=f'<!DOCTYPE html><html lang="fr"><meta charset="utf-8"><style>@font-face{{font-family:B;font-weight:800;src:url("file://{BR}")}}:root{{{st}}}*{{box-sizing:border-box;margin:0}}body{{background:#EFE5D3;color:#1F1A17;font-family:-apple-system,"SF Pro Text",system-ui,sans-serif;width:{W}px;padding:32px}}h1{{font:800 56px/64px B;letter-spacing:-.02em}}h2{{font-weight:400;font-size:26px;line-height:34px;color:#62564A;margin:6px 0 32px}}.g{{display:grid;grid-template-columns:repeat({cols},{w}px);column-gap:32px;row-gap:44px}}.k{{display:flex;gap:10px;align-items:center;font-size:23px;line-height:30px;font-weight:650;height:32px;white-space:nowrap}}.k b{{background:#9C5626;color:#fff;border-radius:10px;padding:1px 9px;font-size:21px}}.i em{{font-style:normal;font-weight:600;font-size:17px;line-height:24px;display:inline-block;background:#E4ECD3;color:#4A6326;border-radius:99px;padding:1px 10px}}p{{font-size:19px;line-height:25px;color:#62564A;height:50px;margin:8px 0 14px}}img{{width:{w}px;height:{h}px;display:block;border-radius:36px;box-shadow:0 8px 30px rgba(31,26,23,.18)}}</style><body><h1>{title}</h1><h2>{sub}</h2><div class="g">{c}</div></body></html>'
  html=html.replace('« ','«\u00a0').replace(' »','\u00a0»').replace(' :','\u00a0:')
  p=f'{OUT}/{name}.html'; open(p,'w').write(html); shot(p,f'{OUT}/{name}.png',W,H,scale); print(name,W,H)
A='org-admin-';O='org-owner-'
def i(code,t,d,f,rec=0): return (code,t,d,f+'-ios',rec)
if __name__=='__main__':
  sheet('administrator','Administration des organisations · 1. Trouver','Ce que voit un administrateur : l’entrée et les listes. iPhone, thème clair.',[
  i('A1 · A','Deux lignes à part','Une section « Administration », avec un compte par sujet.',A+'A1-A-entry',1),
  i('A1 · A','Rien à traiter','Les deux lignes restent, et le disent.',A+'A1-A-entry-none'),
  i('A1 · B','Une seule ligne','« Modération » reste dans les Réglages, avec les deux comptes.',A+'A1-B-entry'),
  i('A1 · B','… et ce qu’elle ouvre','Un choix de plus à faire en haut, avant les filtres.',A+'A1-B-opened'),
  i('A2','À traiter','Les organisations à valider, puis les changements demandés.',A+'A2-waiting'),
  i('A2','Rien à traiter','La même liste quand elle est vide.',A+'A2-empty'),
  i('A2','Tes notifications','Aucun nom, comme pour les signalements.',A+'A2-notifications'),
  i('A3','Toutes','Le même écran, filtre « Toutes » : l’état de chacune et sa date.',A+'A3-all')])
  sheet('administrator-decisions','Administration des organisations · 2. Décider','Ce que voit un administrateur : valider, refuser, retirer. iPhone, thème clair.',[
  i('A4','Nouvelle organisation','La page comme un visiteur la verra, et qui l’a créée.',A+'A4-new-org'),
  i('A4','La suite, en bas','Adresse et contacts, avant de décider.',A+'A4-new-org-scrolled'),
  i('A4','Renvoyée','Nom très long. Ton refus précédent, et ce qui manque encore.',A+'A4-sent-again'),
  i('A4','Modifiée entre-temps','Le nom a changé pendant ta lecture : rien n’est validé.',A+'A4-changed-meanwhile'),
  i('A5','Nom et type','Avant à gauche, après à droite (en sable).',A+'A5-change'),
  i('A5','La suite, en bas','Les demandes précédentes et leurs réponses.',A+'A5-change-scrolled'),
  i('A5','Noms très longs','Seul le nom change : le type tient sur une seule case.',A+'A5-change-long-names'),
  i('A5','Le type seul','Le nom, qui ne change pas, tient sur une seule case.',A+'A5-change-type-only'),
  i('A5','Déjà annulée','Le responsable a été plus rapide : plus de boutons.',A+'A5-change-cancelled'),
  i('A6','Refuser un changement','Le motif est obligatoire.',A+'A6-refuse-change'),
  i('A6','Motif oublié','L’erreur s’affiche sous le champ.',A+'A6-refuse-org-error'),
  i('A7','Organisation validée','« Retirer la validation » est dans le menu « … ».',A+'A7-validated-menu'),
  i('A7','Les conséquences','Dites avant le motif et le bouton.',A+'A7-withdraw'),
  i('A7','La confirmation','Une dernière question avant de retirer.',A+'A7-withdraw-confirm'),
  i('A7','Organisation refusée','Ton motif est rappelé ; tu peux encore la valider.',A+'A7-refused'),
  i('A7','Validation retirée','Même page ; le bouton dit « Valider à nouveau ».',A+'A7-withdrawn'),
  i('A7','Organisation fermée','Plus rien à décider, donc aucun bouton.',A+'A7-closed')])
  sheet('owner','Côté organisation · 1. Demander','Ce que voient le responsable et les éducateurs. iPhone, thème clair.',[
  i('O1 · A','Depuis le menu','Une entrée de plus dans « … ».',O+'O1-A-menu'),
  i('O1 · A','… et son formulaire','Le nom et le type sont bloqués ; une phrase renvoie au menu.',O+'O1-A-edit-form'),
  i('O1 · B','Dans le formulaire','Le bouton est sous le nom et le type bloqués.',O+'O1-B-edit-form',1),
  i('O1 · B','… demande en attente','Le bouton est grisé et dit pourquoi.',O+'O1-B-edit-form-waiting'),
  i('O2','Un nouveau nom','La valeur d’aujourd’hui reste écrite sous chaque champ.',O+'O2-request'),
  i('O2','Nom et type','Les deux dans la même demande.',O+'O2-request-both'),
  i('O2','Rien de changé','Le bouton est grisé et dit pourquoi.',O+'O2-request-unchanged'),
  i('O2','Nom trop court','L’erreur s’affiche sous le champ.',O+'O2-request-name-error'),
  i('O2','Envoi impossible','L’explication est juste au-dessus du bouton.',O+'O2-request-not-sent'),
  i('O3','En attente','Le responsable voit sa demande et peut l’annuler.',O+'O3-waiting'),
  i('O3','Nom et type en attente','Le même bandeau, avec les deux valeurs.',O+'O3-waiting-both'),
  i('O3','Annuler','La question avant d’annuler.',O+'O3-waiting-cancel'),
  i('O3','Pour un éducateur','La même information, sans le bouton.',O+'O3-educator')])
  sheet('owner-answers','Côté organisation · 2. La réponse','Ce que voient le responsable et les éducateurs. iPhone, thème clair.',[
  i('O4','Changement accepté','Une notification, et le nouveau nom est en place.',O+'O4-accepted'),
  i('O4','Changement refusé','Le motif, et de quoi refaire une demande.',O+'O4-refused'),
  i('O4 · A','Notification avec motif','Trois exemples de refus.',O+'O4-notifications-A',1),
  i('O4 · B','Notification sans motif','Le motif se lit seulement sur la page.',O+'O4-notifications-B'),
  i('O5','Organisation refusée','Le motif, quoi faire, et le bouton pour redemander.',O+'O5-refused'),
  i('O5','Refus sans motif','Pour les organisations refusées avant cette nouveauté.',O+'O5-refused-no-reason'),
  i('O5','Validation retirée','Un autre texte : ce qui continue et ce qui s’arrête.',O+'O5-withdrawn'),
  i('O5','… pour un éducateur','L’état seul, sans le motif ni le bouton.',O+'O5-withdrawn-educator'),
  i('O5','Redemandée','La page attend de nouveau une réponse.',O+'O5-sent-again'),
  i('O5','Trois déjà en attente','Le refus est un bandeau tout en haut de la page.',O+'O5-too-many')])
