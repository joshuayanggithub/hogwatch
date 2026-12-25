# Tests "hogwatch end" on this computer, on processes that the test starts itself.
import importlib.machinery,importlib.util,os,subprocess,sys,time
sys.dont_write_bytecode=True
H=os.path.expanduser('~/.local/bin/hogwatch')
l=importlib.machinery.SourceFileLoader('hw',H);m=importlib.util.module_from_spec(importlib.util.spec_from_loader('hw',l));l.exec_module(m)
def cli(*a):
    r=subprocess.run([H,'end',*map(str,a)],stdin=subprocess.DEVNULL,capture_output=True,text=True,timeout=40);return r.returncode,(r.stdout+r.stderr).strip()
def new(cmd):
    p=subprocess.Popen(cmd);time.sleep(.5);return p,m.token(p.pid,m.start_times(p.pid)[p.pid])
def ok(n,c,x=''): print('PASS' if c else 'FAIL',n,x,flush=True)
p,t=new(['sleep','300']);r=cli(p.pid,'0'*12,'force');ok('wrong token refused',r[0]!=0 and p.poll() is None,r)
r=cli(p.pid,t,'quit');ok('quit ends it',r[0]==0 and p.wait(2) is not None,(r,p.returncode))
p,t=new(['sleep','300']);r=cli(p.pid,t,'force');ok('force ends it',r[0]==0 and p.wait(2)==-9,(r,p.returncode))
r=cli(p.pid,t,'force');ok('already ended is quiet',r[0]==0,r)
p,t=new([sys.executable,'-c','import signal,time;signal.signal(15,signal.SIG_IGN);print(1,flush=True);time.sleep(300)']);time.sleep(1)
r=cli(p.pid,t,'quit');ok('ignores quit: says so',r[0]!=0 and p.poll() is None,r)
r=cli(p.pid,t,'force');ok('then force works',r[0]==0 and p.wait(2)==-9,r)
r=cli(1,m.token(1,m.start_times(1)[1]),'force');ok('PID 1 refused',r[0]!=0,r)
r=cli(5,'x;id','force');ok('bad token refused',r[0]!=0,r)
