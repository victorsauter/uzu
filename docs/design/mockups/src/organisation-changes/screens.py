import os,subprocess,sys
from kit import *
OUT=os.path.dirname(os.path.abspath(__file__))
SC={}
def scr(name):
  def w(f): SC[name]=f; return f
  return w
KEN='#2B5A8A'; CLU='#76418C'
L1='Association des amis du chien et de la randonnée douce en Alsace et en Lorraine'
L2='Union amicale des clubs de chiens de travail et d’agility du Sundgau et de Thann'
L3='Union régionale des clubs de chiens de travail et d’agility du Sud de l’Alsace'
for x in (L1,L2,L3): assert 76<=len(x)<=80,(len(x),x)
def head(name,meta,bds,more=False):
  return f'<div style="display:flex;gap:12px;align-items:flex-start"><div style="flex:1;min-width:0"><div class="title">{name}</div><div class="m" style="margin-top:4px">{meta}</div>{bds}</div>{disc() if more else ""}</div>'
def person(n,i,sub): return lrow(n,sub,av=i)
P='<p style="margin-top:16px">%s</p>'

# ---------- A1
def prof(s,mid,moder=''):
  org=sec('Mes organisations','<p class="m" style="font-size:15px;line-height:20px;margin-bottom:12px">Tu ne fais pas encore partie d’une organisation.</p>'+group(lrow('Trouver une organisation',icon='search'),lrow('Créer une organisation',icon='plus')),first=True)
  reg=sec('Réglages',group(*( [moder] if moder else []),lrow('Affichage des balades'),lrow('Ma zone',value='Altkirch'),lrow('Notifications'),lrow('Personnes bloquées'),lrow('Conditions d’utilisation'),lrow('Politique de confidentialité'))+'<div style="height:12px"></div>'+group(lrow('Se déconnecter',chev=False),lrow('Supprimer mon compte',danger=True)))
  return s.add(s.body(org+mid+reg,top=66),s.tabs())
@scr('org-admin-A1-A-entry')
def _(s): return prof(s,sec('Administration',group(lrow('Signalements','3 signalements ouverts',lg=True),lrow('Organisations','3 à valider · 2 changements demandés',lg=True))))
@scr('org-admin-A1-A-entry-none')
def _(s): return prof(s,sec('Administration',group(lrow('Signalements','Aucun signalement ouvert',lg=True),lrow('Organisations','Rien à traiter',lg=True))))
@scr('org-admin-A1-B-entry')
def _(s): return prof(s,'',lrow('Modération','3 signalements · 5 organisations à traiter',lg=True))
def orgrow(n,k,city,who,when,b='',icon='school'): return lrow(n,f'{k} · {city} · {who}',f'<div class="cap m">{when}</div>'+(badges(b) if b else ''),icon=icon,two=True)
def waiting():
  return sec('À valider',group(
    orgrow('Canidés en Sundgau','Club','Ferrette','Julie Bernard','Envoyée il y a 4 jours'),
    orgrow('Pension des Trois Chênes','Pension','Altkirch','Thomas Haas','Envoyée il y a 2 jours',icon='building'),
    orgrow(L1,'Club','Colmar','Camille Roth','Envoyée hier',badge('Renvoyée après un refus','info'))),'3',first=True)
def changes():
  return sec('Changements demandés',group(
    lrow('Club canin du Sundgau','Nouveau nom : Amicale canine du Sundgau','<div class="cap m">Léonie Muller · hier</div>',icon='school',two=True),
    lrow('Éducation canine Keller','Nouveau nom : Pension et éducation Keller','<div class="cap m">Nouveau type : Pension</div><div class="cap m">Sophie Keller · il y a 3 heures</div>',icon='school',two=True)),'2')
CH=[('À traiter',1,5),('Toutes',0,0),('Validées',0,0),('Refusées',0,0)]
INTRO='<p class="cap m" style="margin:16px 0">%s</p>'
@scr('org-admin-A1-B-opened')
def _(s):
  seg='<div style="height:44px;border-radius:99px;background:var(--surfaceMuted);padding:4px;display:flex;margin-bottom:12px"><div style="flex:1;display:flex;align-items:center;justify-content:center;font-weight:600;font-size:15px">Signalements</div><div style="flex:1;border-radius:99px;background:var(--chipSel);color:var(--onChipSel);display:flex;align-items:center;justify-content:center;font-weight:600;font-size:15px">Organisations</div></div>'
  return s.add(s.body(seg+chips(*CH)+INTRO%'Les demandes les plus anciennes sont en haut.'+waiting()+changes()),s.bar('Modération'))
# ---------- A2 A3
@scr('org-admin-A2-waiting')
def _(s): return s.add(s.body(chips(*CH)+INTRO%'Les demandes les plus anciennes sont en haut.'+waiting()+changes()),s.bar('Organisations'))
@scr('org-admin-A2-empty')
def _(s):
  e=f'<div class="col" style="align-items:center;text-align:center;gap:12px;margin-top:120px;padding:0 24px">{mascot("asleep",96)}<div class="h">Rien à traiter</div><div class="m" style="text-wrap:balance">Les nouvelles organisations et les demandes de changement apparaîtront ici.</div></div>'
  return s.add(s.body(chips(('À traiter',1,0),*CH[1:])+e),s.bar('Organisations'))
@scr('org-admin-A3-all')
def _(s):
  def r(n,k,c,when,b,i='school'): return lrow(n,f'{k} · {c}',f'<div class="cap m">{when}</div>'+badges(*b),icon=i,two=True)
  ok=badge('Validée','success'); wait=badge('En attente','warning'); ch=badge('Changement demandé','warning')
  l=group(r('Éducation canine Keller','Éducateur','Mulhouse','Demande envoyée il y a 3 heures',[ok,ch]),
    r(L1,'Club','Colmar','Renvoyée hier à 19:05',[wait,badge('Renvoyée après un refus','info')]),
    r('Club canin du Sundgau','Club','Altkirch','Demande envoyée hier à 18:42',[ok,ch]),
    r('Pension des Trois Chênes','Pension','Altkirch','Envoyée il y a 2 jours',[wait],'building'),
    r('Canidés en Sundgau','Club','Ferrette','Envoyée il y a 4 jours',[wait]),
    r('Les Pattes du Rhin','Club','Huningue','Retirée le 14 décembre',[badge('Validation retirée','danger')]),
    r('Toutou Taxi 68','Autre professionnel','Cernay','Refusée le 9 décembre',[badge('Refusée','danger')],'building'),
    r('Pension du Vieux Moulin','Pension','Thann','Validée le 3 octobre',[ok],'building'),
    r('Agility Club de Dannemarie','Club','Dannemarie','Fermée le 12 septembre',[badge('Fermée')]))
  return s.add(s.body(chips(('À traiter',0,5),('Toutes',1,0),*CH[2:])+INTRO%'Ce qui a bougé en dernier est en haut.'+l),s.bar('Organisations'))
# ---------- A4
DESC='Pension familiale au bord de la forêt, douze boxes chauffés et deux grands parcs clos. Une promenade par jour et par chien, photos envoyées le soir.'
def a4top(ban='',name='Pension des Trois Chênes'): return photos()+(banner('danger',ban,mt=16) if ban else '')+'<div style="height:16px"></div>'+head(name,'Altkirch · 1 membre',badges(badge('Pension','primary'),badge('En attente','warning')))+P%DESC+sec('Créée par',group(person('Thomas Haas','TH','Envoyée lun. 21 déc. à 09:12')))
def place(addr,g='building',pin=KEN): return sec('Adresse',f'<div class="card" style="padding:16px;display:flex;flex-direction:column;gap:12px">{mapc(240,g,pin)}<div>{addr}</div><div class="btn b44 to">Itinéraire</div></div>',first=True)
D4=[('to','Refuser'),('pr','Valider')]
@scr('org-admin-A4-new-org')
def _(s): return s.add(s.body(a4top()+'<div class="sec"></div>'+place('8 chemin des Chênes, 68130 Altkirch'),top=s.top),s.bar('Nouvelle organisation'),s.dock(D4))
@scr('org-admin-A4-new-org-scrolled')
def _(s): return s.add(f'<div class="body" style="bottom:{98+24}px">'+a4top()+'<div class="sec"></div>'+place('8 chemin des Chênes, 68130 Altkirch')+sec('Contact',group(lrow('Appeler','03 89 40 12 68',lg=True),lrow('Voir le site web','https://troischenes-pension.fr',lg=True)))+'</div>',s.bar('Nouvelle organisation'),s.dock(D4))
@scr('org-admin-A4-sent-again')
def _(s):
  b=head(L1,'Colmar · 1 membre',badges(badge('Club','primary'),badge('En attente','warning'),badge('Renvoyée après un refus','info')))
  b+=banner('info','Motif : Ta page n’a ni description ni contact. Dis-nous qui vous êtes et comment vous joindre.',title='Refusée le 2 décembre',mt=16)
  b+=P%'Quarante bénévoles, deux balades par mois.'
  b+=sec('Créée par',group(person('Camille Roth','CR','Renvoyée hier à 19:05')))
  b+=sec('Ce qui manque sur la page','<p class="m">Aucune photo, aucune adresse, aucun contact.</p>')
  return s.add(s.body(b),s.bar('Nouvelle organisation'),s.dock(D4))
@scr('org-admin-A4-changed-meanwhile')
def _(s): return s.add(s.body(a4top('Le nom a changé depuis que tu as ouvert cette page. Relis-la avant de décider.',name='Refuge et pension des Trois Chênes')+'<div class="sec"></div>'+place('8 chemin des Chênes, 68130 Altkirch'),top=s.top),s.bar('Nouvelle organisation'),s.dock(D4))
# ---------- A5
D5=[('to','Refuser'),('pr','Accepter')]
def prev(who,when,b,reason=''): return f'<div class="lr lg" style="padding:12px 16px"><div class="t"><div class="label">{who}</div><div class="cap m">{when}</div>{f"<div style=margin-top:4px;font-size:15px;line-height:20px>{reason}</div>" if reason else ""}{badges(b)}</div></div>'
def a5(name,meta,f,per,prevs,b=None,ban=''):
  return (ban+'<div style="height:16px"></div>' if ban else '')+f'<div class="title">{name}</div><div class="m" style="margin-top:4px">{meta}</div>'+badges(b or badge('En attente','warning'))+sec('Ce qui change',facts(*f))+sec('Demandé par',group(per,lrow('Voir la page de l’organisation')))+sec('Demandes précédentes',prevs)
@scr('org-admin-A5-change')
def _(s): return s.add(s.body(a5('Éducation canine Keller','Demande envoyée aujourd’hui à 14:20',[('Nom actuel','Éducation canine Keller','',0),('Nom demandé','Pension et éducation Keller','new',0),('Type actuel','Éducateur','',0),('Type demandé','Pension','new',0)],person('Sophie Keller','SK','Responsable'),group(prev('École officielle du Haut-Rhin','Nom demandé le 12 novembre 2026',badge('Refusée','danger'),'Motif : « Officielle » laisse croire à un organisme public.')))),s.bar('Demande de changement'),s.dock(D5))
@scr('org-admin-A5-change-scrolled')
def _(s): return s.add(f'<div class="body" style="bottom:{98+24}px">'+a5('Éducation canine Keller','Demande envoyée aujourd’hui à 14:20',[('Nom actuel','Éducation canine Keller','',0),('Nom demandé','Pension et éducation Keller','new',0),('Type actuel','Éducateur','',0),('Type demandé','Pension','new',0)],person('Sophie Keller','SK','Responsable'),group(prev('École officielle du Haut-Rhin','Nom demandé le 12 novembre 2026',badge('Refusée','danger'),'Motif : « Officielle » laisse croire à un organisme public.'),prev('Éducation canine Keller','Nom demandé le 3 octobre 2026, à la place de « Sophie Keller »',badge('Acceptée','success'))))+'</div>',s.bar('Demande de changement'),s.dock(D5))
@scr('org-admin-A5-change-long-names')
def _(s): return s.add(s.body(a5(L2,'Demande envoyée hier à 18:42',[('Nom actuel',L2,'',0),('Nom demandé',L3,'new',0),('Type (ne change pas)','Club','',1)],person('Paul Weber','PW','Responsable'),'<p class="m">Aucune demande précédente.</p>')),s.bar('Demande de changement'),s.dock(D5))
NOPREV='<p class="m">Aucune demande précédente.</p>'
@scr('org-admin-A5-change-type-only')
def _(s): return s.add(s.body(a5('Les Museaux de la Largue','Demande envoyée ce matin à 08:15',[('Nom (ne change pas)','Les Museaux de la Largue','',1),('Type actuel','Éducateur','',0),('Type demandé','Pension','new',0)],person('Nadia Ferrand','NF','Responsable'),NOPREV)),s.bar('Demande de changement'),s.dock(D5))
@scr('org-admin-A5-change-cancelled')
def _(s): return s.add(s.body(a5('Club canin du Sundgau','Demande envoyée hier à 18:42',[('Nom actuel','Club canin du Sundgau','',0),('Nom demandé','Amicale canine du Sundgau','',0),('Type (ne change pas)','Club','',1)],person('Léonie Muller','LM','Responsable'),NOPREV,b=badge('Annulée'),ban=banner('danger','Cette demande n’attend plus ta réponse : le responsable vient de l’annuler.'))),s.bar('Demande de changement'))
# ---------- A6
def note(t): return banner('info',t)
@scr('org-admin-A6-refuse-change')
def _(s): return s.add(s.body(note('Le responsable reçoit une notification avec ton motif, et le retrouve sur la page. Les autres membres ne le voient pas.')+sec('Le changement demandé',facts(('Nom demandé','Pension et éducation Keller','',0),('Type demandé','Pension','',0)))+sec('Pourquoi ?',field('Motif','Sur ta page, tu proposes seulement des cours. Ajoute tes boxes et tes tarifs de pension à la description, puis refais la demande.',hint='Entre 3 et 500 caractères.',lines=5,mt=0))),s.bar('Refuser le changement',form=True),s.dock([('pr','Envoyer le refus')]))
@scr('org-admin-A6-refuse-org-error')
def _(s): return s.add(s.body(note('Le responsable reçoit une notification avec ton motif, et le retrouve sur la page. Il pourra la corriger et demander une nouvelle validation.')+sec('L’organisation',facts(('Nom','Pension des Trois Chênes','',0),('Type','Pension','',0)))+sec('Pourquoi ?',field('Motif','Par exemple : ajoute une adresse et un téléphone.',err='Écris un motif de 3 à 500 caractères.',lines=5,ph=True,mt=0))),s.bar('Refuser l’organisation',form=True),s.dock([('pr','Envoyer le refus')]))
# ---------- A7
def a7(): return photos()+'<div style="height:16px"></div>'+head('Pension du Vieux Moulin','Thann · 6 membres',badges(badge('Pension','primary'),badge('Validée','success')),more=True)+P%'Pension et garderie à la journée, dans un ancien moulin. Petits groupes, sorties deux fois par jour.'+sec('Responsable',group(person('Gérard Schmitt','GS','Organisation validée le 3 octobre 2026')))+'<div class="sec"></div>'+place('2 rue du Moulin, 68800 Thann')
@scr('org-admin-A7-validated-menu')
def _(s): return s.add(s.body(a7(),top=s.top),s.bar('Organisation'),menu([('Voir la page publique',0),('Retirer la validation',1)],top=s.top+130+16+50))
def a7f():
  li=['La page disparaît pour tout le monde, sauf ses membres et l’équipe Uzu.','Personne ne peut plus s’inscrire à ses balades.','Ses balades déjà prévues restent visibles sous son nom, avec leurs inscrits, tant que l’organisateur ne les annule pas.','Ses balades de chaque semaine s’arrêtent. Une nouvelle validation ne relance pas celles déjà arrêtées.','Le responsable reçoit ton motif et peut demander une nouvelle validation.']
  c='<div class="card" style="padding:16px;display:flex;flex-direction:column;gap:8px">'+''.join(f'<div style="display:flex;gap:8px"><span>•</span><span>{x}</span></div>' for x in li)+'</div>'
  return sec('Ce qui va se passer',c,first=True)+sec('Pourquoi ?',field('Motif','Trois membres nous signalent que la pension a fermé en novembre.',hint='Entre 3 et 500 caractères. Seul le responsable le lit.',lines=3,mt=0))
@scr('org-admin-A7-withdraw')
def _(s): return s.add(s.body(a7f()),s.bar('Retirer la validation',form=True),s.dock([('ds','Retirer la validation')]))
@scr('org-admin-A7-withdraw-confirm')
def _(s): return s.add(s.body(a7f()),s.bar('Retirer la validation',form=True),s.dock([('ds','Retirer la validation')]),alert('Retirer cette validation ?','La page de « Pension du Vieux Moulin » disparaît tout de suite pour les visiteurs. Tu pourras la valider à nouveau.','Annuler','Retirer'))

def a7s(name,kind,meta,b,ban,desc,who,ini,when,addr,g='building',pin=KEN): return photos()+'<div style="height:16px"></div>'+head(name,meta,badges(badge(kind,'primary'),b))+(f'<div style="height:16px"></div>{ban}' if ban else '')+P%desc+sec('Responsable',group(person(who,ini,when)))+'<div class="sec"></div>'+place(addr,g,pin)
@scr('org-admin-A7-refused')
def _(s): return s.add(s.body(a7s('Toutou Taxi 68','Autre professionnel','Cernay · 1 membre',badge('Refusée','danger'),banner('info','Motif : Ta page ne dit pas qui conduit ni comment les chiens voyagent. Ajoute-le à la description.',title='Refusée le 9 décembre'),'Transport de chiens dans tout le Haut-Rhin.','Marc Vogel','MV','Envoyée le 8 décembre','14 rue de l’Industrie, 68700 Cernay'),top=s.top),s.bar('Organisation'),s.dock([('pr','Valider')]))
@scr('org-admin-A7-withdrawn')
def _(s): return s.add(s.body(a7s('Les Pattes du Rhin','Club','Huningue · 21 membres',badge('Validation retirée','danger'),banner('info','Motif : Les photos montrent un autre club. Remplace-les par les tiennes.',title='Validation retirée le 14 décembre'),'Balades au bord du Rhin et initiation au canicross.','Inès Baumann','IB','Organisation validée le 6 juin 2026','Quai du Rhin, 68330 Huningue','school',CLU),top=s.top),s.bar('Organisation'),s.dock([('pr','Valider à nouveau')]))
@scr('org-admin-A7-closed')
def _(s): return s.add(s.body(a7s('Agility Club de Dannemarie','Club','Dannemarie · 9 membres',badge('Fermée'),banner('info','Cette organisation est fermée : il n’y a plus rien à décider.'),'Parcours d’agility en plein air, le mercredi et le dimanche.','Hugo Lang','HL','Organisation validée le 2 mai 2026','Rue du Moulin, 68210 Dannemarie','school',CLU),top=s.top),s.bar('Organisation'))
# ---------- owner
CDESC='Éducation, agility et balades en groupe tous les samedis. Débutants bienvenus, chiots dès trois mois.'
def org(name='Club canin du Sundgau',role='Responsable',ban='',kind='Club',desc=CDESC,meta='Altkirch · 34 membres',edu=False,joined=True):
  return photos(3)+'<div style="height:16px"></div>'+head(name,meta,badges(badge(kind,'primary'),badge(role,'info')),more=True)+(f'<div style="height:16px"></div>{ban}' if ban else '')+P%desc+('<p class="m" style="margin-top:16px">Tu fais partie de cette organisation.</p>' if joined else '')+'<div class="sec"></div>'+place('Rue du Stade, 68130 Altkirch','school',CLU)
MEM=[('pr','Membres')]
def page(s,**k):
  n=k.get('name','Club canin du Sundgau'); return s.add(s.body(org(**k),top=s.top).replace('margin:0 -16px;height:130px',f'margin:0 -16px;height:{s.W/3:.0f}px'),s.bar(n),s.dock(MEM))
@scr('org-owner-O1-A-menu')
def _(s): return page(s).add(menu([('Modifier l’organisation',0),('Changer le nom ou le type',0),('Quitter',1)],top=s.top+130+16+50))
def edit(s,below,ville=24):
  mp=f'<div class="fl"><span class="capS m">Emplacement sur la carte</span><span class="cap m">Facultatif</span></div><div style="border:1.5px solid var(--border);border-radius:12px;overflow:hidden">{mapc(237,"school",CLU)}</div><div class="cap m fh">Touche la carte ou déplace le repère.</div>'
  b=sec('La page',facts(('Nom','Club canin du Sundgau','',1),('Type d’organisation','Club','',1))+below+field('Ville','Altkirch',opt=True,mt=ville)+field('Description',CDESC,opt=True,lines=3),first=True)
  b+=sec('Emplacement',mp+field('Adresse affichée','Rue du Stade, 68130 Altkirch',opt=True))
  return s.add(s.body(b),s.bar('Modifier l’organisation',form=True),s.dock([('pr','Enregistrer')]))
LOCK='Ton organisation est validée : l’équipe Uzu vérifie tout changement de nom ou de type.'
CAP='<p class="cap m" style="margin:8px 0 %dpx">%s</p>'
@scr('org-owner-O1-A-edit-form')
def _(s): return edit(s,CAP%(0,LOCK+' Pour en demander un, ouvre le menu « … » de la page.'),ville=16)
@scr('org-owner-O1-B-edit-form')
def _(s): return edit(s,CAP%(12,LOCK)+'<div class="btn b44 to">Demander un changement</div>')
@scr('org-owner-O1-B-edit-form-waiting')
def _(s): return edit(s,CAP%(12,LOCK)+'<p class="cap m" style="text-align:center;margin-bottom:8px">Une demande est déjà en attente.</p><div class="btn b44 dis">Demander un changement</div>')
def o2(n,k,err=''):
  kinds=['Club','Éducateur','Pension','Autre professionnel']
  return note('Le nom et le type actuels restent affichés jusqu’à la réponse de l’équipe Uzu.')+sec('Ce que tu veux changer',field('Nouveau nom',n,hint='Aujourd’hui : Club canin du Sundgau<br>Entre 3 et 80 caractères.',err=err,mt=0)+'<div style="margin-top:16px"><div class="capS m" style="margin-bottom:8px">Nouveau type</div>'+choice(*[(x,x==k) for x in kinds])+'<div class="cap m" style="margin-top:8px">Aujourd’hui : Club</div></div>')
@scr('org-owner-O2-request')
def _(s): return s.add(s.body(o2('Amicale canine du Sundgau','Club')),s.bar('Demander un changement',form=True),s.dock([('pr','Envoyer la demande')]))
@scr('org-owner-O2-request-unchanged')
def _(s): return s.add(s.body(o2('Club canin du Sundgau','Club')),s.bar('Demander un changement',form=True),s.dock([('dis','Envoyer la demande')],note='Change le nom ou le type pour envoyer la demande.'))
SEND=[('pr','Envoyer la demande')]
@scr('org-owner-O2-request-both')
def _(s): return s.add(s.body(o2('Pension et école du Sundgau','Pension')),s.bar('Demander un changement',form=True),s.dock(SEND))
@scr('org-owner-O2-request-name-error')
def _(s): return s.add(s.body(o2('CS','Club',err='Entre 3 et 80 caractères.')),s.bar('Demander un changement',form=True),s.dock(SEND))
@scr('org-owner-O2-request-not-sent')
def _(s): return s.add(s.body(o2('Amicale canine du Sundgau','Club')),s.bar('Demander un changement',form=True),s.dock(SEND,note='Impossible de joindre le serveur. Vérifie ta connexion internet.',err=True))
W1=['Nouveau nom : Amicale canine du Sundgau','Demande envoyée hier à 18:42. Le nom actuel reste affiché jusqu’à la réponse de l’équipe Uzu.']
W2=['Nouveau nom : Pension et école du Sundgau<br>Nouveau type : Pension','Demande envoyée hier à 18:42. Le nom et le type actuels restent affichés jusqu’à la réponse de l’équipe Uzu.']
@scr('org-owner-O3-waiting')
def _(s): return page(s,ban=banner('warning',W1,title='Changement en attente',action='Annuler la demande'))
@scr('org-owner-O3-waiting-both')
def _(s): return page(s,ban=banner('warning',W2,title='Changement en attente',action='Annuler la demande'))
@scr('org-owner-O3-waiting-cancel')
def _(s): return SC['org-owner-O3-waiting'](s).add(alert('Annuler cette demande ?','Le nom reste « Club canin du Sundgau ». Tu pourras envoyer une autre demande.','Ne pas annuler','Annuler la demande',stack=True))
@scr('org-owner-O3-educator')
def _(s): return page(s,role='Éducateur',ban=banner('warning',W1,title='Changement en attente'))
def push(t,m): return f'<div style="position:absolute;left:8px;right:8px;top:54px;background:var(--sys);border-radius:26px;padding:14px;display:flex;gap:12px;align-items:center;box-shadow:0 12px 40px rgba(0,0,0,.22)"><div style="width:40px;height:40px;border-radius:10px;background:var(--infoSoft);display:flex;align-items:center;justify-content:center;flex:none">{mascot("neutral",34)}</div><div style="flex:1"><div style="display:flex;justify-content:space-between"><span style="font-weight:600;font-size:15px;line-height:20px">{t}</span><span class="cap m">maintenant</span></div><div style="font-size:15px;line-height:20px">{m}</div></div></div>'
@scr('org-owner-O4-accepted')
def _(s): return page(s,name='Amicale canine du Sundgau').add(push('Changement accepté','« Club canin du Sundgau » s’appelle maintenant « Amicale canine du Sundgau ».'))
R1='« Fédération » laisse croire que tu représentes les autres clubs du département. Garde un nom qui parle de ton club, par exemple avec ta commune.'
R2='Dis dans la description qui encadre les séances, et ajoute un numéro de téléphone.'
R3='Les photos montrent un autre club. Remplace-les par les tiennes.'
FIX='Corrige ta page dans « Modifier l’organisation », puis demande une nouvelle validation.'
AGAIN='Demander une nouvelle validation'
@scr('org-owner-O4-refused')
def _(s): return page(s,ban=banner('danger',['Nom demandé : Fédération canine du Haut-Rhin','Motif : '+R1],title='Changement refusé',action='Faire une autre demande'))
# ---------- notifications (drawn on a plain lock screen)
def lock(s,*n):
  c=''.join(f'<div style="position:relative;height:auto">{x}</div>' for x in n)
  return s.add(f'<div style="position:absolute;inset:0;background:var(--ph3)"></div><div style="position:absolute;left:0;right:0;top:84px;text-align:center;color:var(--info)"><div style="font-size:20px;line-height:26px;font-weight:600">mercredi 23 décembre</div><div style="font-size:88px;line-height:96px;font-weight:600">18:02</div></div><div class="col" style="position:absolute;left:8px;right:8px;top:250px;gap:8px">{c}</div>')
def card(t,m): return push(t,m).replace('position:absolute;left:8px;right:8px;top:54px;','').replace('align-items:center;box-shadow:0 12px 40px rgba(0,0,0,.22)','align-items:flex-start',1)
@scr('org-admin-A2-notifications')
def _(s): return lock(s,card('Changement demandé','Une organisation demande à changer de nom ou de type.'),card('Nouvelle organisation','Une organisation attend ta validation.'))
@scr('org-owner-O4-notifications-A')
def _(s): return lock(s,card('Changement refusé','« Club canin du Sundgau » garde son nom. Motif : '+R1),card('Organisation refusée','« Canidés en Sundgau » n’est pas validée. Motif : '+R2),card('Validation retirée','« Les Pattes du Rhin » n’est plus validée. Motif : '+R3))
@scr('org-owner-O4-notifications-B')
def _(s): return lock(s,card('Changement refusé','« Club canin du Sundgau » garde son nom. Ouvre la page pour lire le motif.'),card('Organisation refusée','« Canidés en Sundgau » n’est pas validée. Ouvre la page pour lire le motif.'),card('Validation retirée','« Les Pattes du Rhin » n’est plus validée. Ouvre la page pour lire le motif.'))
# ---------- O5
CAN=dict(name='Canidés en Sundgau',meta='Ferrette · 1 membre',desc='Club de passionnés, pour tous les chiens.')
PAT=dict(name='Les Pattes du Rhin',meta='Huningue · 21 membres',desc='Balades au bord du Rhin et initiation au canicross.')
REF=banner('danger',['Motif : '+R2,FIX],title='Organisation refusée',action=AGAIN)
@scr('org-owner-O5-refused')
def _(s): return page(s,**CAN,ban=REF)
@scr('org-owner-O5-refused-no-reason')
def _(s): return page(s,**CAN,ban=banner('danger',['Aucun motif n’a été enregistré.',FIX],title='Organisation refusée',action=AGAIN))
@scr('org-owner-O5-withdrawn')
def _(s): return page(s,**PAT,ban=banner('danger',['Motif : '+R3,FIX,'D’ici là, seuls tes membres voient la page et personne ne peut s’inscrire. Tes balades déjà prévues restent visibles, celles de chaque semaine s’arrêtent.'],title='Validation retirée',action=AGAIN))
@scr('org-owner-O5-withdrawn-educator')
def _(s): return page(s,**PAT,role='Éducateur',ban=banner('danger','Seuls les membres voient la page, et personne ne peut s’inscrire à ses balades.',title='Validation retirée'))
@scr('org-owner-O5-sent-again')
def _(s): return page(s,name='Canidés en Sundgau',meta='Ferrette · 1 membre',desc='Club de passionnés, pour tous les chiens. Séances encadrées par Julie Bernard, éducatrice diplômée.',ban=banner('warning','L’équipe Uzu examine de nouveau ta page. Pour l’instant, seuls ses membres la voient et elle ne peut pas encore proposer de balades.',title='En attente de validation'))
@scr('org-owner-O5-too-many')
def _(s):
  page(s,**CAN,ban=REF); top=banner('danger','Tu as déjà trois organisations en attente de validation. Attends qu’une soit traitée avant d’en demander une autre.')
  s.parts[0]=s.parts[0].replace('<div style="height:16px"></div>',f'<div style="height:16px"></div>{top}<div style="height:16px"></div>',1); return s
JOBS=[(n,'ios',False) for n in SC]+[(n,'ios',True) for n in ('org-admin-A2-waiting','org-admin-A5-change','org-owner-O3-waiting','org-owner-O5-refused')]+[(n,'android',False) for n in ('org-admin-A2-waiting','org-owner-O3-waiting')]
CH_='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
def shot(html,png,w,h,scale=2):
  subprocess.run([CH_,'--headless=new',f'--user-data-dir={OUT}/.chrome-profile','--hide-scrollbars','--allow-file-access-from-files',f'--force-device-scale-factor={scale}',f'--window-size={w},{h}',f'--screenshot={png}','file://'+html],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=90)
if __name__=='__main__':
  pat=sys.argv[1:] 
  for n,p,d in JOBS:
    f=f'{n}-{p}{"-dark" if d else ""}'
    if pat and not any(x in f for x in pat): continue
    s=S(p,d); SC[n](s); h=f'{OUT}/{f}.html'; open(h,'w').write(s.html()); shot(h,f'{OUT}/{f}.png',s.W,s.H); print(f)
