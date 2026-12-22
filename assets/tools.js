/* The calculators. Each one is an entry in TOOLS: fields to fill in, and a function that returns the result. Needs steam.js. */
"use strict";
var TOOLS=[];
var CATS=[["thermo","Thermodynamics"],["fluids","Fluid mechanics"],["heat","Heat transfer"],["numerical","Numerical methods"],["general","Everyday"]];
function el(id){return document.getElementById(id);}
function s(id){return el(id).value;}
function n(id){var t=el(id).value.trim();return t===""?NaN:Number(t);}
function need(){for(var i=0;i<arguments.length;i++){if(!isFinite(arguments[i]))throw new Error("Please fill in all required inputs with valid numbers.");}}
function fmt(x,p){if(typeof x!=="number"||!isFinite(x))return "–";p=p||5;var a=Math.abs(x);if(a!==0&&(a>=1e7||a<1e-4))return x.toExponential(p-1);return String(Number(x.toPrecision(p)));}
function low(t){return t.replace(/([A-Za-zṁ])_([A-Za-z0-9,]+)/g,"$1<sub>$2</sub>");}                 // T_h,in is written with a real subscript
function row(label,value,unit){return "<tr><td>"+low(label)+"</td><td><strong>"+value+"</strong>"+(unit?" "+unit:"")+"</td></tr>";}
function tbl(rows){return "<table class='res'>"+rows.join("")+"</table>";}
function iterTable(head,rows){var h="<div class='scroll'><table class='iter'><tr>"+head.map(function(c){return "<th>"+c+"</th>";}).join("")+"</tr>";rows.forEach(function(r){h+="<tr>"+r.map(function(c){return "<td>"+c+"</td>";}).join("")+"</tr>";});return h+"</table></div>";}
function nums(text){var parts=text.split(/[\s,;]+/).filter(function(t){return t!=="";});var out=parts.map(Number);out.forEach(function(v,i){if(!isFinite(v))throw new Error("“"+parts[i]+"” is not a number.");});return out;}
function has(o,k){return Object.prototype.hasOwnProperty.call(o,k);}

/* ---------- expression parser (safe, no eval) ---------- */
var FUNCS={sin:Math.sin,cos:Math.cos,tan:Math.tan,asin:Math.asin,acos:Math.acos,atan:Math.atan,atan2:Math.atan2,sinh:Math.sinh,cosh:Math.cosh,tanh:Math.tanh,exp:Math.exp,ln:Math.log,log:Math.log,log10:Math.log10,log2:Math.log2,sqrt:Math.sqrt,cbrt:Math.cbrt,abs:Math.abs,floor:Math.floor,ceil:Math.ceil,round:Math.round,sign:Math.sign,min:Math.min,max:Math.max,pow:Math.pow};
var CONSTS={pi:Math.PI,e:Math.E};
function compile(src,vars){
  src=src.replace(/\*\*/g,"^").replace(/π/g,"pi").replace(/×/g,"*").replace(/−/g,"-");
  if(!src.trim())throw new Error("Enter an expression.");
  var toks=[],i=0,m;
  while(i<src.length){
    var c=src[i];
    if(/\s/.test(c)){i++;continue;}
    m=/^(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)/.exec(src.slice(i));
    if(m){toks.push({t:"n",v:parseFloat(m[1])});i+=m[1].length;continue;}
    m=/^[A-Za-z_]\w*/.exec(src.slice(i));
    if(m){toks.push({t:"id",v:m[0]});i+=m[0].length;continue;}
    if("+-*/^(),".indexOf(c)>=0){toks.push({t:c});i++;continue;}
    throw new Error("Unexpected character “"+c+"” in the expression.");
  }
  var p=0;
  function peek(){return toks[p];}
  function eat(t){var k=toks[p];if(!k||k.t!==t)throw new Error("Expected “"+t+"” in the expression.");p++;return k;}
  function bin(op,a,b){switch(op){case "+":return function(e){return a(e)+b(e);};case "-":return function(e){return a(e)-b(e);};case "*":return function(e){return a(e)*b(e);};case "/":return function(e){return a(e)/b(e);};default:return function(e){return Math.pow(a(e),b(e));};}}
  function expr(){var a=term();while(peek()&&(peek().t==="+"||peek().t==="-")){var op=toks[p++].t;a=bin(op,a,term());}return a;}
  function term(){var a=unary();while(peek()){var k=peek();if(k.t==="*"||k.t==="/"){p++;a=bin(k.t,a,unary());}else if(k.t==="n"||k.t==="id"||k.t==="("){a=bin("*",a,power());}else break;}return a;}
  function unary(){var k=peek();if(k&&(k.t==="-"||k.t==="+")){p++;var a=unary();return k.t==="-"?function(e){return -a(e);}:a;}return power();}
  function power(){var a=primary();if(peek()&&peek().t==="^"){p++;a=bin("^",a,unary());}return a;}
  function primary(){
    var k=toks[p++];
    if(!k)throw new Error("The expression ends unexpectedly.");
    if(k.t==="n"){var v=k.v;return function(){return v;};}
    if(k.t==="("){var a=expr();eat(")");return a;}
    if(k.t==="id"){
      var name=k.v;
      if(has(FUNCS,name)&&peek()&&peek().t==="("){
        p++;var args=[];
        if(peek()&&peek().t!==")"){args.push(expr());while(peek()&&peek().t===","){p++;args.push(expr());}}
        eat(")");var fn=FUNCS[name];
        return function(e){return fn.apply(null,args.map(function(g){return g(e);}));};
      }
      if(vars.indexOf(name)>=0)return function(e){return e[name];};
      if(has(CONSTS,name)){var cv=CONSTS[name];return function(){return cv;};}
      if(peek()&&peek().t==="(")throw new Error("Unknown function “"+name+"”.");
      throw new Error("Unknown name “"+name+"”. Use "+vars.join(" and ")+" as the variable"+(vars.length>1?"s":"")+".");
    }
    throw new Error("Unexpected “"+k.t+"” in the expression.");
  }
  var f=expr();
  if(p<toks.length)throw new Error("Unexpected “"+(toks[p].v!==undefined?toks[p].v:toks[p].t)+"” in the expression.");
  return f;
}
function fx(id){var g=compile(s(id),["x"]);return function(x){return g({x:x});};}


/* ---------- Thermodynamics: steam ---------- */
var ST={pT:["Temperature (°C)","400"],px:["Quality x (0 to 1)","0.9"],ph:["Enthalpy h (kJ/kg)","2800"],ps:["Entropy s (kJ/kg·K)","6.7712"],Tx:["Quality x (0 to 1)","1"]};
var STP={bar:0.1,kPa:1e-3,MPa:1,psi:6.894757293e-3,atm:0.101325};
TOOLS.push({id:"steam",cat:"thermo",name:"Steam tables",desc:"Water and steam from 0 to 800 °C and up to 100 MPa, from the IAPWS-IF97 equations.",
fields:[["st_mode","You know","pT","select",[["pT","Pressure and temperature"],["px","Pressure and quality"],["ph","Pressure and enthalpy"],["ps","Pressure and entropy"],["Tx","Temperature and quality"]]],["st_a","Pressure","40"],["st_u","Pressure unit","bar","select",[["bar","bar"],["kPa","kPa"],["MPa","MPa"],["psi","psi"],["atm","atm"]]],["st_g","Reading","abs","select",[["abs","absolute"],["gauge","gauge (above the air outside)"]]],["st_b","Temperature (°C)","400"]],
run:function(){var m=s("st_mode"),sel=el("st_mode"),byT=m==="Tx";
if((sel.dataset.now||"pT")!==m){if(byT!==((sel.dataset.now||"pT")==="Tx"))el("st_a").value=byT?"150":"10";el("st_b").value=ST[m][1];sel.dataset.now=m;}
document.querySelector("label[for=st_b]").textContent=ST[m][0];document.querySelector("label[for=st_a]").textContent=byT?"Temperature (°C)":"Pressure";
["st_u","st_g"].forEach(function(k){el(k).closest(".field").hidden=byT;});
var a=n("st_a"),b=n("st_b");need(a,b);var p=byT?0:a*STP[s("st_u")]+(s("st_g")==="gauge"?0.101325:0),q;
if(byT){if(!(a>=0&&a<=350))throw new Error("Here the temperature must be between 0 and 350 °C, where water can boil.");q=Steam.px(Steam.psat(Math.max(a,0.01)+273.15),b);}
else q=m==="pT"?Steam.pT(p,b+273.15):m==="px"?Steam.px(p,b):Steam.pAnd(p,m==="ph"?"h":"s",b);
var t=q.T-273.15,boil=q.p>=611.213e-6&&q.p<=22.064?Steam.tsat(q.p)-273.15:NaN,rows=[row("Pressure",fmt(q.p*10)+" bar = "+fmt(q.p*1000),"kPa"),row("Temperature",t.toFixed(2)+" °C = "+q.T.toFixed(2),"K")];
if(q.x!==undefined)rows.push(row("Quality x",fmt(q.x,4)));
rows.push(row("Enthalpy h",q.h.toFixed(1),"kJ/kg"),row("Entropy s",q.s.toFixed(4),"kJ/(kg K)"),row("Internal energy u",q.u.toFixed(1),"kJ/kg"),row("Specific volume v",fmt(q.v),"m³/kg"),row("Density",fmt(1/q.v),"kg/m³"));
if(q.cp)rows.push(row("Heat capacity c<sub>p</sub>",fmt(q.cp,4),"kJ/(kg K)"));
if(q.x===undefined&&isFinite(boil))rows.push(row("Boils at this pressure at",boil.toFixed(2),"°C"));
var w=Math.max(300,Math.min(700,el("res-steam").clientWidth||620)),top=t>590?800:600,way=isFinite(boil)&&q.p<16.5&&q.p>0.0007?Steam.isobar(q.p,top).filter(function(z){return z[0]<=9.4;}):null;
return "<p class='big'>"+q.name+(q.x>0&&q.x<1?", "+fmt(q.x*100,3)+" % steam":"")+"</p><div class='pair'>"+tbl(rows)+"<figure>"+Steam.diagram({w:Math.min(w,w>560?460:w),h:w>560?380:Math.round(w*0.82),top:top,isobars:[],path:way,states:q.s<=9.5?[{s:q.s,T:q.T}]:[]})+"<figcaption>The white circle is your state. The orange line is water at the same pressure, from cold to hot.</figcaption></figure></div>";}});

/* ---------- General ---------- */
var UNITS={
length:{"m":1,"mm":1e-3,"cm":1e-2,"km":1e3,"in":0.0254,"ft":0.3048,"yd":0.9144,"mi":1609.344},
mass:{"kg":1,"g":1e-3,"tonne":1e3,"lb":0.45359237,"oz":0.028349523125},
pressure:{"Pa":1,"kPa":1e3,"MPa":1e6,"bar":1e5,"atm":101325,"psi":6894.757293,"mmHg":133.322387,"mH₂O":9806.65},
energy:{"J":1,"kJ":1e3,"MJ":1e6,"Wh":3600,"kWh":3.6e6,"cal":4.184,"kcal":4184,"BTU":1055.05585},
power:{"W":1,"kW":1e3,"MW":1e6,"hp":745.69987,"BTU/h":0.29307107},
flow:{"m³/s":1,"L/s":1e-3,"L/min":1e-3/60,"m³/h":1/3600,"US gal/min":6.30901964e-5},
visc:{"Pa·s":1,"mPa·s (cP)":1e-3,"P (poise)":0.1}
};
function toK(x,u){return u==="K"?x:u==="°C"?x+273.15:u==="°F"?(x-32)*5/9+273.15:x*5/9;}
function fromK(k,u){return u==="K"?k:u==="°C"?k-273.15:u==="°F"?(k-273.15)*9/5+32:k*9/5;}
TOOLS.push({id:"units",cat:"general",name:"Unit converter",desc:"Convert a value into every unit of the same quantity.",
fields:[["u_cat","Quantity","length","select",[["length","Length"],["mass","Mass"],["pressure","Pressure"],["temperature","Temperature"],["energy","Energy"],["power","Power"],["flow","Volumetric flow rate"],["visc","Dynamic viscosity"]]],["u_val","Value","1"],["u_from","From unit","m","select",[["m","m"]]]],
run:function(){var cat=s("u_cat"),sel=el("u_from");var list=cat==="temperature"?["°C","K","°F","°R"]:Object.keys(UNITS[cat]);
if(sel.dataset.cat!==cat){sel.innerHTML=list.map(function(u){return "<option>"+u+"</option>";}).join("");sel.dataset.cat=cat;}
var x=n("u_val");need(x);var from=sel.value;
return tbl(list.map(function(u){var y=cat==="temperature"?fromK(toK(x,from),u):x*UNITS[cat][from]/UNITS[cat][u];return row(u,fmt(y,7));}));}});

TOOLS.push({id:"stats",cat:"general",name:"Descriptive statistics",desc:"Paste a list of numbers, such as lab readings or test results.",
fields:[["st_d","Data (separated by commas, spaces or new lines)","12.1, 11.8, 12.4, 12.0, 11.9, 12.3","textarea"]],
run:function(){var x=nums(s("st_d"));var N=x.length;if(N<1)throw new Error("Enter at least one number.");
var sum=x.reduce(function(a,b){return a+b;},0),mean=sum/N,so=x.slice().sort(function(a,b){return a-b;}),med=N%2?so[(N-1)/2]:(so[N/2-1]+so[N/2])/2,ss=x.reduce(function(a,b){return a+(b-mean)*(b-mean);},0);
var sds=N>1?Math.sqrt(ss/(N-1)):NaN,sdp=Math.sqrt(ss/N);
return tbl([row("Count n",N),row("Sum",fmt(sum,8)),row("Mean x̄",fmt(mean,8)),row("Median",fmt(med,8)),row("Minimum",fmt(so[0],8)),row("Maximum",fmt(so[N-1],8)),row("Range",fmt(so[N-1]-so[0],8)),row("Sample standard deviation s",fmt(sds,6)),row("Population standard deviation σ",fmt(sdp,6)),row("Sample variance s²",fmt(sds*sds,6)),row("Standard error s/√n",fmt(sds/Math.sqrt(N),6)),row("Coefficient of variation s/x̄",fmt(sds/mean*100,4),"%")]);}});

TOOLS.push({id:"regress",cat:"general",name:"Linear regression",desc:"Least-squares straight line through your data. One “x, y” pair per line.",formula:"<i>y</i> = <i>m x</i> + <i>b</i>",
fields:[["rg_d","Data pairs (x, y)","1, 2.1\n2, 3.9\n3, 6.2\n4, 7.8\n5, 10.1","textarea"],["rg_x","Predict y at x = (optional)",""]],
run:function(){var lines=s("rg_d").split(/\n/).filter(function(l){return l.trim()!=="";});var X=[],Y=[];
lines.forEach(function(l,i){var v=nums(l);if(v.length!==2)throw new Error("Line "+(i+1)+" should contain exactly two numbers.");X.push(v[0]);Y.push(v[1]);});
var N=X.length;if(N<2)throw new Error("Enter at least two points.");
var Sx=0,Sy=0,Sxx=0,Sxy=0,Syy=0,i;for(i=0;i<N;i++){Sx+=X[i];Sy+=Y[i];Sxx+=X[i]*X[i];Sxy+=X[i]*Y[i];Syy+=Y[i]*Y[i];}
var dx=N*Sxx-Sx*Sx,dy=N*Syy-Sy*Sy;if(Math.abs(dx)<1e-300)throw new Error("All x values are the same, so no line fits.");
var m=(N*Sxy-Sx*Sy)/dx,b=(Sy-m*Sx)/N,r=dy>0?(N*Sxy-Sx*Sy)/Math.sqrt(dx*dy):NaN,sse=0;for(i=0;i<N;i++){var res=Y[i]-(m*X[i]+b);sse+=res*res;}
var rows=[row("Slope m",fmt(m,6)),row("Intercept b",fmt(b,6)),row("Correlation r",fmt(r,6)),row("R²",fmt(r*r,6)),row("Std. error of estimate",N>2?fmt(Math.sqrt(sse/(N-2)),6):"–"),row("Points n",N)];
var xp=n("rg_x");if(isFinite(xp))rows.push(row("Predicted y at x = "+fmt(xp),fmt(m*xp+b,6)));
return "<p class='big'>y = <strong>"+fmt(m,6)+"</strong>·x "+(b<0?"− ":"+ ")+"<strong>"+fmt(Math.abs(b),6)+"</strong></p>"+tbl(rows);}});

/* ---------- Fluid mechanics ---------- */
function FLUIDS(r,m){var a={},b={};a[r]=998.0;a[m]=1.002e-3;b[r]=1.204;b[m]=1.825e-5;return [["Water, 20 °C",a],["Air, 20 °C, 1 atm",b],["Custom",{}]];}
TOOLS.push({id:"reynolds",cat:"fluids",name:"Reynolds number",desc:"Flow regime for pipe flow (or any flow, given a length scale).",formula:"<i>Re</i> = <span class='frac'><span><i>ρVD</i></span><span><i>μ</i></span></span> = <span class='frac'><span><i>VD</i></span><span><i>ν</i></span></span>",
fields:[["re_fl","Fluid",0,"preset",FLUIDS("re_rho","re_mu")],["re_rho","Density ρ (kg/m³)","998"],["re_mu","Dynamic viscosity μ (Pa·s)","1.002e-3"],["re_V","Mean velocity V (m/s)","1.5"],["re_D","Diameter D (m)","0.05"]],
run:function(){var r=n("re_rho"),m=n("re_mu"),V=n("re_V"),D=n("re_D");need(r,m,V,D);if(r<=0||m<=0)throw new Error("Density and viscosity must be positive.");
var Re=r*V*D/m,a=Math.abs(Re),reg=a<2300?"Laminar":a<=4000?"Transitional":"Turbulent",Lh=a<2300?0.05*a*D:10*D;
return "<p class='big'>Re = <strong>"+fmt(Re)+"</strong>, "+reg.toLowerCase()+"</p>"+tbl([row("Kinematic viscosity ν = μ/ρ",fmt(m/r),"m²/s"),row("Hydrodynamic entry length (approx.)",fmt(Lh),"m")])+"<p class='note'>Pipe-flow limits: laminar below 2300, turbulent above 4000. Entry length ≈ 0.05·Re·D (laminar) or ≈ 10D (turbulent).</p>";}});

var ROUGH=[["Commercial steel (ε = 0.045 mm)",{p_eps:0.045}],["Drawn tubing / copper (0.0015 mm)",{p_eps:0.0015}],["Plastic, smooth (0 mm)",{p_eps:0}],["Galvanized iron (0.15 mm)",{p_eps:0.15}],["Cast iron (0.26 mm)",{p_eps:0.26}],["Custom",{}]];
function colebrook(Re,rr){var f=0.25/Math.pow(Math.log10(rr/3.7+5.74/Math.pow(Re,0.9)),2);for(var i=0;i<100;i++){var g=Math.pow(-2*Math.log10(rr/3.7+2.51/(Re*Math.sqrt(f))),-2);if(Math.abs(g-f)<1e-14){f=g;break;}f=g;}return f;}
TOOLS.push({id:"pipe",cat:"fluids",name:"Pipe pressure drop",desc:"Darcy–Weisbach with the Colebrook friction factor, plus minor losses from fittings.",formula:"Δ<i>P</i> = ( <i>f</i> <span class='frac'><span><i>L</i></span><span><i>D</i></span></span> + Σ<i>K</i> ) <span class='frac'><span><i>ρV</i><sup>2</sup></span><span>2</span></span> &emsp; <span class='frac'><span>1</span><span>√<i>f</i></span></span> = −2 log<sub>10</sub> ( <span class='frac'><span><i>ε</i></span><span>3.7 <i>D</i></span></span> + <span class='frac'><span>2.51</span><span><i>Re</i> √<i>f</i></span></span> )",
fields:[["p_fl","Fluid",0,"preset",FLUIDS("p_rho","p_mu")],["p_rho","Density ρ (kg/m³)","998"],["p_mu","Dynamic viscosity μ (Pa·s)","1.002e-3"],["p_mode","Flow given as","V","select",[["V","Velocity V (m/s)"],["Q","Flow rate Q (m³/s)"]]],["p_flow","Velocity (m/s) or flow rate (m³/s)","1.5"],["p_D","Inner diameter D (m)","0.05"],["p_L","Pipe length L (m)","50"],["p_mat","Pipe material",0,"preset",ROUGH],["p_eps","Roughness ε (mm)","0.045"],["p_K","Minor losses ΣK (fittings, valves)","0"]],
run:function(){var r=n("p_rho"),m=n("p_mu"),x=n("p_flow"),D=n("p_D"),L=n("p_L"),eps=n("p_eps"),K=n("p_K");need(r,m,x,D,L,eps,K);
if(r<=0||m<=0||D<=0||L<0||eps<0||x<=0)throw new Error("Use positive values for flow, diameter, density and viscosity.");
var A=Math.PI*D*D/4,V,Q;if(s("p_mode")==="V"){V=x;Q=V*A;}else{Q=x;V=Q/A;}
var Re=r*V*D/m,f,how;if(Re<2300){f=64/Re;how="laminar, f = 64/Re";}else{f=colebrook(Re,eps/1000/D);how=Re<=4000?"transitional, so the friction factor is uncertain":"turbulent, Colebrook";}
var dyn=r*V*V/2,dPf=f*L/D*dyn,dPm=K*dyn,dP=dPf+dPm;
return "<p class='big'>ΔP = <strong>"+fmt(dP/1000)+" kPa</strong> ("+fmt(dP)+" Pa)</p>"+tbl([row("Velocity V",fmt(V),"m/s"),row("Flow rate Q",fmt(Q)+" m³/s = "+fmt(Q*60000),"L/min"),row("Reynolds number Re",fmt(Re)+" ("+how+")"),row("Relative roughness ε/D",fmt(eps/1000/D)),row("Friction factor f",fmt(f)),row("Major loss (pipe friction)",fmt(dPf/1000),"kPa"),row("Minor losses",fmt(dPm/1000),"kPa"),row("Head loss h_L = ΔP/(ρg)",fmt(dP/(r*9.81)),"m"),row("Pumping power ΔP·Q (ideal)",fmt(dP*Q),"W")]);}});

/* ---------- Heat transfer ---------- */
TOOLS.push({id:"lmtd",cat:"heat",name:"LMTD",desc:"Log mean temperature difference for a two-stream heat exchanger. Optionally size the area.",formula:"LMTD = <span class='frac'><span>Δ<i>T</i><sub>1</sub> − Δ<i>T</i><sub>2</sub></span><span>ln (Δ<i>T</i><sub>1</sub> / Δ<i>T</i><sub>2</sub>)</span></span> &emsp; <i>q</i> = <i>U A</i> LMTD",
fields:[["l_thi","Hot inlet T_h,in (°C)","150"],["l_tho","Hot outlet T_h,out (°C)","90"],["l_tci","Cold inlet T_c,in (°C)","20"],["l_tco","Cold outlet T_c,out (°C)","60"],["l_flow","Flow arrangement","counter","select",[["counter","Counter-flow"],["parallel","Parallel-flow"]]],["l_q","Heat duty q (W) (optional)",""],["l_U","U (W/m²·K) (optional)",""]],
run:function(){var a=n("l_thi"),b=n("l_tho"),c=n("l_tci"),d=n("l_tco");need(a,b,c,d);var t1,t2;if(s("l_flow")==="counter"){t1=a-d;t2=b-c;}else{t1=a-c;t2=b-d;}
if(t1<=0||t2<=0)throw new Error("The hot side must stay hotter than the cold side at both ends. Check the temperatures.");
var lm=Math.abs(t1-t2)<1e-9?t1:(t1-t2)/Math.log(t1/t2),rows=[row("ΔT₁",fmt(t1),"K"),row("ΔT₂",fmt(t2),"K")];
var q=n("l_q"),U=n("l_U");if(isFinite(q)&&isFinite(U)&&U>0)rows.push(row("Required area A = q/(U·LMTD)",fmt(q/(U*lm)),"m²"));
return "<p class='big'>LMTD = <strong>"+fmt(lm)+" K</strong></p>"+tbl(rows);}});

function effNTU(type,N,Cr){
  if(type==="parallel")return (1-Math.exp(-N*(1+Cr)))/(1+Cr);
  if(type==="counter"){if(Math.abs(1-Cr)<1e-9)return N/(1+N);var ex=Math.exp(-N*(1-Cr));return (1-ex)/(1-Cr*ex);}
  var r=Math.sqrt(1+Cr*Cr),e2=Math.exp(-N*r);return 2/(1+Cr+r*(1+e2)/(1-e2));
}
TOOLS.push({id:"ntu",cat:"heat",name:"Effectiveness–NTU",desc:"Heat exchanger rating: heat rate and outlet temperatures from UA and the inlet temperatures.",formula:"NTU = <span class='frac'><span><i>UA</i></span><span><i>C</i><sub>min</sub></span></span> &emsp; <i>C<sub>r</sub></i> = <span class='frac'><span><i>C</i><sub>min</sub></span><span><i>C</i><sub>max</sub></span></span> &emsp; <i>q</i> = <i>ε C</i><sub>min</sub> (<i>T</i><sub>h,in</sub> − <i>T</i><sub>c,in</sub>)",
fields:[["n_type","Exchanger type","counter","select",[["counter","Counter-flow"],["parallel","Parallel-flow"],["shell","Shell-and-tube (1 shell pass, 2/4/… tube passes)"]]],["n_mh","Hot ṁ_h (kg/s)","2"],["n_cph","Hot c_p,h (J/kg·K)","2100"],["n_mc","Cold ṁ_c (kg/s)","1.2"],["n_cpc","Cold c_p,c (J/kg·K)","4180"],["n_U","U (W/m²·K)","300"],["n_A","Area A (m²)","20"],["n_thi","Hot inlet T_h,in (°C)","150"],["n_tci","Cold inlet T_c,in (°C)","20"]],
run:function(){var mh=n("n_mh"),ch=n("n_cph"),mc=n("n_mc"),cc=n("n_cpc"),U=n("n_U"),A=n("n_A"),th=n("n_thi"),tc=n("n_tci");need(mh,ch,mc,cc,U,A,th,tc);
var Ch=mh*ch,Cc=mc*cc;if(Ch<=0||Cc<=0||U<=0||A<=0)throw new Error("Flow rates, c_p, U and A must be positive.");
var Cmin=Math.min(Ch,Cc),Cmax=Math.max(Ch,Cc),Cr=Cmin/Cmax,N=U*A/Cmin,e=effNTU(s("n_type"),N,Cr),qmax=Cmin*(th-tc),q=e*qmax;
return "<p class='big'>q = <strong>"+fmt(q/1000)+" kW</strong>,  ε = <strong>"+fmt(e,4)+"</strong></p>"+tbl([row("C_h = ṁ_h c_p,h",fmt(Ch),"W/K"),row("C_c = ṁ_c c_p,c",fmt(Cc),"W/K"),row("C_r",fmt(Cr,4)),row("NTU",fmt(N,4)),row("q_max = C_min(T_h,in − T_c,in)",fmt(qmax/1000),"kW"),row("Hot outlet T_h,out",fmt(th-q/Ch),"°C"),row("Cold outlet T_c,out",fmt(tc+q/Cc),"°C")]);}});

TOOLS.push({id:"resist",cat:"heat",name:"Thermal resistance network",desc:"Steady 1-D conduction through up to three layers with convection on each side. Leave h empty to ignore that convection resistance. Leave a layer empty to skip it.",formula:"<i>R</i><sub>wall</sub> = <span class='frac'><span><i>L</i></span><span><i>kA</i></span></span> &emsp; <i>R</i><sub>pipe</sub> = <span class='frac'><span>ln (<i>r</i><sub>2</sub> / <i>r</i><sub>1</sub>)</span><span>2<i>π k L</i></span></span> &emsp; <i>R</i><sub>conv</sub> = <span class='frac'><span>1</span><span><i>hA</i></span></span> &emsp; <i>q</i> = <span class='frac'><span><i>T</i><sub>∞1</sub> − <i>T</i><sub>∞2</sub></span><span>Σ<i>R</i></span></span>",
fields:[["t_geo","Geometry","plane","select",[["plane","Plane wall"],["cyl","Cylinder / pipe (radial)"]]],["t_A","Wall area A (m²) (plane wall)","1"],["t_r1","Inner radius r₁ (m) (cylinder)","0.025"],["t_Lc","Pipe length L (m) (cylinder)","1"],["t_T1","Inside fluid T∞,1 (°C)","80"],["t_h1","Inside h₁ (W/m²·K)","500"],["t_T2","Outside fluid T∞,2 (°C)","25"],["t_h2","Outside h₂ (W/m²·K)","10"],["t_t1","Layer 1 thickness (m)","0.003"],["t_k1","Layer 1 k (W/m·K)","45"],["t_t2","Layer 2 thickness (m)","0.03"],["t_k2","Layer 2 k (W/m·K)","0.04"],["t_t3","Layer 3 thickness (m)",""],["t_k3","Layer 3 k (W/m·K)",""]],
run:function(){var geo=s("t_geo"),T1=n("t_T1"),T2=n("t_T2"),h1=n("t_h1"),h2=n("t_h2");need(T1,T2);var L=[],i;
for(i=1;i<=3;i++){var t=n("t_t"+i),k=n("t_k"+i);if(isFinite(t)&&t>0){if(!(k>0))throw new Error("Layer "+i+": enter a positive conductivity k.");L.push([t,k]);}}
var R=[],A,r,Lc;
if(geo==="plane"){A=n("t_A");need(A);if(A<=0)throw new Error("Area must be positive.");
  if(h1>0)R.push(["Inside convection 1/(h₁A)",1/(h1*A),"Inner surface"]);
  L.forEach(function(l,j){R.push(["Layer "+(j+1)+" conduction L/(kA)",l[0]/(l[1]*A),"Outer face of layer "+(j+1)]);});
  if(h2>0)R.push(["Outside convection 1/(h₂A)",1/(h2*A),null]);}
else{r=n("t_r1");Lc=n("t_Lc");need(r,Lc);if(r<=0||Lc<=0)throw new Error("Radius and length must be positive.");
  if(h1>0)R.push(["Inside convection 1/(h₁·2πr₁L)",1/(h1*2*Math.PI*r*Lc),"Inner surface"]);
  L.forEach(function(l,j){var r2=r+l[0];R.push(["Layer "+(j+1)+" conduction ln(r₂/r₁)/(2πkL)",Math.log(r2/r)/(2*Math.PI*l[1]*Lc),"Outer face of layer "+(j+1)+" (r = "+fmt(r2)+" m)"]);r=r2;});
  if(h2>0)R.push(["Outside convection 1/(h₂·2πr₀L)",1/(h2*2*Math.PI*r*Lc),null]);}
if(!R.length)throw new Error("Add at least one layer or a convection coefficient.");
var Rt=0;R.forEach(function(x){Rt+=x[1];});var q=(T1-T2)/Rt;
var rows=R.map(function(x){return row(x[0],fmt(x[1]),"K/W");});rows.push(row("Total resistance ΣR",fmt(Rt),"K/W"));
if(geo==="plane")rows.push(row("Heat flux q″ = q/A",fmt(q/A),"W/m²"),row("Overall U = 1/(ΣR·A)",fmt(1/(Rt*A)),"W/m²·K"));else rows.push(row("Heat loss per metre q/L",fmt(q/Lc),"W/m"));
var T=T1,temps=[];R.forEach(function(x){T-=q*x[1];if(x[2])temps.push(row(x[2],fmt(T),"°C"));});
return "<p class='big'>q = <strong>"+fmt(q)+" W</strong></p>"+tbl(rows)+(temps.length?"<p class='note'>Temperature profile</p>"+tbl(temps):"");}});

/* ---------- Thermodynamics ---------- */
TOOLS.push({id:"gas",cat:"thermo",name:"Ideal gas law",desc:"Leave exactly one of P, V, m, T blank and it will be solved.",formula:"<i>PV</i> = <i>mRT</i> &emsp; <i>R</i> = <span class='frac'><span><i>R<sub>u</sub></i></span><span><i>M</i></span></span> &emsp; <i>R<sub>u</sub></i> = 8.314 kJ/(kmol K)",
fields:[["g_gas","Gas","0.2870","select",[["0.2870","Air (R = 0.2870 kJ/kg·K)"],["0.2968","Nitrogen N₂ (0.2968)"],["0.2598","Oxygen O₂ (0.2598)"],["0.1889","Carbon dioxide CO₂ (0.1889)"],["4.1240","Hydrogen H₂ (4.1240)"],["2.0769","Helium He (2.0769)"],["0.2081","Argon Ar (0.2081)"],["0.5182","Methane CH₄ (0.5182)"],["0.4615","Water vapour H₂O (0.4615)"]]],["g_P","Pressure P (kPa, absolute)","101.325"],["g_V","Volume V (m³)","1"],["g_m","Mass m (kg)",""],["g_T","Temperature T (°C)","25"]],
run:function(){var R=Number(s("g_gas")),P=n("g_P"),V=n("g_V"),m=n("g_m"),T=n("g_T");var blanks=[P,V,m,T].filter(function(v){return !isFinite(v);}).length;
if(blanks!==1)throw new Error("Leave exactly one of P, V, m, T blank (currently "+blanks+" blank).");
var Tk=T+273.15,solved;
if(!isFinite(P)){P=m*R*Tk/V;solved="P";}else if(!isFinite(V)){V=m*R*Tk/P;solved="V";}else if(!isFinite(m)){m=P*V/(R*Tk);solved="m";}else{Tk=P*V/(m*R);T=Tk-273.15;solved="T";}
if(!(Tk>0))throw new Error("Absolute temperature must be above 0 K.");
var M=8.31446/R;
function b(k,t){return k===solved?"<span style='color:var(--accent)'>"+t+" (solved)</span>":t;}
return tbl([row(b("P","Pressure P"),fmt(P),"kPa"),row(b("V","Volume V"),fmt(V),"m³"),row(b("m","Mass m"),fmt(m),"kg"),row(b("T","Temperature T"),fmt(T)+" °C = "+fmt(Tk),"K"),row("Density ρ = m/V",fmt(m/V),"kg/m³"),row("Specific volume v = V/m",fmt(V/m),"m³/kg"),row("Amount n = m/M",fmt(m/M),"kmol"),row("Molar mass M",fmt(M),"kg/kmol")]);}});

/* ---------- Numerical methods ---------- */
var EXPR_HELP="Use ^ for powers. Functions: sin cos tan exp ln (= log) log10 sqrt abs …  Constants: pi, e.";
TOOLS.push({id:"root",cat:"numerical",name:"Root finding",desc:"Solve f(x) = 0. "+EXPR_HELP,
fields:[["rt_f","f(x) =","x^3 - 2*x - 5","expr"],["rt_m","Method","newton","select",[["newton","Newton–Raphson"],["secant","Secant"],["bisect","Bisection"]]],["rt_a","x₀ (Newton, Secant) or a (Bisection)","2"],["rt_b","x₁ (Secant) or b (Bisection)","3"],["rt_tol","Tolerance","1e-10"]],
run:function(){var f=fx("rt_f"),meth=s("rt_m"),a=n("rt_a"),b=n("rt_b"),tol=n("rt_tol");need(a,tol);if(meth!=="newton")need(b);if(tol<=0)throw new Error("Tolerance must be positive.");
var rows=[],head,x=NaN,ok=false,i,MAX=100;
if(meth==="newton"){head=["i","xᵢ","f(xᵢ)","f′(xᵢ)","xᵢ₊₁"];x=a;
  for(i=1;i<=MAX;i++){var fv=f(x),h=1e-6*Math.max(1,Math.abs(x)),d=(f(x+h)-f(x-h))/(2*h);
    if(!isFinite(fv)||!isFinite(d))throw new Error("f(x) is not defined at x = "+fmt(x)+".");
    if(d===0)throw new Error("f′(x) = 0 at x = "+fmt(x)+". Try another starting value.");
    var xn=x-fv/d;rows.push([i,fmt(x,10),fmt(fv,6),fmt(d,6),fmt(xn,10)]);if(Math.abs(xn-x)<tol){x=xn;ok=true;break;}x=xn;}}
else if(meth==="secant"){head=["i","xᵢ₋₁","xᵢ","f(xᵢ)","xᵢ₊₁"];var x0=a,x1=b;
  for(i=1;i<=MAX;i++){var f0=f(x0),f1=f(x1);if(!isFinite(f0)||!isFinite(f1))throw new Error("f(x) is not defined in this range.");
    if(f1===f0)throw new Error("f(xᵢ) = f(xᵢ₋₁), so the secant step is undefined. Try other starting values.");
    var x2=x1-f1*(x1-x0)/(f1-f0);rows.push([i,fmt(x0,10),fmt(x1,10),fmt(f1,6),fmt(x2,10)]);x=x2;if(Math.abs(x2-x1)<tol){ok=true;break;}x0=x1;x1=x2;}}
else{head=["i","a","b","c = (a+b)/2","f(c)"];var lo=Math.min(a,b),hi=Math.max(a,b),flo=f(lo),fhi=f(hi);
  if(!isFinite(flo)||!isFinite(fhi))throw new Error("f(x) is not defined at a or b.");
  if(flo*fhi>0)throw new Error("f(a) and f(b) must have opposite signs to bracket a root.");
  if(flo===0){x=lo;ok=true;}else if(fhi===0){x=hi;ok=true;}
  else for(i=1;i<=MAX;i++){var c=(lo+hi)/2,fc=f(c);rows.push([i,fmt(lo,10),fmt(hi,10),fmt(c,10),fmt(fc,6)]);x=c;if(fc===0||(hi-lo)/2<tol){ok=true;break;}if(flo*fc<0){hi=c;}else{lo=c;flo=fc;}}}
return "<p class='big'>x = <strong>"+fmt(x,12)+"</strong></p>"+tbl([row("f(x)",fmt(f(x),6)),row("Iterations",rows.length),row("Status",ok?"Converged (|Δx| < tolerance)":"Not converged after "+MAX+" iterations")])+iterTable(head,rows);}});

TOOLS.push({id:"integ",cat:"numerical",name:"Numerical integration",desc:"Composite trapezoidal and Simpson's rules, compared with a high-accuracy reference. "+EXPR_HELP,formula:"<span class='frac'><span><i>h</i></span><span>2</span></span> ( <i>f</i><sub>0</sub> + 2 Σ<i>f<sub>i</sub></i> + <i>f<sub>n</sub></i> ) &emsp; <span class='frac'><span><i>h</i></span><span>3</span></span> ( <i>f</i><sub>0</sub> + 4 Σ<i>f</i><sub>odd</sub> + 2 Σ<i>f</i><sub>even</sub> + <i>f<sub>n</sub></i> )",
fields:[["in_f","f(x) =","exp(-x^2)","expr"],["in_a","Lower limit a","0"],["in_b","Upper limit b","1"],["in_n","Number of intervals n","10"]],
run:function(){var f=fx("in_f"),a=n("in_a"),b=n("in_b"),N=Math.round(n("in_n"));need(a,b,N);if(N<1||N>1e6)throw new Error("n must be between 1 and 1 000 000.");
function trap(k){var h=(b-a)/k,S=(f(a)+f(b))/2;for(var i=1;i<k;i++)S+=f(a+i*h);return S*h;}
function simp(k){var h=(b-a)/k,S=f(a)+f(b);for(var i=1;i<k;i++)S+=(i%2?4:2)*f(a+i*h);return S*h/3;}
function simp38(k){var h=(b-a)/k,S=f(a)+f(b);for(var i=1;i<k;i++)S+=(i%3?3:2)*f(a+i*h);return S*3*h/8;}
var ref=simp(20000),T=trap(N);if(!isFinite(ref)||!isFinite(T))throw new Error("f(x) is not finite somewhere in [a, b].");
function er(v){return fmt(Math.abs(v-ref),3)+(ref!==0?"  ("+fmt(Math.abs((v-ref)/ref)*100,3)+" %)":"");}
var rows=[row("Trapezoidal rule",fmt(T,10)),row("&emsp;error",er(T))];
if(N%2===0){var S=simp(N);rows.push(row("Simpson's 1/3 rule",fmt(S,10)),row("&emsp;error",er(S)));}else rows.push(row("Simpson's 1/3 rule","needs an even n"));
if(N%3===0){var S8=simp38(N);rows.push(row("Simpson's 3/8 rule",fmt(S8,10)),row("&emsp;error",er(S8)));}else rows.push(row("Simpson's 3/8 rule","needs n divisible by 3"));
rows.push(row("Reference (Simpson, n = 20 000)",fmt(ref,12)),row("Step size h",fmt((b-a)/N,6)));
return tbl(rows);}});

TOOLS.push({id:"ode",cat:"numerical",name:"ODE solver",desc:"First-order initial value problem dy/dx = f(x, y). "+EXPR_HELP,formula:"<i>y<sub>i</sub></i><sub>+1</sub> = <i>y<sub>i</sub></i> + <span class='frac'><span><i>h</i></span><span>6</span></span> ( <i>k</i><sub>1</sub> + 2<i>k</i><sub>2</sub> + 2<i>k</i><sub>3</sub> + <i>k</i><sub>4</sub> )",
fields:[["od_f","dy/dx = f(x, y) =","x + y","expr"],["od_m","Method","rk4","select",[["euler","Euler"],["heun","Heun (improved Euler)"],["rk4","Runge–Kutta 4th order"]]],["od_x0","x₀","0"],["od_y0","y(x₀)","1"],["od_h","Step size h","0.1"],["od_xn","Solve up to x =","1"]],
run:function(){var g=compile(s("od_f"),["x","y"]),f=function(x,y){return g({x:x,y:y});},m=s("od_m"),x=n("od_x0"),y=n("od_y0"),h=n("od_h"),xn=n("od_xn");need(x,y,h,xn);
if(h<=0)throw new Error("Step size must be positive.");if(xn<=x)throw new Error("Final x must be greater than x₀.");
var N=Math.round((xn-x)/h);if(N<1)N=1;if(N>100000)throw new Error("Too many steps. Use a larger h.");var hh=(xn-x)/N,x0=x,pts=[[x,y]];
for(var i=1;i<=N;i++){var yn;
  if(m==="euler")yn=y+hh*f(x,y);
  else if(m==="heun"){var k1=f(x,y),k2=f(x+hh,y+hh*k1);yn=y+hh/2*(k1+k2);}
  else{var a1=f(x,y),a2=f(x+hh/2,y+hh/2*a1),a3=f(x+hh/2,y+hh/2*a2),a4=f(x+hh,y+hh*a3);yn=y+hh/6*(a1+2*a2+2*a3+a4);}
  x=x0+i*hh;y=yn;if(!isFinite(y))throw new Error("The solution blew up near x = "+fmt(x)+". Try a smaller h.");pts.push([x,y]);}
var step=Math.max(1,Math.ceil(pts.length/200)),rows=[];pts.forEach(function(p,j){if(j%step===0||j===pts.length-1)rows.push([j,fmt(p[0],8),fmt(p[1],10)]);});
return "<p class='big'>y("+fmt(xn)+") ≈ <strong>"+fmt(y,10)+"</strong></p>"+(Math.abs(hh-h)>1e-12*h?"<p class='note'>Step adjusted to h = "+fmt(hh,6)+" so the last step lands exactly on x = "+fmt(xn)+".</p>":"")+tbl([row("Steps",N)])+iterTable(["i","x","y"],rows);}});

TOOLS.push({id:"linsys",cat:"numerical",name:"Linear system solver",desc:"Solve Ax = b by Gaussian elimination with partial pivoting. One equation per line: the coefficients, then the right-hand side.",
fields:[["ls_d","Augmented matrix [A | b]","2 1 -1 8\n-3 -1 2 -11\n-2 1 2 -3","textarea"]],
run:function(){var M=s("ls_d").split(/\n/).filter(function(l){return l.trim()!=="";}).map(function(l){return nums(l);});var N=M.length;if(N<1)throw new Error("Enter at least one equation.");
M.forEach(function(r,i){if(r.length!==N+1)throw new Error("Row "+(i+1)+" has "+r.length+" numbers, but it needs "+(N+1)+" ("+N+" coefficients + right-hand side).");});
var det=1,i,j,k;
for(k=0;k<N;k++){var p=k;for(i=k+1;i<N;i++)if(Math.abs(M[i][k])>Math.abs(M[p][k]))p=i;
  if(Math.abs(M[p][k])<1e-12)throw new Error("The matrix is singular, so there is no single solution.");
  if(p!==k){var t=M[p];M[p]=M[k];M[k]=t;det=-det;}det*=M[k][k];
  for(i=k+1;i<N;i++){var fct=M[i][k]/M[k][k];for(j=k;j<=N;j++)M[i][j]-=fct*M[k][j];}}
var X=new Array(N);for(i=N-1;i>=0;i--){var sm=M[i][N];for(j=i+1;j<N;j++)sm-=M[i][j]*X[j];X[i]=sm/M[i][i];}
return tbl(X.map(function(v,i){return row("x<sub>"+(i+1)+"</sub>",fmt(v,10));}).concat([row("det(A)",fmt(det,8))]));}});

/* ---------- the page ---------- */
function fieldHTML(f){var id=f[0],label=f[1],val=f[2],kind=f[3]||"num",o=f[4],inp,wide=(kind==="textarea"||kind==="expr");
  if(kind==="select")inp="<select id='"+id+"'>"+o.map(function(x){return "<option value='"+x[0]+"'"+(x[0]===val?" selected":"")+">"+x[1]+"</option>";}).join("")+"</select>";
  else if(kind==="preset")inp="<select id='"+id+"' data-preset='1'>"+o.map(function(x,i){return "<option value='"+i+"'"+(i===val?" selected":"")+">"+x[0]+"</option>";}).join("")+"</select>";
  else if(kind==="textarea")inp="<textarea id='"+id+"' rows='6' spellcheck='false'>"+val+"</textarea>";
  else inp="<input id='"+id+"' type='text' value='"+val+"' autocomplete='off' spellcheck='false'>";
  return "<div class='field"+(wide?" wide":"")+"'><label for='"+id+"'>"+low(label)+"</label>"+inp+"</div>";}
function run(t){var r=el("res-"+t.id);try{r.innerHTML=t.run();r.classList.remove("err");}catch(e){r.textContent=e.message;r.classList.add("err");}}
var main=el("tools");
TOOLS.forEach(function(t){
  main.insertAdjacentHTML("beforeend","<section class='tool' id='tool-"+t.id+"' hidden><h2>"+t.name+"</h2><p class='desc'>"+t.desc+"</p>"+(t.formula?"<p class='eq'>"+t.formula.split(" &emsp; ").map(function(q){return "<span class='one'>"+q+"</span>";}).join(" ")+"</p>":"")+"<div class='fields'>"+t.fields.map(fieldHTML).join("")+"</div><div class='result' id='res-"+t.id+"'></div></section>");
  var sec=el("tool-"+t.id);
  var h=function(ev){var tg=ev.target;
    if(tg.dataset&&tg.dataset.preset){if(ev.type==="change"){var f=t.fields.filter(function(x){return x[0]===tg.id;})[0];var map=f[4][Number(tg.value)][1];Object.keys(map).forEach(function(k){el(k).value=map[k];});}}
    else{t.fields.forEach(function(x){if(x[3]==="preset"&&x[4].some(function(o){return has(o[1],tg.id);}))el(x[0]).value=String(x[4].length-1);});}
    run(t);};
  sec.addEventListener("input",h);sec.addEventListener("change",h);});
var list=el("list"),menu=el("menu"),now=null,shown={};
CATS.forEach(function(c){var ts=TOOLS.filter(function(t){return t.cat===c[0];});
  list.insertAdjacentHTML("beforeend","<h2>"+c[1]+"</h2><ul>"+ts.map(function(t){return "<li><a href='#"+t.id+"'>"+t.name+"</a></li>";}).join("")+"</ul>");
  menu.insertAdjacentHTML("beforeend","<optgroup label='"+c[1]+"'>"+ts.map(function(t){return "<option value='"+t.id+"'>"+t.name+"</option>";}).join("")+"</optgroup>");});
function show(id){now=TOOLS.filter(function(x){return x.id===id;})[0]||TOOLS.filter(function(x){return x.id==="steam";})[0];
  TOOLS.forEach(function(x){el("tool-"+x.id).hidden=(x!==now);});
  list.querySelectorAll("a").forEach(function(a){if(a.hash==="#"+now.id)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current");});
  menu.value=now.id;document.title=now.name+" | Stewart Cai";
  if(!shown[now.id]){run(now);shown[now.id]=true;}}
menu.addEventListener("change",function(){location.hash=menu.value;});
window.addEventListener("hashchange",function(){show(location.hash.slice(1));window.scrollTo(0,0);});
show(location.hash.slice(1));
var wide=window.innerWidth;window.addEventListener("resize",function(){if(window.innerWidth!==wide){wide=window.innerWidth;if(now.id==="steam")run(now);}});
el("year").textContent=new Date().getFullYear();
