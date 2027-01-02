"""cast.py : who is there, what they wear, hold and do. Times of the motions in images of 1/30 s."""
import numpy as np
SMILE={'AK_44_MouthSmileLeft':.65,'AK_45_MouthSmileRight':.65,'AK_19_EyeSquintLeft':.35,'AK_20_EyeSquintRight':.35}
SHOUT={'AK_25_JawOpen':.55,'AK_44_MouthSmileLeft':.6,'AK_45_MouthSmileRight':.6,'AK_19_EyeSquintLeft':.35,'AK_20_EyeSquintRight':.35}
GLAD={'AK_25_JawOpen':.22,'AK_44_MouthSmileLeft':.8,'AK_45_MouthSmileRight':.8,'AK_19_EyeSquintLeft':.45,'AK_20_EyeSquintRight':.45}
M,F,C='Sports_Male_01','Sports_Female_01','Male_Child_01'
U=('m_umbrella_idle_01',400,'L'); BAG=('m_hold_bag_idle',400,'R')
def shake(axis,deg,times,lift=None):
    """a turn that goes back and forth, over a lift. axis: in space"""
    a=np.array(axis,float); a/=np.linalg.norm(a); l=np.zeros(3) if lift is None else np.radians(np.array(lift,float)); return lambda t: l+a*np.radians(deg)*np.sin(2*np.pi*times*t)
idle_m=('m_idle_neutral_05',0,0,90,180); idle_f=('f_idle_neutral_03',0,0,90,180); wait_m=('m_idle_waiting_01',0,0,110,180); wait_f=('f_idle_waiting_01',0,0,110,180)
# loops: motion, from, to, least and most images; then what is added: {bone: turn(t)}; then where the hands stay, {side: (place, way of the fingers, way out of the palm)},
# in metres from the snow under the hips, x to their left and z in front
# the two handles behind the camera of an operator (scripts/finish/cabins.py, film_head): he stands a metre behind what it turns on
BARS={s:((k*.245,1.085,.52),(-k*.28,-.18,1.),(-k*.62,-.78,-.05)) for s,k in (('L',1),('R',-1))}
CROWD={
 'bell':  dict(body=M,jacket_=dict(hem=.855),head='Male_Adult_13',dress=('m_umbrella_idle_01',430),look='shell',hat_=dict(pompom=.031),face=GLAD,grips=dict(L=U),props=['bell'],calm=('m_umbrella_idle_01',0,0,90,180),cheer=('m_umbrella_idle_01',300,560,60,62,{'L UpperArm':shake((1,0,0),7,8,lift=(-38,0,14)),'L Forearm':shake((1,0,.3),17,8,lift=(-22,0,0))}),fat=.05),
 'clap':  dict(body=F,head='Female_Adult_12',dress=('f_claphands_02',200),look='quilt',hat_=dict(pompom=.034),face=GLAD,jacket_=dict(hem=.86,ease=(.026,.034,.026)),calm=wait_f,cheer=('f_claphands_02',50,560,55,130)),
 'arms':  dict(body=M,jacket_=dict(hem=.865),head='Male_Adult_07',dress=('m_wave_02',36),look='shell',face=GLAD,calm=wait_m,cheer=('m_wave_02',36,150,38,90)),
 'film':  dict(body=F,jacket_=dict(hem=.85),head='Female_Adult_01',dress=('f_take_picture',110),look='shell',hat=None,face=SMILE,props=['phone'],aim=1,calm=('f_take_picture',60,210,80,140),cheer=('f_take_picture',60,210,80,140)),
 'fists': dict(body=M,jacket_=dict(hem=.875),head='Male_Adult_11',dress=('m_cheer_04',46),look='quilt',face=GLAD,calm=idle_m,cheer=('m_cheer_04',30,140,38,90)),
 'flag':  dict(body=F,jacket_=dict(hem=.80),head='Female_Adult_14',dress=('f_umbrella_idle_01',400),look='shell',hat_=dict(slouch=.018),face=GLAD,grips=dict(L=U),props=['flag'],calm=('f_umbrella_idle_01',0,0,90,180,{'L Forearm':shake((0,0,1),5,2)}),cheer=('f_umbrella_idle_01',300,560,68,72,{'L UpperArm':shake((0,0,1),7,3,lift=(-48,0,22)),'L Forearm':shake((0,0,1),24,3)})),
 'elder': dict(body=M,head='Male_Adult_03',dress=('m_claphands_02',240),look='shell',hat_=dict(slouch=.006,cuff=.06),face=SMILE,eyes=None,fat=.12,jacket_=dict(hem=.80),calm=idle_m,cheer=('m_claphands_02',200,400,60,120)),
 'wave':  dict(body=F,jacket_=dict(hem=.76),head='Female_Adult_07',dress=('f_wave_02',60),look='quilt',hat_=dict(slouch=.010),face=GLAD,eyes=None,calm=idle_f,cheer=('f_wave_02',40,220,50,130)),
 'girl':  dict(body=C,jacket_=dict(hem=.84),head='Female_Child_01',dress=('f_cheer_01',330),look='quilt',hat_=dict(pompom=.034),face=GLAD,eyes=None,calm=idle_f,cheer=('f_cheer_01',0,460,60,150)),
 'boy':   dict(body=C,jacket_=dict(hem=.85),head='Male_Child_01',dress=('m_cheer_04',46),look='shell',hat_=dict(pompom=.030),face=GLAD,calm=wait_m,cheer=('m_cheer_04',30,140,38,90)),
 'judge': dict(body=M,jacket_=dict(hem=.83),head='Male_Adult_14',dress=('m_documents_note',200),look='vest',text='GATE JUDGE',hat_=dict(slouch=.008),face={},eyes=None,props=['clipboard'],calm=('m_documents_note',150,290,60,130),cheer=('m_documents_note',150,290,60,130),fat=.08),
 'worker':dict(body=M,jacket_=dict(hem=.85),head='Male_Adult_12',dress=('m_umbrella_idle_01',430),look='vest',text='COURSE',hat_=dict(slouch=.010),face={},grips=dict(L=U),props=['rake'],calm=('m_umbrella_idle_01',0,0,90,180),cheer=('m_umbrella_idle_01',0,0,90,180)),
 'photo': dict(body=M,jacket_=dict(hem=.84),head='Male_Adult_20',dress=('m_take_picture',100),look='vest',text='PHOTO',hat_=dict(slouch=.012),face={},eyes=None,props=['longlens'],aim=1,calm=('m_take_picture',55,210,80,140),cheer=('m_take_picture',55,210,80,140)),
 'operator':dict(body=M,jacket_=dict(hem=.82),head='Male_Adult_08',dress=('m_take_picture',100),look='vest',text='TV',hat_=dict(slouch=.014),face={},eyes=None,props=['tvcamera'],hold='shoulder',aim=1,calm=('m_take_picture',55,210,80,140),cheer=('m_take_picture',55,210,80,140)),
}
STAFF={
 'coach': dict(body=M,jacket_=dict(hem=.83),head='Male_Adult_04',dress=('m_gestic_talk_self_assured_01',1240),look='team',hat_=dict(slouch=.010),face={'AK_25_JawOpen':.10,'AK_44_MouthSmileLeft':.25,'AK_45_MouthSmileRight':.25},eyes=None,neck=True,moves=dict(idle=('m_idle_neutral_05',0,0,120,190),talk=('m_gestic_talk_self_assured_01',0,0,150,280),cheer=('m_cheer_01',490,606,95,110),film=('m_idle_neutral_05',0,0,120,190,{'Spine':shake((1,0,0),0,1,lift=(7,0,0)),'Head':shake((1,0,0),0,1,lift=(-3,0,0))},BARS),clap=('m_claphands_01',20,190,34,90),wave=('m_wave_01',20,75,14,40))),
 'assistant':dict(body=F,jacket_=dict(hem=.84),head='Female_Adult_17',dress=('f_gestic_talk_self-assured_01',120),look='team',hat_=dict(slouch=.012),face=SMILE,eyes=None,moves=dict(idle=('f_idle_waiting_01',0,0,130,200),talk=('f_gestic_talk_self-assured_01',0,0,120,260),clap=('f_claphands_01',150,440,34,110))),
 'starter':dict(body=M,jacket_=dict(hem=.80),head='Gardener_Male_01',dress=('m_cell_phone_listen_01',950),look='vest',text='JURY',hat_=dict(slouch=.010),face={},eyes=None,fat=.10,grips=dict(R=('m_cell_phone_listen_01',950,'R')),props=['radio'],moves=dict(idle=('m_idle_neutral_01',0,0,90,180),radio=('m_cell_phone_listen_01',0,0,120,220))),
 'physio':dict(body=M,jacket_=dict(hem=.85),head='Male_Adult_02',dress=('m_walk_neutral',12),look='team',hat_=dict(slouch=.010),face={},eyes=None,props=['backpack'],moves=dict(idle=('m_idle_neutral_05',0,0,90,180),walk=('m_walk_neutral',0,32,32,33))),
}
