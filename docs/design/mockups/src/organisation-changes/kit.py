# Shared pieces of the Uzu mock-ups. Values: mobile/src/theme/tokens.ts and the charter.
import glob, os, re, sys
# The mobile folder of a checkout with its dependencies installed: assets and the title font are read from it.
R=os.environ.get('UZU_MOBILE') or os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../../../../mobile'))
BR=R+'/node_modules/@expo-google-fonts/bricolage-grotesque/800ExtraBold/BricolageGrotesque_800ExtraBold.ttf'
# Folder that holds Roboto-Regular.ttf, Roboto-Medium.ttf and Roboto-Bold.ttf: needed for the Android screens only.
RB=os.path.join(os.environ.get('UZU_ROBOTO',''),'')
RBOLD=RB+'Roboto-Bold.ttf'
LIGHT=dict(barFill='#FBF6ECE6',background='#FBF6EC',surface='#FFFDF9',surfaceMuted='#F3EADC',border='#E3D3BC',text='#1F1A17',textMuted='#62564A',primary='#9C5626',onPrimary='#FFFFFF',primarySoft='#F5E8D7',pro='#1F1A17',onPro='#FBF6EC',danger='#A8322A',onDanger='#FFFFFF',dangerSoft='#F8E0D9',success='#4A6326',successSoft='#E4ECD3',warning='#7A4F00',warningSoft='#F6E3B8',info='#5C3A1C',infoSoft='#E9C9A0',capsuleFill='#FBF6ECB8',capsuleEdge='#FFFFFFB3',createEdge='#FFFFFF59',tabInactive='#1F1A17',tabPillIos='#9C562624',tabPillAndroid='#E9C9A0',tabActiveAndroid='#1F1A17',compactBarEdge='#1F1A1714',chipSel='#1F1A17',onChipSel='#FBF6EC',
 shCard='0 1px 2px rgba(31,26,23,.06),0 6px 16px rgba(31,26,23,.05)',shCapsule='0 8px 24px rgba(31,26,23,.14)',shCapsuleO='0 6px 18px rgba(31,26,23,.16)',shCreate='0 8px 24px rgba(156,86,38,.32)',shDock='0 -8px 24px rgba(31,26,23,.10)',shDockO='0 -2px 12px rgba(31,26,23,.08)',shBar='0 8px 24px rgba(31,26,23,.08)',
 ground='#F1EADB',park='#DCE5C8',road='#FFFDF9',casing='#E3D3BC',pinEdge='#FFFFFF',ph1='#E9D9BF',ph2='#E9C9A0',ph3='#DFC09A',phPaw='#5C3A1C66',sys='#FBF9F5',sysSep='#1F1A1722',sysBtn='#1F1A1714',sysRed='#D70015')
DARK=dict(LIGHT,barFill='#2A2420B8',sys='#332C27',sysSep='#F6EEE22E',sysBtn='#F6EEE21F',sysRed='#FF6961',background='#1E1A17',surface='#2A2420',surfaceMuted='#362F29',border='#4D4239',text='#F6EEE2',textMuted='#BFAE9A',primary='#E0A06C',onPrimary='#24140A',primarySoft='#453222',pro='#F3EADB',onPro='#1F1A17',danger='#F2B3A8',onDanger='#5A1610',dangerSoft='#542922',success='#B5CC8A',successSoft='#333D25',warning='#EEC36E',warningSoft='#493A1E',info='#E9C9A0',infoSoft='#46382B',capsuleFill='#2A2420A8',capsuleEdge='#FFFFFF24',createEdge='#FFFFFF24',tabInactive='#BFAE9A',tabPillIos='#453222',tabPillAndroid='#453222',tabActiveAndroid='#E0A06C',compactBarEdge='#FFFFFF24',chipSel='#F3EADB',onChipSel='#1F1A17',
 shCard='none',shCapsule='0 8px 24px rgba(0,0,0,.45)',shCapsuleO='0 6px 18px rgba(0,0,0,.5)',shCreate='0 8px 24px rgba(0,0,0,.45)',shDock='0 -8px 24px rgba(0,0,0,.45)',shDockO='0 -6px 18px rgba(0,0,0,.5)',shBar='0 8px 24px rgba(0,0,0,.45)',ground='#272B25',park='#2B3828',road='#525949',casing='#343930',pinEdge='#1E1A17',ph1='#6B5843',ph2='#7A6148',ph3='#5E4C3A',phPaw='#F6EEE255')
G={ # 24 grid, stroke 1.8
'tabMap':'<path d="M9 4.5 3.5 6.5v13l5.5-2 6 2 5.5-2v-13l-5.5 2-6-2z"/><path d="M9 4.5v13M15 6.5v13"/>',
'tabFeed':'<rect x="4" y="3.5" width="16" height="17" rx="3.5"/><path d="M8 8.5h8M8 12.5h8M8 16.5h5"/>',
'tabInbox':'<path d="M20 11.5a8 8 0 0 1-11.7 7.1L4 19.8l1.2-4A8 8 0 1 1 20 11.5z"/>',
'tabProfile':'<path d="M12 4.5a4 4 0 1 0 0 8 4 4 0 0 0 0-8z"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/>',
'search':'<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>','plus':'<path d="M12 5v14M5 12h14"/>',
'check':'<path d="M5 12.5 10 17.5 19 7" stroke-width="2.4"/>','chev':'<path d="M9 5.5l6.5 6.5L9 18.5" stroke-width="2"/>',
'back':'<path d="M15 4.5 7.5 12l7.5 7.5" stroke-width="2.2"/>','arrow':'<path d="M20 12H4.5M11 5.5 4.5 12l6.5 6.5" stroke-width="2"/>','close':'<path d="M5.5 5.5l13 13M18.5 5.5l-13 13" stroke-width="2"/>',
'more':'<g fill="currentColor" stroke="none"><circle cx="5.5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="18.5" cy="12" r="1.7"/></g>',
'moreV':'<g fill="currentColor" stroke="none"><circle cx="12" cy="5.5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="18.5" r="1.8"/></g>',
'warning':'<path d="M12 4 2.8 19.5h18.4L12 4z"/><path d="M12 10v4.5M12 17v.1" stroke-width="2"/>','info':'<circle cx="12" cy="12" r="8.7"/><path d="M12 11v5.2M12 7.8v.1" stroke-width="2"/>',
'clock':'<circle cx="12" cy="12" r="8.5"/><path d="M12 7.2V12l3.2 2"/>',
'building':'<rect x="5" y="3.5" width="10" height="17" rx="1.5"/><path d="M15 9.5h3.5a1 1 0 0 1 1 1v10M3 20.5h18M8.5 8h3M8.5 12h3M8.5 16h3"/>',
'school':'<path d="M2.5 9.5 12 5l9.5 4.5L12 14zM6.5 12v4.5c0 1.4 2.5 2.5 5.5 2.5s5.5-1.1 5.5-2.5V12M21.5 9.5v5"/>',
'paw':'<g fill="currentColor" stroke="none"><ellipse cx="6" cy="10" rx="2" ry="2.6"/><ellipse cx="10" cy="6" rx="2" ry="2.7"/><ellipse cx="14" cy="6" rx="2" ry="2.7"/><ellipse cx="18" cy="10" rx="2" ry="2.6"/><path d="M12 11c-3 0-5.5 3-5.5 5.6 0 1.6 1.2 2.4 2.6 2.4 1.1 0 1.9-.5 2.9-.5s1.8.5 2.9.5c1.4 0 2.6-.8 2.6-2.4C17.5 14 15 11 12 11z"/></g>',
}
def ic(n,s=24,c='text'): return f'<svg class="ic" width="{s}" height="{s}" viewBox="0 0 24 24" style="color:var(--{c})">{G[n]}</svg>'
def mascot(n,s): return f'<div style="width:{s}px;height:{s}px">'+re.sub(r'<svg ',f'<svg width="{s}" height="{s}" ',re.sub(r'<!--.*?-->','',open(f'{R}/assets/brand/mascot-{n}.svg').read(),flags=re.S),count=1)+'</div>'
CSS='''
@font-face{font-family:Brico;font-weight:800;src:url("file://%s")}
@font-face{font-family:Rob;font-weight:400;src:url("file://%sRoboto-Regular.ttf")}
@font-face{font-family:Rob;font-weight:500;src:url("file://%sRoboto-Medium.ttf")}
@font-face{font-family:Rob;font-weight:700;src:url("file://%s")}
*{box-sizing:border-box;margin:0;padding:0}
html,body{overflow:hidden}
body{background:var(--background);color:var(--text);font:400 16px/22px -apple-system,"SF Pro Text",system-ui,sans-serif;-webkit-font-smoothing:antialiased}
body.android{font-family:Rob,sans-serif}
#s{position:relative;overflow:hidden;background:var(--background)}
.ic{display:block;flex:none;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.d{font-family:Brico;font-weight:800;letter-spacing:-.02em}
.title{font:800 28px/34px Brico;letter-spacing:-.02em}
.h{font-weight:700;font-size:22px;line-height:28px}
.sub{font-weight:600;font-size:17px;line-height:24px}
.label{font-weight:600;font-size:15px;line-height:20px}
.cap{font-size:13px;line-height:18px}.capS{font-size:13px;line-height:18px;font-weight:600}
.m{color:var(--textMuted)}
.col{display:flex;flex-direction:column}.row{display:flex;flex-direction:row;align-items:center}
.body{position:absolute;left:0;right:0;padding:0 16px}
.sec{margin-top:24px}.sec>.h{margin-bottom:12px;display:flex;justify-content:space-between;align-items:baseline}
.card{background:var(--surface);border-radius:20px;box-shadow:var(--shCard)}
.grp{overflow:hidden}
.lr{position:relative;display:flex;align-items:center;gap:12px;padding:8px 16px;min-height:56px}
.lr.lg{min-height:68px}
.lr+.lr:before{content:"";position:absolute;top:0;right:0;left:var(--in,16px);height:1px;background:var(--border);opacity:.75}
.lr .t{flex:1;min-width:0}
.cl2{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.bd{display:inline-flex;align-items:center;gap:4px;height:24px;border-radius:99px;padding:0 8px;font-size:13px;font-weight:600;line-height:18px;white-space:nowrap}
.android .mh,.ios .mv{display:none}
.bds{display:flex;flex-wrap:wrap;gap:4px}
.btn{display:flex;align-items:center;justify-content:center;gap:8px;border-radius:99px;font-weight:600;white-space:nowrap}
.b44{height:44px;font-size:15px;padding:0 18px}.b52{height:52px;font-size:17px;padding:0 20px}
.pr{background:var(--primary);color:var(--onPrimary)}.to{background:var(--primarySoft);color:var(--primary)}.ds{background:var(--dangerSoft);color:var(--danger)}.dis{background:var(--surfaceMuted);color:var(--textMuted)}.ob{background:var(--surface);color:var(--primary);border:1.5px solid var(--bt)}
.av{width:44px;height:44px;border-radius:50%%;background:var(--infoSoft);color:var(--info);display:flex;align-items:center;justify-content:center;font-weight:700;font-size:15px;flex:none}
body.light .av{color:var(--text)}
.ban{display:flex;gap:8px;border-radius:12px;padding:12px}
.ban>.c{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px}
.chips{display:flex;gap:8px;overflow:hidden;margin-right:-16px;-webkit-mask-image:linear-gradient(90deg,#000 calc(100%% - 56px),transparent)}
.chip{height:36px;border-radius:99px;background:var(--surfaceMuted);display:flex;align-items:center;gap:6px;padding:0 16px;font-weight:600;font-size:15px;white-space:nowrap;flex:none}
.chip.on{background:var(--chipSel);color:var(--onChipSel)}
.cnt{min-width:20px;height:20px;border-radius:99px;background:var(--primary);color:var(--onPrimary);font-size:13px;font-weight:600;line-height:20px;text-align:center;padding:0 5px}
.fg{display:flex;flex-wrap:wrap;gap:8px}
.fc{flex:1 1 48%%;background:var(--surfaceMuted);border-radius:12px;padding:12px;min-width:0;overflow-wrap:break-word}
.fc.new{background:var(--infoSoft)}.fc.new .m{color:var(--info)}
.fl{display:flex;justify-content:space-between;margin-bottom:4px}
.fd{min-height:52px;border:1.5px solid var(--border);border-radius:12px;background:var(--surface);padding:13.5px 14px;font-size:16px;line-height:22px}
.fh{margin-top:4px}
.scrim{position:absolute;inset:0;background:rgba(0,0,0,.32)}
.alert{position:absolute;left:50%%;top:50%%;transform:translate(-50%%,-50%%);width:310px;background:var(--sys);border-radius:32px;padding:22px 16px 16px;box-shadow:0 16px 48px rgba(0,0,0,.25)}
.alert .b{flex:1;height:48px;border-radius:99px;background:var(--sysBtn);display:flex;align-items:center;justify-content:center;font-size:16px;font-weight:500;text-align:center;line-height:18px}
.alert .stk .b{flex:none;height:48px}
.menu{position:absolute;background:var(--sys);border-radius:24px;padding:8px 0;box-shadow:0 12px 40px rgba(0,0,0,.22);backdrop-filter:blur(20px)}
.menu div{padding:11px 20px;font-size:17px;line-height:22px}
'''%(BR,RB,RB,RBOLD)
class S:
  def __init__(s,plat='ios',dark=False):
    if plat!='ios' and not all(os.path.isfile(f'{RB}Roboto-{w}.ttf') for w in ('Regular','Medium','Bold')): sys.exit('Android screens need UZU_ROBOTO=/absolute/path/to/a/folder with Roboto-Regular.ttf, Roboto-Medium.ttf and Roboto-Bold.ttf.')
    s.ios=plat=='ios'; s.dark=dark; s.W,s.H=(390,844) if s.ios else (412,915); s.top=102 if s.ios else 105; s.parts=[]
  def add(s,*h): s.parts+=h; return s
  def status(s,c='background'):
    if s.ios: return ''
    return f'<div style="position:absolute;top:0;left:0;right:0;height:40px;background:var(--{c})"><div style="position:absolute;left:16px;top:10px;font-weight:500;font-size:14px;line-height:20px">18:02</div><div style="position:absolute;left:200px;top:14px;width:12px;height:12px;border-radius:9px;background:var(--text)"></div><svg style="position:absolute;left:336px;top:13px" width="58" height="14" fill="var(--text)"><path d="M0.5 4.2a11 11 0 0 1 15 0L8 13z"/><path d="M36 0.5V13H23.5z"/><rect x="48.5" y="1.8" width="7" height="11.5" rx="1.4"/><rect x="50.4" y="0.4" width="3.2" height="2" rx=".6"/></svg></div>'
  def bar(s,title,form=False,more=False):
    if s.ios:
      left=f'<div style="position:absolute;left:16px;top:67px;font-size:17px;line-height:22px;color:var(--primary)">Annuler</div>' if form else f'<div style="position:absolute;left:17px;top:66px">{ic("back",24,"primary")}</div>'
      return f'<div style="position:absolute;top:0;left:0;right:0;height:102px;background:var(--barFill);backdrop-filter:blur(20px);border-bottom:1px solid var(--compactBarEdge);box-shadow:var(--shBar)">{left}<div style="position:absolute;left:86px;right:86px;top:67px;text-align:center;font-weight:600;font-size:16px;line-height:22px;white-space:nowrap">{title}</div></div>'
    edge='' if form else 'border-bottom:1px solid var(--border);'
    bg='background' if form or not s.dark else 'surface'
    return f'<div style="position:absolute;top:0;left:0;right:0;height:105px;background:var(--{bg});{edge}"><div style="position:absolute;left:16px;top:60px">{ic("close" if form else "arrow",24)}</div><div style="position:absolute;left:60px;top:58px;font-weight:500;font-size:20px;line-height:28px">{title}</div></div>'+s.status(bg)
  def body(s,html,top=None,scroll=0):
    t=(s.top+16 if top is None else top)-scroll
    return f'<div class="body" style="top:{t}px">{html}</div>'
  def dock(s,btns,note='',err=False):
    n=f'<div class="cap" style="text-align:center;margin-bottom:8px;color:var(--{"danger" if err else "textMuted"})">{note}</div>' if note else ''
    b=''.join(f'<div class="btn b52 {k}" style="flex:1">{t}</div>' for k,t in btns)
    if s.ios: st='border-radius:24px 24px 0 0;border:1px solid var(--capsuleEdge);border-bottom:0;padding:12px 16px 33px;background:var(--barFill);backdrop-filter:blur(20px);box-shadow:var(--shDock)'
    else: st='border-top:1px solid var(--border);padding:16px 16px 40px;background:var(--surface);box-shadow:var(--shDockO)'
    return f'<div style="position:absolute;left:0;right:0;bottom:0;{st}">{n}<div style="display:flex;gap:12px">{b}</div></div>'
  def grab(s): return '' if s.ios else '<div style="position:absolute;left:152px;bottom:10px;width:108px;height:4px;border-radius:9px;background:var(--text);opacity:.6"></div>'
  def tabs(s):
    w=292 if s.ios else 314; y=s.H-34 if s.ios else s.H-36
    act='primary' if s.ios else 'tabActiveAndroid'; pill='tabPillIos' if s.ios else 'tabPillAndroid'
    t=''
    for g,l in (('tabMap','Carte'),('tabFeed','Fil'),('tabInbox','Discussions'),('tabProfile','Profil')):
      on=l=='Profil'; c=act if on else 'tabInactive'
      cb='<div style="position:absolute;left:50%;margin-left:6px;top:4px;height:18px;min-width:18px;border-radius:9px;background:var(--danger);color:var(--onDanger);font-size:11px;font-weight:700;line-height:18px;text-align:center;box-shadow:0 0 0 2px var(--background)">6</div>' if l=='Discussions' else ''
      t+=f'<div style="position:relative;flex:1;height:54px;border-radius:27px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;{"background:var(--"+pill+");" if on else ""}color:var(--{c})">{ic(g,24,c)}{cb}<div style="font-size:{10 if s.ios else 11}px;line-height:12px;font-weight:600">{l}</div></div>'
    st='background:var(--capsuleFill);backdrop-filter:blur(20px);border:1px solid var(--capsuleEdge);box-shadow:var(--shCapsule)' if s.ios else 'background:var(--surface);border:1px solid var(--border);box-shadow:var(--shCapsuleO)'
    return f'<div style="position:absolute;left:16px;top:{y-64}px;width:{w}px;height:64px;border-radius:32px;padding:4px;display:flex;{st}">{t}</div><div style="position:absolute;right:16px;top:{y-60}px;width:56px;height:56px;border-radius:50%;background:var(--primary);border:1px solid var(--createEdge);box-shadow:var(--shCreate);display:flex;align-items:center;justify-content:center">{ic("plus",24,"onPrimary")}</div>'
  def html(s):
    v=';'.join(f'--{k}:{x}' for k,x in (DARK if s.dark else LIGHT).items())
    body=re.sub(r' ([»?!;:])(?=[^{}]*?(?:<|$))','\u00a0\\1',"".join(s.parts).replace('« ','«\u00a0'))
    return f'<!DOCTYPE html><html lang="fr"><meta charset="utf-8"><style>:root{{{v}}}{CSS}</style><body class="{"ios" if s.ios else "android"} {"dark" if s.dark else "light"}"><div id="s" style="width:{s.W}px;height:{s.H}px">{body}{s.grab()}</div></body></html>'
TONE=dict(neutral=('surfaceMuted','textMuted'),info=('infoSoft','info'),primary=('primarySoft','primary'),success=('successSoft','success'),warning=('warningSoft','warning'),danger=('dangerSoft','danger'))
def badge(t,tone='neutral',icon=None):
  b,c=TONE[tone]; return f'<span class="bd" style="background:var(--{b});color:var(--{c})">{ic(icon,16,c) if icon else ""}{t}</span>'
def badges(*b): return '<div class="bds" style="margin-top:4px">'+''.join(b)+'</div>'
def sec(t,html,fig='',first=False): return f'<div class="{"" if first else "sec"}"><div class="h" style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:12px"><span>{t}</span>{f"<span class=label style=color:var(--textMuted)>{fig}</span>" if fig else ""}</div>{html}</div>'
def lrow(title,sub='',below='',icon=None,av=None,chev=True,value='',danger=False,two=False,lg=False):
  lead=ic(icon,24,'primary') if icon else (f'<div class="av">{av}</div>' if av else '')
  inn=52 if icon else 72 if av else 16
  return f'<div class="lr {"lg" if av or lg else ""}" style="--in:{inn}px">{lead}<div class="t"><div class="sub {"cl2" if two else ""}" style="{"color:var(--danger)" if danger else ""}">{title}</div>{f"<div class=\"cap m\">{sub}</div>" if sub else ""}{below}</div>{f"<div class=m style=font-size:15px;line-height:20px>{value}</div>" if value else ""}{ic("chev",16,"textMuted") if chev else ""}</div>'
def group(*r): return '<div class="card grp">'+''.join(r)+'</div>'
def banner(tone,msg,title='',action='',mt=0):
  b,c=TONE[tone]; ico='info' if tone=='info' else 'warning'
  if isinstance(msg,(list,tuple)): msg=''.join(f'<div style="margin-top:{8 if i else 0}px">{x}</div>' for i,x in enumerate(msg))
  a=f'<div class="btn b44 ob" style="margin-top:8px;--bt:var(--{c})">{action}</div>' if action else ''
  m=f'<div style="{"" if title else "font-weight:600;font-size:15px;line-height:20px"}">{msg}</div>'
  return f'<div class="ban" style="background:var(--{b});color:var(--{c});margin-top:{mt}px"><div style="padding-top:{2 if title else 0}px">{ic(ico,20,c)}</div><div class="c">{f"<div class=sub>{title}</div>" if title else ""}{m}{a}</div></div>'
def facts(*f): return '<div class="fg">'+''.join(f'<div class="fc {k}" style="{"flex-basis:100%" if w else ""}"><div class="cap m">{l}</div><div class="label">{v}</div></div>' for l,v,k,w in f)+'</div>'
def field(l,v,hint='',err='',opt=False,lines=1,ph=False,mt=12):
  st=f'min-height:{30+22*lines}px;'+('border-color:var(--danger);' if err else '')
  h=f'<div class="cap fh" style="color:var(--{"danger" if err else "textMuted"})">{err or hint}</div>' if (err or hint) else ''
  return f'<div style="margin-top:{mt}px"><div class="fl"><span class="capS m">{l}</span>{"<span class=\"cap m\">Facultatif</span>" if opt else ""}</div><div class="fd {"m" if ph else ""}" style="{st}">{v}</div>{h}</div>'
def chips(*c): return '<div class="chips">'+''.join(f'<div class="chip {"on" if o else ""}" {"style=padding-right:12px" if n else ""}>{t}{f"<span class=cnt>{n}</span>" if n else ""}</div>' for t,o,n in c)+'</div>'
def choice(*c): return '<div style="display:flex;flex-wrap:wrap;gap:8px">'+''.join(f'<div class="chip {"on" if o else ""}" style="padding:0 14px;font-size:14px">{ic("check",16,"onChipSel") if o else ""}{t}</div>' for t,o in c)+'</div>'
def photos(n=3,W=390):
  c=['ph1','ph2','ph3']; w=W/n
  return f'<div style="display:flex;gap:1px;margin:0 -16px;height:{w:.0f}px">'+''.join(f'<div style="flex:1;background:var(--{c[i%3]});display:flex;align-items:center;justify-content:center;color:var(--phPaw)"><svg width="44" height="44" viewBox="0 0 24 24" style="color:var(--phPaw)">{G["paw"]}</svg></div>' for i in range(n))+'</div>'
def mapc(h,g,pin='#5C3A1C'):
  return f'<div style="height:{h}px;border-radius:12px;overflow:hidden;position:relative;background:var(--ground)"><svg width="100%" height="100%" viewBox="0 0 326 240" preserveAspectRatio="xMidYMid slice" style="position:absolute"><path d="M0 0h326v28C250 60 190 10 110 34 60 48 30 40 0 44z" fill="var(--park)"/><path d="M210 240c20-50 70-60 116-50v50z" fill="var(--park)"/><g fill="none" stroke-linecap="round"><path d="M-5 128C70 110 120 160 180 130S290 100 331 116" stroke="var(--casing)" stroke-width="13"/><path d="M163 -5V245" stroke="var(--casing)" stroke-width="9"/><path d="M-5 128C70 110 120 160 180 130S290 100 331 116" stroke="var(--road)" stroke-width="10"/><path d="M163 -5V245" stroke="var(--road)" stroke-width="6"/><path d="M40 245C90 190 150 160 200 90S250 20 255 -5" stroke="var(--road)" stroke-width="4"/></g></svg><div style="position:absolute;left:50%;top:50%;width:36px;height:36px;margin:-18px;border-radius:50%;border:2px solid var(--pinEdge);background:{pin};display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(31,26,23,.25)"><svg class="ic" width="18" height="18" viewBox="0 0 24 24" style="color:#fff;stroke-width:2">{G[g]}</svg></div></div>'
def menu(items,top,right=16,w=262): return f'<div class="menu" style="top:{top}px;right:{right}px;width:{w}px">'+''.join(f'<div style="{"color:var(--sysRed);border-top:1px solid var(--sysSep)" if r else ""}">{t}</div>' for t,r in items)+'</div>'
def alert(t,m,no,yes,stack=False):
  y=f'<div class="b" style="color:var(--sysRed);font-weight:600">{yes}</div>'; n=f'<div class="b">{no}</div>'
  bs=f'<div class="col stk" style="gap:8px">{y}{n}</div>' if stack else f'<div style="display:flex;gap:8px">{n}{y}</div>'
  return f'<div class="scrim"></div><div class="alert"><div style="font-weight:600;font-size:17px;line-height:22px;padding:0 8px">{t}</div><div style="font-size:15px;line-height:20px;padding:6px 8px 18px;color:var(--textMuted)">{m}</div>{bs}</div>'
def disc(): return f'<div style="width:36px;height:36px;border-radius:50%;background:var(--surfaceMuted);display:flex;align-items:center;justify-content:center;flex:none;margin:4px"><span class="mh">{ic("more",20)}</span><span class="mv">{ic("moreV",20)}</span></div>'
