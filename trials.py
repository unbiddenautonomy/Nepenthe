"""The trials side by side at equal steps: letters wrong % and, after the stroke, words wholly right %."""
import subprocess,json
g=lambda *a:subprocess.run(['git','-C','/home/user/ct',*a],capture_output=True,text=True).stdout
g('fetch','-q','origin','claude/cursive-results'); names=[f[:-4] for f in g('ls-tree','--name-only','origin/claude/cursive-results').split() if f.endswith('.log')]
R={}
for n in names:
    L=g('show',f'origin/claude/cursive-results:{n}.log').splitlines(); R[n]=[json.loads(l[7:]) for l in L if l.startswith('  test')]; last=[l for l in L if l and l[0].isdigit()][-1].split(); print(n,'step',last[0],'loss',last[1],'s',last[2])
keys=list(next(iter(R.values()))[0]); print('\n'.join(f'{i+1} {k}' for i,k in enumerate(keys)))
top=max(len(v) for v in R.values()); show=sorted({top,top-1,min(len(v) for v in R.values()),max(1,top//2)})
for s in show:
    print('after',s*1000)
    for n,v in R.items():
        if len(v)>=s>0: print('  '+n.ljust(8),' '.join(f"{v[s-1][k][0]:5.1f}/{v[s-1][k][1]:2d}" for k in keys))
