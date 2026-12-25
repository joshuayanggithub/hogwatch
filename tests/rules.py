# Tests the alert rules with made-up data. leak, noisy leak, fast leak, two jumps and
# copies node must show a result; all other lines must be empty.
import importlib.machinery,importlib.util,os
l=importlib.machinery.SourceFileLoader('hw',os.path.expanduser('~/.local/bin/hogwatch')); import sys; sys.dont_write_bytecode=True
m=importlib.util.module_from_spec(importlib.util.spec_from_loader('hw',l)); l.exec_module(m)
c=dict(m.DEFAULTS,grow_window_min=30,grow_mb=1024,grow_percent=50,copies=25,copies_mem_mb=1024)
def P(pid,mem,name='x',path='/usr/bin/x',app='x'): return dict(pid=pid,ppid=1,mem=mem,name=name,path=path,app=app,etime='1',cpu=0,cmprs=0)
def g(f,mins=40):
    past={}; hits=[]
    for i in range(mins): hits+= [i for _ in m.growth(c,{5:P(5,f(i))},past,i*60.0)]
    return hits[:1]
print('leak',g(lambda i:500+60*i)); print('flat',g(lambda i:5000)); print('one jump',g(lambda i:500 if i<15 else 4000)); print('slow',g(lambda i:3000+10*i)); print('saw',g(lambda i:1000+(i%5)*600))
past={}; r=[]
for i in range(40): r+=list(m.growth(c,{5:P(5,500+60*i,name='a' if i<20 else 'b')},past,i*60.0))
print('pid reuse',r[:1])
print('copies node',[(n,len(x)) for n,x in m.copies(c,{i:P(i,100,'node') for i in range(38)})]); print('few',list(m.copies(c,{i:P(i,100,'node') for i in range(24)}))); print('shells',list(m.copies(c,{i:P(i,5,'zsh') for i in range(60)}))); print('chrome',list(m.copies(c,{i:P(i,200,'H','/Applications/Google Chrome.app/x','Google Chrome') for i in range(50)})))
print('jumps at any minute',[k for k in range(1,60) if g(lambda i:500 if i<k else 4000,70)])
import random; random.seed(1)
print('noisy leak',g(lambda i:500+60*i+random.uniform(-150,150))); print('fast leak',g(lambda i:500+400*i)); print('two jumps',g(lambda i:500+1500*(i>=8)+1500*(i>=20)))
