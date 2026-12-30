# Artistic definition of every person. Values are MakeHuman target weights.
SK='makehuman_system_assets/skins/'
B=lambda k,v:{f'cheek/l-{k}':v,f'cheek/r-{k}':v}
E=lambda k,v:{f'eyes/l-{k}':v,f'eyes/r-{k}':v}
R=dict(caucasian=.62,african=.14,asian=.24)
PEOPLE={
 'aditya':dict(tall=1.8,macro=dict(gender=1,age=.56,muscle=.66,weight=.47,proportions=.72,height=.60),race=R,
   skin=SK+'middleage_caucasian_male',tone=(.655,.54,.45),con=1.12,brow='eyebrow009',hair='short02',beard=.55,
   t={'head/head-rectangular':.45,'chin/chin-jaw-drop-incr':.10,'chin/chin-width-incr':.30,'chin/chin-prominent-incr':.25,'chin/chin-bones-incr':.35,'nose/nose-hump-incr':.30,'nose/nose-scale-vert-incr':.22,'nose/nose-width2-incr':.15,**B('cheek-bones-incr',.35),**B('cheek-inner-decr',.2),**E('eye-height2-decr',.18),**E('eye-eyefold-down',.25),'eyebrows/eyebrows-trans-down':.25,'forehead/forehead-temple-decr':.1,'mouth/mouth-scale-horiz-incr':.18,'mouth/mouth-upperlip-volume-decr':.2}),
 'nandita':dict(tall=1.69,macro=dict(gender=.0,age=.53,muscle=.58,weight=.45,proportions=.72,height=.60),race=R,
   skin='skins01/skins/cutoff3d_indian_female_skin',tone=(.86,.845,.83),con=.95,brow='eyebrow012',hair='bun',beard=0,
   t={'head/head-oval':.45,'nose/nose-scale-vert-incr':.12,'nose/nose-hump-incr':.12,'nose/nose-width1-decr':.15,'nose/nose-point-width-decr':.1,**B('cheek-bones-incr',.30),**E('eye-scale-incr',.22),**E('eye-corner2-up',.12),'chin/chin-width-decr':.3,'chin/chin-bones-decr':.25,**B('cheek-volume-incr',.12),'mouth/mouth-lowerlip-volume-incr':.32,'mouth/mouth-upperlip-volume-incr':.22,'mouth/mouth-scale-horiz-incr':.06}),
 'rohan':dict(tall=1.79,macro=dict(gender=1,age=.47,muscle=.56,weight=.40,proportions=.68,height=.66),race=dict(caucasian=.56,african=.2,asian=.24),
   skin=SK+'young_caucasian_male',tone=(.56,.45,.37),con=1.05,brow='eyebrow009',hair='short04',beard=.34,
   t={'head/head-oval':.4,'head/head-fat-decr':.25,'chin/chin-triangle':.25,'chin/chin-prominent-incr':.15,'chin/chin-height-incr':.1,'nose/nose-width3-incr':.25,'nose/nose-point-up':.18,'nose/nose-scale-vert-decr':.08,**B('cheek-volume-decr',.25),'mouth/mouth-lowerlip-volume-incr':.05,'chin/chin-bones-incr':.35,'eyebrows/eyebrows-trans-down':.2,**E('eye-height2-decr',.12),'neck/neck-scale-horiz-incr':.1}),
 'vikram':dict(tall=1.77,macro=dict(gender=1,age=.72,muscle=.70,weight=.60,proportions=.50,height=.50),race=dict(caucasian=.52,african=.1,asian=.38),
   skin=SK+'middleage_asian_male',tone=(.56,.445,.36),con=1.35,brow='eyebrow011',hair='short04',beard=.35,moustache=1,grey=.3,
   t={'head/head-square':.45,'head/head-age-incr':.35,'chin/chin-width-incr':.4,'chin/chin-jaw-drop-incr':.25,'nose/nose-width3-incr':.35,'nose/nose-hump-incr':.35,'nose/nose-volume-incr':.25,'nose/nose-width2-incr':.25,**B('cheek-bones-incr',.45),**B('cheek-volume-decr',.2),**E('eye-bag-incr',.45),**E('eye-eyefold-down',.45),**E('eye-height2-decr',.25),'eyebrows/eyebrows-trans-down':.3,'mouth/mouth-laugh-lines-in':.5,'neck/neck-scale-horiz-incr':.35,'mouth/mouth-upperlip-volume-decr':.35}),
 'sentry':dict(tall=1.84,macro=dict(gender=1,age=.50,muscle=.66,weight=.52,proportions=.62,height=.68),race=dict(caucasian=.74,african=.1,asian=.16),
   skin=SK+'young_caucasian_male',tone=(.70,.56,.46),con=1.1,brow='eyebrow009',hair=None,beard=1,fullbeard=1,
   t={'head/head-oval':.3,'nose/nose-scale-vert-incr':.3,'nose/nose-hump-incr':.4,**B('cheek-bones-incr',.2),'chin/chin-prominent-incr':.2}),
 'elder':dict(tall=1.66,macro=dict(gender=1,age=.90,muscle=.42,weight=.44,proportions=.42,height=.42),race=dict(caucasian=.5,african=.06,asian=.44),
   skin=SK+'old_asian_male',tone=(.72,.60,.50),con=1.25,brow='eyebrow011',hair='short04',beard=.4,moustache=1,grey=.85,
   t={'head/head-age-incr':.7,'head/head-fat-decr':.35,'nose/nose-volume-incr':.3,'nose/nose-point-down':.25,'nose/nose-hump-incr':.3,**B('cheek-volume-decr',.45),**B('cheek-bones-incr',.4),**E('eye-bag-incr',.6),**E('eye-eyefold-down',.6),'mouth/mouth-laugh-lines-in':.7,'neck/neck-double-incr':.2}),
 'signaller':dict(tall=1.70,macro=dict(gender=1,age=.40,muscle=.52,weight=.44,proportions=.6,height=.46),race=dict(caucasian=.2,african=.04,asian=.76),
   skin=SK+'young_asian_male',tone=(.70,.56,.45),con=1.08,brow='eyebrow009',hair='short04',beard=.08,
   t={'head/head-round':.35,'head/head-oval':.2,**B('cheek-bones-incr',.4),**B('cheek-volume-incr',.25),**E('eye-eyefold-down',.2),**E('eye-height2-decr',.15),'nose/nose-width3-incr':.2,'nose/nose-hump-decr':.2,'nose/nose-scale-vert-decr':.06,'chin/chin-width-incr':.12,'mouth/mouth-lowerlip-volume-incr':.12}),
 # Mission 02
 'dar':dict(tall=1.76,kit='worn',macro=dict(gender=1,age=.64,muscle=.60,weight=.44,proportions=.55,height=.55),race=dict(caucasian=.82,african=.04,asian=.14),
   skin=SK+'middleage_caucasian_male',tone=(.72,.585,.49),con=1.22,brow='eyebrow009',hair='short04',beard=.9,moustache=1,grey=.22,
   t={'head/head-oval':.35,'head/head-fat-decr':.3,'nose/nose-scale-vert-incr':.28,'nose/nose-hump-incr':.45,'nose/nose-width1-decr':.1,**B('cheek-bones-incr',.45),**B('cheek-volume-decr',.4),**E('eye-bag-incr',.5),**E('eye-eyefold-down',.4),**E('eye-height2-decr',.2),'chin/chin-height-incr':.15,'mouth/mouth-laugh-lines-in':.4,'mouth/mouth-upperlip-volume-decr':.25,'forehead/forehead-temple-decr':.2}),
 'karan':dict(tall=1.68,kit='patient',macro=dict(gender=1,age=.46,muscle=.62,weight=.46,proportions=.56,height=.44),race=dict(caucasian=.32,african=.04,asian=.64),
   skin=SK+'young_asian_male',tone=(.64,.51,.42),con=1.12,brow='eyebrow009',hair='short02',beard=.22,
   t={'head/head-square':.35,'head/head-oval':.1,**B('cheek-bones-incr',.3),**B('cheek-volume-decr',.15),**E('eye-eyefold-down',.3),**E('eye-bag-incr',.3),'nose/nose-width3-incr':.3,'nose/nose-volume-incr':.15,'nose/nose-point-down':.1,'chin/chin-width-incr':.25,'chin/chin-prominent-incr':.12,'mouth/mouth-scale-horiz-incr':.12}),
 'pema':dict(tall=1.60,kit='villager',macro=dict(gender=.0,age=.66,muscle=.52,weight=.54,proportions=.55,height=.42),race=dict(caucasian=.18,african=.03,asian=.79),
   skin=SK+'middleage_asian_female',tone=(.66,.535,.445),con=1.1,brow='eyebrow012',hair='bun',beard=0,
   t={'head/head-round':.45,**B('cheek-bones-incr',.45),**B('cheek-volume-incr',.2),**E('eye-eyefold-down',.3),**E('eye-bag-incr',.2),'nose/nose-width3-incr':.2,'nose/nose-hump-decr':.15,'nose/nose-scale-vert-decr':.05,'chin/chin-width-incr':.1,'mouth/mouth-laugh-lines-in':.35,'mouth/mouth-lowerlip-volume-incr':.1}),
 'gonbo':dict(tall=1.71,kit='villager',macro=dict(gender=1,age=.78,muscle=.55,weight=.42,proportions=.45,height=.47),race=dict(caucasian=.26,african=.05,asian=.69),
   skin=SK+'middleage_asian_male',tone=(.50,.385,.30),con=1.35,brow='eyebrow011',hair='short04',beard=.25,moustache=1,grey=.45,
   t={'head/head-rectangular':.4,'head/head-age-incr':.45,'head/head-fat-decr':.3,**B('cheek-bones-incr',.55),**B('cheek-volume-decr',.35),**E('eye-bag-incr',.4),**E('eye-eyefold-down',.55),**E('eye-height2-decr',.3),'nose/nose-hump-incr':.15,'nose/nose-width3-incr':.3,'chin/chin-prominent-incr':.2,'mouth/mouth-laugh-lines-in':.6,'mouth/mouth-scale-horiz-incr':.15}),
}
HAIR={'bun':'hair01/hair/rehmanpolanski_hair_bun_brown/*.mhclo'}
