// Headless node-beam crash spike: elasto-plastic breakable beams, symplectic Euler, penalty contact.
#include <cstdio>
#include <cmath>
#include <vector>
#include <string>
#include <chrono>
#include <algorithm>
#include <cstdlib>
using R=double; using std::vector;
struct V{R x,y,z;};
static V operator-(V a,V b){return{a.x-b.x,a.y-b.y,a.z-b.z};}
static R dot(V a,V b){return a.x*b.x+a.y*b.y+a.z*b.z;}
enum Part{FRONT,CABIN,REAR,BUMPER,MOUNT};
struct Beam{int a,b;R L0,Lr,k,c,Fy,brk,plast;Part part;bool alive;};
struct Car{vector<V>p,v,f,p0;vector<R>m;vector<Beam>b;vector<int>part;};
struct Obstacle{int type;R x,y,r,halfw;}; // 0 wall x>=X, |y-Y|<halfw ; 1 pole
static int inBody(R x,R z){ // x forward: -2.1..2.1
  if(z<0.85) return 1; return x>-1.6&&x<0.7; }
Car makeCar(R dx){
  Car c; auto add=[&](R x,R y,R z,int part,R w){V q{x,y,z};c.p.push_back(q);c.m.push_back(w);c.part.push_back(part);};
  for(R x=-1.95;x<1.951;x+=dx)for(R y=-0.8;y<0.801;y+=1.6/std::round(1.6/dx))for(R z=0.2;z<1.4;z+=dx)
    if(inBody(x,z)){int pt=x>0.75?FRONT:(x<-1.3?REAR:CABIN);
      R w=1; if(x>0.8&&x<1.5&&std::fabs(y)<0.45&&z<0.75)w=2.5; add(x,y,z,pt,w);}
  int nb=c.p.size();
  for(R y=-0.8;y<0.801;y+=1.6/std::round(1.6/dx))for(R z=0.2;z<0.85;z+=dx)add(2.1,y,z,BUMPER,0.35);
  R s=0;for(R w:c.m)s+=w;for(R&w:c.m)w*=1400/s;
  int n=c.p.size();R reach=dx*1.76;
  for(int i=0;i<n;i++)for(int j=i+1;j<n;j++){V d=c.p[j]-c.p[i];R L=std::sqrt(dot(d,d));if(L>reach)continue;
    bool bi=i>=nb,bj=j>=nb;Part pt=(bi&&bj)?BUMPER:(bi!=bj)?MOUNT:(c.part[i]==FRONT||c.part[j]==FRONT)?FRONT:(c.part[i]==REAR||c.part[j]==REAR)?REAR:CABIN;
    R q=dx/0.3; // keep section strength roughly mesh independent
    R k=8e5*q,Fy=6000*q*q,brk=0.35;
    if(pt==CABIN){k=1.4e6*q;Fy=60000*q*q;} if(pt==REAR)Fy=7000*q*q; if(pt==BUMPER){k=3e5*q;Fy=2500*q*q;brk=.6;} if(pt==MOUNT){k=3e5*q;Fy=2500*q*q;brk=.12;}
    c.b.push_back({i,j,L,L,k,60*q,Fy,brk,0,pt,true});}
  c.p0=c.p;c.v.assign(n,{0,0,0});c.f.assign(n,{0,0,0});return c;}
struct Diss{R plastic=0,damp=0,fract=0,fric=0;};
template<bool E> void beams(Car&c,R dt,Diss&d){
  for(Beam&b:c.b){ if(!b.alive)continue; V e=c.p[b.b]-c.p[b.a];R L=std::sqrt(dot(e,e)),iL=1/L;
    R x=L-b.Lr,F=b.k*x,Fy=b.Fy*(1+0.8*std::min<R>(b.plast,1.0));
    if(std::fabs(F)>Fy){R s=F>0?1:-1,dl=(std::fabs(F)-Fy)/b.k;b.Lr+=s*dl;b.plast+=dl/b.L0;F=s*Fy;if(E)d.plastic+=Fy*dl;}
    if(L>b.L0*(1+b.brk)){b.alive=false;if(E)d.fract+=.5*F*F/b.k;continue;}
    R lim=0.3*b.L0; if(L<lim)F+=1.5e6*(L-lim);            // densification stop
    R vr=dot(c.v[b.b]-c.v[b.a],e)*iL,Fd=b.c*vr; if(E)d.damp+=Fd*vr*dt;
    R g=(F+Fd)*iL; V&fa=c.f[b.a];V&fb=c.f[b.b];fa.x+=g*e.x;fa.y+=g*e.y;fa.z+=g*e.z;fb.x-=g*e.x;fb.y-=g*e.y;fb.z-=g*e.z;}}
static R contact(Car&c,int i,const Obstacle&o,R dt,Diss&d,R&pe){
  V p=c.p[i],n;R pen;
  if(o.type==0){pen=p.x-o.x;R py=o.halfw-std::fabs(p.y-o.y);if(pen<=0||py<=0)return 0;n={-1,0,0};if(py<pen){pen=py;n={0,p.y>o.y?1.:-1.,0};}}
  else return 0; // poles use beam contact below
  R N=2e6*pen;pe+=.5*2e6*pen*pen;V v=c.v[i];R vn=dot(v,n);V t{v.x-vn*n.x,v.y-vn*n.y,v.z-vn*n.z};R vt=std::sqrt(dot(t,t));
  R Ff=vt>1e-9?std::min(0.4*N,c.m[i]*vt/dt*.5):0;V&f=c.f[i];
  f.x+=N*n.x;f.y+=N*n.y;f.z+=N*n.z;if(vt>1e-9){f.x-=Ff*t.x/vt;f.y-=Ff*t.y/vt;f.z-=Ff*t.z/vt;d.fric+=Ff*vt*dt;}
  return std::sqrt(N*N+Ff*Ff);}
// pole vs beam: closest point on segment (in plan view), force split barycentrically so thin obstacles can't slip between nodes
static void poleContact(Car&c,const Obstacle&o,R dt,Diss&d,R&pe){
  for(Beam&b:c.b){if(!b.alive)continue;V&A=c.p[b.a];V&B=c.p[b.b];
    if(std::max(A.x,B.x)<o.x-o.r)continue;
    R ex=B.x-A.x,ey=B.y-A.y,l=ex*ex+ey*ey,u=l>1e-9?std::min(1.,std::max(0.,((o.x-A.x)*ex+(o.y-A.y)*ey)/l)):.5;
    R X=A.x+u*ex-o.x,Y=A.y+u*ey-o.y,r=std::sqrt(X*X+Y*Y),pen=o.r-r;if(pen<=0||r<1e-6)continue;R nx=X/r,ny=Y/r,K=3e5,N=K*pen;pe+=.5*K*pen*pen;
    R w=1-u;V vv{w*c.v[b.a].x+u*c.v[b.b].x,w*c.v[b.a].y+u*c.v[b.b].y,0};R tx=-ny,ty=nx,vt=vv.x*tx+vv.y*ty,Ff=-.4*N*std::max(-1.,std::min(1.,vt/.2));d.fric-=Ff*vt*dt;
    R fx=N*nx+Ff*tx,fy=N*ny+Ff*ty;c.f[b.a].x+=w*fx;c.f[b.a].y+=w*fy;c.f[b.b].x+=u*fx;c.f[b.b].y+=u*fy;}}
static void ground(Car&c,R&pe){for(size_t i=0;i<c.p.size();i++){pe+=c.m[i]*9.81*(c.p[i].z-c.p0[i].z);c.f[i].z-=c.m[i]*9.81;R q=0.2-c.p[i].z;if(q>0){c.f[i].z+=2e5*q;pe+=1e5*q*q;}}}
R ke(Car&c){R s=0;for(size_t i=0;i<c.p.size();i++)s+=.5*c.m[i]*dot(c.v[i],c.v[i]);return s;}
void dump(Car&c,const std::string&f){FILE*o=fopen(f.c_str(),"w");for(auto&b:c.b)if(b.alive){V p=c.p[b.a],q=c.p[b.b];fprintf(o,"%g %g %g %g %g %g %g %d\n",p.x,p.y,p.z,q.x,q.y,q.z,b.plast,(int)b.part);}fclose(o);}
void run(const char*name,R kmh,Obstacle o,R dt,bool out){
  Car c=makeCar(0.3);for(V&v:c.v)v.x=kmh/3.6;R sh=o.x-(o.type?o.r:0)-2.1-.02;for(V&p:c.p){p.x+=sh;}
  if(sh!=0)for(V&p:c.p0)p.x+=sh;
  R E0=ke(c),pk=0,maxc=0,cab=0;Diss d;int n=c.p.size();R filt=0,tstop=0;
  vector<int>cf,cr; for(int i=0;i<n;i++){ if(c.part[i]==CABIN){if(c.p0[i].x-sh>0.4)cf.push_back(i);if(c.p0[i].x-sh<-1.0)cr.push_back(i);}}
  auto mx=[&](vector<int>&I,vector<V>&P){R s=0;for(int i:I)s+=P[i].x;return s/I.size();};
  R len0=mx(cf,c.p0)-mx(cr,c.p0),pe=0,frontRef=mx(cf,c.p0);
  int N=(int)std::round(.25/dt);
  for(int s=0;s<N;s++){for(V&f:c.f)f={0,0,0};beams<true>(c,dt,d);pe=0;ground(c,pe);V fs{0,0,0};if(o.type==1){for(V&f:c.f)fs.x-=f.x;poleContact(c,o,dt,d,pe);for(V&f:c.f)fs.x+=f.x;}
    for(int i=0;i<n;i++){V b=c.f[i];contact(c,i,o,dt,d,pe);fs.x+=c.f[i].x-b.x;}
    for(int i=0;i<n;i++){R h=dt/c.m[i];c.v[i].x+=c.f[i].x*h;c.v[i].y+=c.f[i].y*h;c.v[i].z+=c.f[i].z*h;c.p[i].x+=c.v[i].x*dt;c.p[i].y+=c.v[i].y*dt;c.p[i].z+=c.v[i].z*dt;}
    R g=-fs.x/1400/9.81;filt+=(g-filt)*std::min<R>(1,dt*2*M_PI*60);pk=std::max(pk,filt); // ~CFC60-like single pole
    R cr2=2.1+0.02+(mx(cf,c.p)-frontRef)-0.02; R crush=mx(cf,c.p)-frontRef-.02; if(crush>maxc){maxc=crush;tstop=s*dt;} (void)cr2;}
  {V D{0,0,0};for(int i:cf){D.x+=c.p[i].x/cf.size();D.y+=c.p[i].y/cf.size();D.z+=c.p[i].z/cf.size();}for(int i:cr){D.x-=c.p[i].x/cr.size();D.y-=c.p[i].y/cr.size();D.z-=c.p[i].z/cr.size();}V D0{0,0,0};for(int i:cf)D0.z+=c.p0[i].z/cf.size();for(int i:cr)D0.z-=c.p0[i].z/cr.size();cab=std::sqrt(len0*len0+D0.z*D0.z)-std::sqrt(dot(D,D));}int br=0,mt=0,mb=0,yl=0;R el=0;
  for(auto&b:c.b){if(b.part==MOUNT){mt++;mb+=!b.alive;}br+=!b.alive;yl+=b.plast>.01;if(b.alive){V e=c.p[b.b]-c.p[b.a];R L=std::sqrt(dot(e,e)),x=L-b.Lr;el+=.5*b.k*x*x;R q=.3*b.L0-L;if(q>0)el+=.75e6*q*q;}}
  R K=ke(c);R res=100*(E0-K-el-pe-d.plastic-d.damp-d.fract-d.fric)/E0;V P{0,0,0};R wz=0,I=0;V cm{0,0,0};for(int i=0;i<n;i++){R m=c.m[i];P.x+=m*c.v[i].x;P.y+=m*c.v[i].y;cm.x+=m*c.p[i].x;cm.y+=m*c.p[i].y;}cm.x/=1400;cm.y/=1400;P.x/=1400;P.y/=1400;
  for(int i=0;i<n;i++){R X=c.p[i].x-cm.x,Y=c.p[i].y-cm.y;wz+=c.m[i]*(X*(c.v[i].y-P.y)-Y*(c.v[i].x-P.x));I+=c.m[i]*(X*X+Y*Y);}
  printf("%-14s dt=%.3fms E0=%4.0fkJ crush=%.2fm t=%3.0fms peak=%4.1fg cabinShort=%5.1fcm yielded=%4d broken=%3d mounts=%d/%d rebound=%5.2fm/s yaw=%6.1fdeg/s plastic=%2.0f%% Eresid=%.2f%%\n",name,dt*1e3,E0/1e3,maxc,tstop*1e3,pk,cab*100,yl,br,mb,mt,P.x,wz/I*57.3,100*d.plastic/E0,res);
  if(out)dump(c,std::string(name)+".txt");}
int main(int argc,char**argv){ bool perf=argc>1&&std::string(argv[1])=="perf";
  Car c=makeCar(.3);printf("car: %zu nodes, %zu beams\n",c.p.size(),c.b.size());dump(c,"undeformed.txt");
  if(!perf){Obstacle w{0,0,0,0,1e9},of{0,0,.48,0,.32+.001},po{1,0,0,.15,0};
  of.y=.8;of.halfw=.65;
  for(R s:{15.,30.,56.,80.}){char b[32];sprintf(b,"wall_%.0f",s);run(b,s,w,5e-4,true);}
  run("offset_56",56,of,5e-4,true);run("pole_40",40,po,5e-4,true);
  run("offset_56c",56,of,1.25e-4,false);run("pole_40c",40,po,1.25e-4,false);
  puts("-- timestep convergence");for(R dt:{5e-4,2.5e-4,1.25e-4})run("wall_56c",56,w,dt,false);
  return 0;}
  puts("-- throughput, 1 thread, crashing car");
  for(R dx:{.3,.2}){Car q=makeCar(dx);for(V&v:q.v)v.x=15;Diss d;R pe;R h=5e-4*(dx/.3)*.8;Obstacle o{0,2.12,0,0,1e9};auto t=std::chrono::steady_clock::now();int S=4000;
   for(int s=0;s<S;s++){for(V&f:q.f)f={0,0,0};beams<false>(q,h,d);R gp=0;ground(q,gp);for(size_t i=0;i<q.p.size();i++){contact(q,i,o,h,d,pe);R g=h/q.m[i];q.v[i].x+=q.f[i].x*g;q.v[i].y+=q.f[i].y*g;q.v[i].z+=q.f[i].z*g;q.p[i].x+=q.v[i].x*h;q.p[i].y+=q.v[i].y*h;q.p[i].z+=q.v[i].z*h;}}
   R us=std::chrono::duration<R,std::micro>(std::chrono::steady_clock::now()-t).count()/S;printf("%zu nodes %zu beams: %.1f us/step -> %.1f%% of one core at 2000 Hz (finite=%d)\n",q.p.size(),q.b.size(),us,us*2000/1e4,(int)std::isfinite(q.p[0].x));}
}
