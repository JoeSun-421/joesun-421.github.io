"""Build measured LIBERO CoT figures from assets/evidence.json.

Use the existing matplotlib environment. By default, output goes to the post's
assets directory. --photos may point at a folder containing wine.png and dressing.png.
"""
import argparse,json
from pathlib import Path
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import numpy as np
from matplotlib.patches import FancyBboxPatch, FancyArrowPatch

P=argparse.ArgumentParser(description=__doc__)
P.add_argument('--assets',type=Path,required=True)
P.add_argument('--photos',type=Path)
a=P.parse_args()
a.assets.mkdir(exist_ok=True,parents=True)
d=json.loads((a.assets/'evidence.json').read_text())
plt.rcParams.update({'font.family':'DejaVu Sans','font.size':13,'axes.titlesize':16,'axes.labelsize':13,'axes.spines.top':False,'axes.spines.right':False,'figure.facecolor':'#faf8f3','axes.facecolor':'#faf8f3','savefig.facecolor':'#faf8f3','text.color':'#253431','axes.labelcolor':'#253431','xtick.color':'#253431','ytick.color':'#253431'})
teal='#236e68';rust='#bc6946';grey='#7d8882';paper='#faf8f3'
def save(fig,name):
 fig.savefig(a.assets/name,dpi=160,bbox_inches='tight')
 plt.close(fig)
def box(ax,y,title,subtitle):
 patch=FancyBboxPatch((.15,y-.065),.70,.13,boxstyle='round,pad=0.02,rounding_size=0.015',facecolor='white',edgecolor=teal,linewidth=1.5);ax.add_patch(patch)
 ax.text(.5,y+.021,title,ha='center',va='center',weight='bold',fontsize=15)
 ax.text(.5,y-.025,subtitle,ha='center',va='center',fontsize=12.2)
fig,ax=plt.subplots(figsize=(7.8,9.4));ax.set_xlim(0,1.08);ax.set_ylim(0,1);ax.axis('off')
nodes=[(.88,'Observe','Instruction + two RGB views\nMeasured pose and action history'),(.69,'Generate','Optional native reasoning\nFinal response with JSON action'),(.50,'Execute','Relative pose and gripper command\nOperational-space controller'),(.31,'Measure','Action outcome\nTask predicate checked in simulation'),(.12,'Observe again','Fresh camera views\nActual pose and gripper width')]
for y,title,subtitle in nodes:box(ax,y,title,subtitle)
for before,after in zip(nodes,nodes[1:]):ax.annotate('',xy=(.5,after[0]+.084),xytext=(.5,before[0]-.084),arrowprops={'arrowstyle':'->','lw':1.5,'color':teal})
ax.add_patch(FancyArrowPatch((.87,.12),(.87,.88),connectionstyle='arc3,rad=.20',arrowstyle='->',color=rust,linewidth=1.5,mutation_scale=15))
ax.text(.99,.5,'next turn',rotation=90,ha='center',va='center',fontsize=12,color=rust)
save(fig,'control-loop-comparison.png')

fig,axes=plt.subplots(2,1,figsize=(7.8,10),gridspec_kw={'height_ratios':[1,1]})
ax=axes[0];names=['Spatial','Object','Goal','Long'];x=np.arange(4)
ax.bar(x-.18,[0]*4,.34,color=rust,label='think')
ax.bar(x+.18,[0,0,1,0],.34,color=teal,label='nothink')
for i in range(4):
 ax.text(i-.18,.13,'0/10',ha='center',fontsize=11,color=rust)
 ax.text(i+.18,1.13 if i==2 else .63,'1/10' if i==2 else '0/10',ha='center',fontsize=11,color=teal)
ax.set_xticks(x,names);ax.set_ylim(0,2);ax.set_yticks([0,1,2]);ax.set_ylabel('Successful episodes');ax.set_title('full40: same 40 starts, two fixed modes',pad=22);ax.legend(frameon=False,ncol=2,loc='upper left',bbox_to_anchor=(0,1.02))
ax=axes[1];labs=['think closer','nothink closer','within 1 cm'];values=[26,6,1]
ax.barh(labs,values,color=[rust,teal,grey],height=.55);ax.invert_yaxis();ax.set_xlim(0,31);ax.set_xlabel('Paired pick-and-place tasks (n = 33)');ax.set_title('Minimum tool-to-root distance over the episode',pad=18,fontsize=14)
for i,v in enumerate(values):ax.text(v+.5,i,str(v),va='center',fontsize=14)
fig.subplots_adjust(hspace=.60,left=.24,right=.96,bottom=.08,top=.94)
save(fig,'experiment-scale-and-funnel.png')

fig,axes=plt.subplots(2,1,figsize=(7.8,10.4))
bins=d['reasoning_bins'];nr=sum(b['rounds'] for b in bins);nt=sum(b['tokens'] for b in bins);x=np.arange(4)
ax=axes[0]
ax.bar(x-.18,[100*b['rounds']/nr for b in bins],.34,color=teal,label='share of reasoning turns')
ax.bar(x+.18,[100*b['tokens']/nt for b in bins],.34,color=rust,label='share of reasoning tokens')
ax.set_xticks(x,[b['label'].replace('–','–\n') if i==2 else b['label'] for i,b in enumerate(bins)]);ax.set_ylim(0,60);ax.set_ylabel('Percent');ax.set_xlabel('Reported reasoning tokens in a turn');ax.set_title('Cost is concentrated in the long tail',pad=20)
ax.legend(frameon=False,fontsize=11,loc='upper left')
for j,b in enumerate(bins):
 for dx,val,col in [(-.18,b['rounds']/nr*100,teal),(.18,b['tokens']/nt*100,rust)]:ax.text(j+dx,val+1,f'{val:.1f}',ha='center',fontsize=10,color=col)
ax=axes[1];m=d['trace_audit']['model_rows']['text_rounds_with_marker'];keys=['hmm','hmm_3plus','spatial_estimate','repeated_identical_equation'];labels=['Any Hmm','At least 3 Hmm','Spatial estimation wording','Repeated identical equation'];v=[m[k]/nr*100 for k in keys]
ax.barh(labels,v,color=teal,height=.56);ax.invert_yaxis();ax.set_xlim(0,60);ax.set_xlabel('Percent of turns with native reasoning');ax.set_title('Literal markers within a turn',pad=17)
for i,val in enumerate(v):ax.text(val+1,i,f'{val:.1f}%',va='center',fontsize=12)
fig.subplots_adjust(left=.35,right=.97,hspace=.65,bottom=.08,top=.94)
save(fig,'cot-waste-heavy-tail.png')

fig,axes=plt.subplots(2,1,figsize=(7.8,9.6))
for ax,(key,title,marks) in zip(axes,[
 ('libero_object_t2_tr49_adaptive_b','Dressing bottle: released into basket',[(28,'close'),(29,'test lift'),(32,'release')]),
 ('libero_goal_t2_tr23_adaptive_b','Wine bottle: on predicate true, still held',[(24,'grasp'),(25,'test lift'),(28,'on true')])]):
 rs=d['profiles'][key];ax.bar([r['round'] for r in rs],[r['reasoning'] for r in rs],color=teal,width=.8);ax.set_yscale('symlog',linthresh=100);ax.set_ylim(0,11000);ax.set_yticks([0,100,1000,10000],['0','100','1,000','10,000']);ax.set_xlabel('Decision round');ax.set_ylabel('Reasoning tokens\n(symlog scale)');ax.set_title(title,pad=30,fontsize=14);ax.set_xlim(.2,len(rs)+1)
 for i,(n,label) in enumerate(marks):
  ax.axvline(n,color=rust,lw=.8,ls='--');ax.text(n,.96 if i%2==0 else .81,f'{n}: {label}',rotation=65,va='top',ha='left',transform=ax.get_xaxis_transform(),fontsize=10,color=rust,bbox={'facecolor':paper,'edgecolor':'none','pad':1})
fig.subplots_adjust(hspace=.64,left=.18,right=.96,top=.91,bottom=.08)
save(fig,'success-vs-failure-token-profile.png')

if a.photos:
 fig,axes=plt.subplots(2,1,figsize=(7.8,14.6))
 for ax,name,title in zip(axes,['wine.png','dressing.png'],['Wine bottle at termination: still held','Dressing bottle at termination: released']):
  ax.imshow(plt.imread(a.photos/name));ax.axis('off');ax.set_title(title,pad=15,fontsize=17)
 fig.subplots_adjust(hspace=.15,left=.04,right=.96,top=.96,bottom=.03);save(fig,'placement-check.png')
