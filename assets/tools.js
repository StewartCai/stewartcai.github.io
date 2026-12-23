/* The calculators. Each one is an entry in TOOLS: fields to fill in, and run(), which returns the result. after() follows once the result is on the page. Needs steam.js. */
"use strict";
var TOOLS=[];
var CATS=[["thermo","Thermodynamics"],["fluids","Fluid mechanics"],["heat","Heat transfer"],["mass","Mass transfer"],["numerical","Numerical methods"],["general","Everyday"]];
function el(id){return document.getElementById(id);}
function s(id){return el(id).value;}
// signs typed with a Chinese keyboard are read like the ordinary ones: １２．５ （ ） ， 。
function plain(t){return t.replace(/[\uff01-\uff5e]/g,function(c){return String.fromCharCode(c.charCodeAt(0)-0xfee0);}).replace(/\u3000/g," ").replace(/\u3002/g,".").replace(/[\u2212\u2013]/g,"-");}
function n(id){var t=plain(el(id).value).trim();if(t==="")return NaN;var x=Number(/^[+-]?\d{1,3}(,\d{3})+(\.\d*)?$/.test(t)?t.replace(/,/g,""):t);if(!isFinite(x))throw new Error("“"+t+"” is not a number.");return x;}
function label(id,t){document.querySelector("label[for="+id+"]").innerHTML=low(t);}
function when(on,ids){ids.forEach(function(k){el(k).closest(".field").hidden=!on;});}                 // show only the fields that matter
function need(){for(var i=0;i<arguments.length;i++){if(!isFinite(arguments[i]))throw new Error("Please fill in all required inputs with valid numbers.");}}
function fmt(x,p){if(typeof x!=="number"||!isFinite(x))return "–";p=p||5;var a=Math.abs(x);if(a!==0&&(a>=1e7||a<1e-4))return x.toExponential(p-1);return String(Number(x.toPrecision(p)));}
function low(t){return t.replace(/([A-Za-zṁ])_([A-Za-z0-9,]+)/g,"$1<sub>$2</sub>");}                 // T_h,in is written with a real subscript
function row(label,value,unit){return "<tr><td>"+low(label)+"</td><td><strong>"+value+"</strong>"+(unit?" "+unit:"")+"</td></tr>";}
function tbl(rows){return "<table class='res'>"+rows.join("")+"</table>";}
function iterTable(head,rows){var h="<div class='scroll'><table class='iter'><tr>"+head.map(function(c){return "<th>"+c+"</th>";}).join("")+"</tr>";rows.forEach(function(r){h+="<tr>"+r.map(function(c){return "<td>"+c+"</td>";}).join("")+"</tr>";});return h+"</table></div>";}
function nums(text){var parts=plain(text).split(/[\s,;\u3001]+/).filter(function(t){return t!=="";});var out=parts.map(Number);out.forEach(function(v,i){if(!isFinite(v))throw new Error("“"+parts[i]+"” is not a number.");});return out;}
function has(o,k){return Object.prototype.hasOwnProperty.call(o,k);}

/* ---------- expression parser (safe, no eval) ---------- */
var FUNCS={sin:Math.sin,cos:Math.cos,tan:Math.tan,asin:Math.asin,acos:Math.acos,atan:Math.atan,atan2:Math.atan2,sinh:Math.sinh,cosh:Math.cosh,tanh:Math.tanh,exp:Math.exp,ln:Math.log,log:Math.log,log10:Math.log10,log2:Math.log2,sqrt:Math.sqrt,cbrt:Math.cbrt,abs:Math.abs,floor:Math.floor,ceil:Math.ceil,round:Math.round,sign:Math.sign,min:Math.min,max:Math.max,pow:Math.pow};
var CONSTS={pi:Math.PI,e:Math.E};
function compile(src,vars){
  src=plain(src).replace(/\*\*/g,"^").replace(/\u2026+/g,"^").replace(/π/g,"pi").replace(/×/g,"*").replace(/÷/g,"/");      // …… is what Shift+6 types on a Chinese keyboard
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
TOOLS.push({id:"steam",cat:"thermo",name:"Steam tables",desc:"Water and steam from 0 to 800 °C and up to 100 MPa, from the IAPWS-IF97 equations. Some states near the critical point, above 165 bar and 350 °C, are not covered.",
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
return "<p class='big' data-bar='"+(byT?fmt(q.p*10)+" bar":t.toFixed(2)+" °C")+", h = "+q.h.toFixed(1)+" kJ/kg'>"+q.name+(q.x>0&&q.x<1?", "+fmt(q.x*100,3)+" % steam":"")+"</p><div class='pair'>"+tbl(rows)+"<figure>"+Steam.diagram({w:Math.min(w,w>560?460:w),h:w>560?380:Math.round(w*0.82),top:top,isobars:[],path:way,states:q.s<=9.5?[{s:q.s,T:q.T}]:[]})+"<figcaption>The white circle is your state. The orange line is water at the same pressure, from cold to hot.</figcaption></figure></div>";}});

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
if(cat==="temperature"&&toK(x,from)<0)throw new Error("Nothing can be that cold. Absolute zero is 0 K, or −273.15 °C.");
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
fields:[["p_fl","Fluid",0,"preset",FLUIDS("p_rho","p_mu")],["p_rho","Density ρ (kg/m³)","998"],["p_mu","Dynamic viscosity μ (Pa·s)","1.002e-3"],["p_mode","Flow given as","V","select",[["V","Velocity V (m/s)"],["Q","Flow rate Q (m³/s)"]]],["p_flow","Velocity V (m/s)","1.5"],["p_D","Inner diameter D (m)","0.05"],["p_L","Pipe length L (m)","50"],["p_mat","Pipe material",0,"preset",ROUGH],["p_eps","Roughness ε (mm)","0.045"],["p_K","Minor losses ΣK (fittings, valves)","0"]],
run:function(){var md=el("p_mode"),was=md.dataset.now||"V",by=md.value;md.dataset.now=by;label("p_flow",by==="V"?"Velocity V (m/s)":"Flow rate Q (m³/s)");
if(was!==by)try{var d0=n("p_D"),a0=Math.PI*d0*d0/4,x0=n("p_flow");if(a0>0&&isFinite(x0))el("p_flow").value=String(Number((by==="Q"?x0*a0:x0/a0).toPrecision(5)));}catch(e){}      // keep the same flow, written in the other unit
var r=n("p_rho"),m=n("p_mu"),x=n("p_flow"),D=n("p_D"),L=n("p_L"),eps=n("p_eps"),K=n("p_K");need(r,m,x,D,L,eps,K);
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
if(th<=tc)throw new Error("The hot inlet must be hotter than the cold inlet. Check the temperatures.");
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

/* ---------- Heat transfer: a solid in a fluid ----------
 * The exact answer for a plate, a long cylinder or a sphere is a series of terms C exp(-z² Fo). Every stretch of π holds exactly one z. */
function bessel(k,x){var M=Math.ceil(x/2)+24,S=0,i,a;for(i=0;i<=M;i++){a=Math.PI*i/M;S+=(i===0||i===M?0.5:1)*Math.cos(k*a-x*Math.sin(a));}return S/M;}
function modes(geo,Bi){
  var f=geo==="plane"?function(z){return z*Math.sin(z)-Bi*Math.cos(z);}:geo==="cyl"?function(z){return z*bessel(1,z)-Bi*bessel(0,z);}:function(z){return (1-Bi)*Math.sin(z)-z*Math.cos(z);},out=[],j,i;
  for(j=0;j<60;j++){
    var a=j*Math.PI+1e-9,b=(j+1)*Math.PI,neg=f(a)<0,z,sn,cs,j0,j1;
    for(i=0;i<50;i++){z=(a+b)/2;if((f(z)<0)===neg)a=z;else b=z;}
    sn=Math.sin(z);cs=Math.cos(z);
    if(geo==="plane")out.push({z:z,C:4*sn/(2*z+Math.sin(2*z)),skin:cs,all:sn/z});
    else if(geo==="cyl"){j0=bessel(0,z);j1=bessel(1,z);out.push({z:z,C:2*j1/(z*(j0*j0+j1*j1)),skin:j0,all:2*j1/z});}
    else out.push({z:z,C:4*(sn-z*cs)/(2*z-Math.sin(2*z)),skin:sn/z,all:3*(sn-z*cs)/(z*z*z)});
  }
  return out;}
// how much of the first temperature difference is left: in the centre, at the surface ("skin") or on average ("all")
function rest(ms,Fo,where){var S=0;ms.forEach(function(m){S+=m.C*Math.exp(-m.z*m.z*Fo)*(where?m[where]:1);});return S;}
function ticks(a,b,want){var p=Math.pow(10,Math.floor(Math.log10((b-a)/want))),q=(b-a)/want/p,d=(q<1.5?1:q<3.5?2:q<7.5?5:10)*p,o=[],v;for(v=Math.ceil(a/d-1e-9)*d;v<=b+d*1e-9;v+=d)o.push(Number(v.toPrecision(10)));return o;}
function unit(t){return t<180?[1,"s"]:t<10800?[60,"min"]:[3600,"h"];}
function dur(t){var u=unit(t);return fmt(t/u[0],3)+" "+u[1];}

/* Temperature against time. c: W, H, lo, hi, end, now and at(t), which returns [centre, surface, simple answer]. The pointer reads the curves through c.mark. */
var curve=null;
function timeChart(c){
  var L=62,U=12,w=c.W-L-16,h=c.H-U-50,un=unit(c.end),X=function(t){return L+t/c.end*w;},Y=function(T){return U+(c.hi-T)/(c.hi-c.lo)*h;},p=["","",""],o="",i,k,t,v;
  ticks(c.lo,c.hi,5).forEach(function(T){o+="<path class='g' d='M"+L+" "+Y(T).toFixed(1)+"h"+w+"'/><text x='"+(L-8)+"' y='"+(Y(T)+5).toFixed(1)+"' text-anchor='end'>"+fmt(T)+"</text>";});
  ticks(0,c.end/un[0],c.W>420?6:4).forEach(function(q){o+="<text x='"+X(q*un[0]).toFixed(1)+"' y='"+(U+h+21)+"' text-anchor='middle'>"+fmt(q)+"</text>";});
  for(i=0;i<=100;i++){t=c.end*i*i/1e4;v=c.at(t);for(k=0;k<3;k++)p[k]+=(i?"L":"M")+X(t).toFixed(1)+" "+Y(v[k]).toFixed(1);}
  o+="<path class='simple' d='"+p[2]+"'/><path class='skin' d='"+p[1]+"'/><path class='mid' d='"+p[0]+"'/><path class='hair'/><circle class='pt b' r='6'/><circle class='pt' r='6'/><text x='"+(L+w)+"' y='"+(c.H-6)+"' text-anchor='end'>Time, "+un[1]+"</text><text transform='translate(14 "+(U+h/2)+") rotate(-90)' text-anchor='middle'>Temperature, °C</text>";
  c.time=function(px){return (px*c.W-L)/w*c.end;};
  c.mark=function(svg,t){t=Math.max(0,Math.min(c.end,t));var v=c.at(t),x=X(t).toFixed(1),d=svg.querySelectorAll("circle");svg.querySelector(".hair").setAttribute("d","M"+x+" "+U+"v"+h);
    [1,0].forEach(function(k,i){d[i].setAttribute("cx",x);d[i].setAttribute("cy",Y(v[k]).toFixed(1));});
    svg.parentNode.querySelector("figcaption").textContent="After "+dur(t)+": centre "+fmt(v[0],4)+" °C, surface "+fmt(v[1],4)+" °C, simple answer "+fmt(v[2],4)+" °C.";};
  curve=c;
  return "<figure><p class='keys'><span><i></i>Centre</span><span><i class='b'></i>Surface</span><span><i class='c'></i>Simple answer</span></p><svg class='ts tc' viewBox='0 0 "+c.W+" "+c.H+"' role='img' aria-label='Temperature against time in the centre and at the surface'>"+o+"</svg><figcaption></figcaption></figure>";}

var SOLIDS=[["Copper",401,8933,385],["Aluminium",237,2702,903],["Carbon steel",60.5,7854,434],["Stainless steel 304",14.9,7900,477],["Glass",1.4,2500,750],["Brick",0.72,1920,835]].map(function(m){return [m[0],{tr_k:m[1],tr_r:m[2],tr_c:m[3]}];}).concat([["Custom",{}]]);
TOOLS.push({id:"transient",cat:"heat",name:"Transient conduction",desc:"How fast a solid warms up or cools down in a fluid. It checks the Biot number, then gives the simple answer and the exact one.",formula:"<i>Bi</i> = <span class='frac'><span><i>h</i> (<i>V</i> / <i>A</i>)</span><span><i>k</i></span></span> &emsp; <i>Fo</i> = <span class='frac'><span><i>α t</i></span><span><i>L</i><sup>2</sup></span></span> &emsp; simple: <span class='frac'><span><i>T</i> − <i>T</i><sub>∞</sub></span><span><i>T<sub>i</sub></i> − <i>T</i><sub>∞</sub></span></span> = <i>e</i><sup> −<i>t</i>/<i>τ</i></sup> &emsp; exact, centre: Σ <i>C<sub>n</sub></i> <i>e</i><sup> −<i>ζ<sub>n</sub></i>²<i>Fo</i></sup>",
fields:[["tr_geo","Shape","plane","select",[["plane","Flat plate, fluid on both sides"],["cyl","Long cylinder"],["sph","Sphere"]]],["tr_L","Half of the thickness L (m)","0.02"],["tr_mat","Material",3,"preset",SOLIDS],["tr_k","Conductivity k (W/m·K)","14.9"],["tr_r","Density ρ (kg/m³)","7900"],["tr_c","Heat capacity c_p (J/kg·K)","477"],["tr_h","Convection coefficient h (W/m²·K)","300"],["tr_Ti","Temperature at the start T_i (°C)","20"],["tr_Tf","Fluid temperature T∞ (°C)","200"],["tr_ask","You want","T","select",[["T","the temperature after some time"],["t","the time to reach a temperature"]]],["tr_x","Time t (s)","300"]],
run:function(){var geo=s("tr_geo"),sel=el("tr_ask"),ask=sel.value;
if((sel.dataset.now||"T")!==ask){sel.dataset.now=ask;el("tr_x").value=ask==="T"?"300":"150";}
label("tr_L",geo==="plane"?"Half of the thickness L (m)":"Radius r₀ (m)");label("tr_x",ask==="T"?"Time t (s)":"Temperature to reach in the centre (°C)");
var L=n("tr_L"),k=n("tr_k"),r=n("tr_r"),c=n("tr_c"),h=n("tr_h"),Ti=n("tr_Ti"),Tf=n("tr_Tf"),x=n("tr_x");need(L,k,r,c,h,Ti,Tf,x);
if(L<=0||k<=0||r<=0||c<=0||h<=0)throw new Error("Size, conductivity, density, heat capacity and h must be positive.");
if(Ti===Tf)throw new Error("The solid and the fluid are equally hot, so nothing changes.");
var a=k/(r*c),Lc=L/(geo==="plane"?1:geo==="cyl"?2:3),Bi=h*Lc/k,tau=r*c*Lc/h,ms=modes(geo,Math.max(h*L/k,1e-5)),z2=ms[0].z*ms[0].z,C1=ms[0].C,T=function(q){return Tf+(Ti-Tf)*q;},goal=(x-Tf)/(Ti-Tf),Fo,i;
if(ask==="T"){if(x<0)throw new Error("The time cannot be negative.");Fo=a*x/(L*L);if(Fo<1e-3)throw new Error("That is too early for this method. The heat has hardly entered the solid, so use a longer time.");}
else{if(!(goal>0&&goal<1))throw new Error("Choose a temperature between "+fmt(Ti)+" °C at the start and "+fmt(Tf)+" °C in the fluid.");
  var lo=Math.log(1e-3),hi=Math.log(Math.log(4/goal)/z2+0.01);for(i=0;i<60;i++){Fo=Math.exp((lo+hi)/2);if(rest(ms,Fo)>goal)lo=Math.log(Fo);else hi=Math.log(Fo);}}
var t=Fo*L*L/a,rows=[row("Centre",fmt(T(rest(ms,Fo))),"°C"),row("Surface",fmt(T(rest(ms,Fo,"skin"))),"°C"),ask==="T"?row("Simple (lumped) answer",fmt(T(Math.exp(-t/tau))),"°C"):row("Simple (lumped) answer",fmt(-tau*Math.log(goal),4),"s"),
row("Biot number Bi",fmt(Bi,3)+(Bi<0.1?", below 0.1: the simple answer is fine":", above 0.1: the simple answer is off")),row("Fourier number Fo",fmt(Fo,4)),row("First term of the series: ζ₁ and C₁",fmt(ms[0].z,4)+" and "+fmt(C1,5))];
if(Fo>0.2)rows.push(row("Centre from that one term",fmt(T(C1*Math.exp(-z2*Fo))),"°C"));
rows.push(row("Time constant τ = ρ c_p V / (h A)",fmt(tau,4),"s"),row(Tf>Ti?"Heat taken in, of all it can take in":"Heat given off, of all it can give off",fmt((1-rest(ms,Fo,"all"))*100,3),"%"));
var w=Math.max(300,Math.min(700,el("res-transient").clientWidth||620));
return "<p class='big'>"+(ask==="T"?"Centre <strong>"+fmt(T(rest(ms,Fo)),4)+" °C</strong>, surface <strong>"+fmt(T(rest(ms,Fo,"skin")),4)+" °C</strong>":"t = <strong>"+fmt(t,4)+" s</strong>"+(t>=180?", which is "+dur(t):""))+"</p><div class='pair'>"+tbl(rows)+timeChart({W:w>560?460:w,H:w>560?360:Math.round(w*0.85),lo:Math.min(Ti,Tf),hi:Math.max(Ti,Tf),now:t,end:Math.max(Math.log(C1/0.04)/z2,Fo*1.1)*L*L/a,
at:function(t){var F=a*t/(L*L),G=Math.max(F,1e-3),q=rest(ms,G,"skin");return [T(F<G?1:rest(ms,G)),T(F<G?1-(1-q)*Math.sqrt(F/G):q),T(Math.exp(-t/tau))];}})+"</div><p class='note'>The exact answer adds up the series for this shape. The one-term answer is the one from the charts and tables in a textbook, and it holds when Fo is above 0.2.</p>";},
after:function(){curve.mark(document.querySelector("#res-transient svg"),curve.now);}});

/* ---------- Heat transfer: Nusselt numbers ----------
 * With the Schmidt number in place of Pr, the same formulas for forced flow give the Sherwood number. */
function nusselt(kind,Re,Pr,mass,up){var N,f,w="",also=[],R=Math.sqrt(Re),P=Math.cbrt(Pr),e=up?0.4:0.3;
  if(kind==="pipe"){
    if(Re<2300)return {N:3.66,how:"laminar and fully developed, with one "+(mass?"concentration":"temperature")+" on the whole wall",also:[["With the same flux on the whole wall",4.36]],w:""};
    f=Math.pow(0.79*Math.log(Re)-1.64,-2);N=f/8*(Re-1000)*Pr/(1+12.7*Math.sqrt(f/8)*(P*P-1));
    if(Re>=1e4)also.push(mass?["With 0.023 Re<sup>0.83</sup> Sc<sup>1/3</sup>",0.023*Math.pow(Re,0.83)*P]:["With Dittus–Boelter, 0.023 Re<sup>0.8</sup> Pr<sup>"+e+"</sup>",0.023*Math.pow(Re,0.8)*Math.pow(Pr,e)]);
    if(Re<3000)w="Between Re = 2300 and 3000 the flow switches back and forth, so this number is uncertain.";else if(Re>5e6)w="This formula is meant for Re up to 5 million.";
    return {N:N,how:"Gnielinski, turbulent flow in a smooth pipe",also:also,w:w};}
  if(kind==="plate"){
    if(Re<=5e5)return {N:0.664*R*P,how:"laminar along the whole plate, 0.664 Re<sup>1/2</sup> "+(mass?"Sc":"Pr")+"<sup>1/3</sup>",also:[["At the far end only",0.332*R*P]],w:""};
    f=0.037*Math.pow(Re,0.8);
    return {N:(f-871)*P,how:"laminar at first, turbulent after Re = 500 000",also:[["If it is turbulent from the front edge",f*P]],w:Re>1e8?"This formula is meant for Re up to 100 million.":""};}
  if(kind==="cyl")return {N:0.3+0.62*R*P/Math.pow(1+Math.pow(0.4/Pr,2/3),0.25)*Math.pow(1+Math.pow(Re/282000,0.625),0.8),how:"Churchill–Bernstein",also:[],w:Re*Pr<0.2?"This formula is meant for a product Re · "+(mass?"Sc":"Pr")+" above 0.2.":""};
  N=2+0.6*R*P;f=2+(0.4*R+0.06*Math.pow(Re,2/3))*Math.pow(Pr,0.4);
  return mass?{N:N,how:"Ranz–Marshall, 2 + 0.6 Re<sup>1/2</sup> Sc<sup>1/3</sup>",also:[],w:""}:{N:f,how:"Whitaker, without the viscosity correction",also:[["With Ranz–Marshall, 2 + 0.6 Re<sup>1/2</sup> Pr<sup>1/3</sup>",N]],w:Re<3.5||Re>8e4?"Whitaker is meant for Re from 3.5 to 80 000.":""};}
function natural(kind,Ra,Pr){var wall=kind==="vplate";return {N:Math.pow((wall?0.825:0.6)+0.387*Math.pow(Ra,1/6)/Math.pow(1+Math.pow((wall?0.492:0.559)/Pr,9/16),8/27),2),how:"Churchill–Chu",also:[],w:Ra>1e12?"This formula is meant for Ra up to 10<sup>12</sup>.":""};}
var SIZE={pipe:"Inside diameter D (m)",plate:"Length L (m)",cyl:"Diameter D (m)",sph:"Diameter D (m)",vplate:"Height L (m)",hcyl:"Outside diameter D (m)"};
var FILM=[["Water, 20 °C",998,"1.002e-3",0.598,7.01,"2.07e-4"],["Water, 60 °C",983,"4.66e-4",0.651,3,"5.23e-4"],["Air, 20 °C, 1 atm",1.204,"1.825e-5",0.02514,0.7309,"3.41e-3"],["Air, 100 °C, 1 atm",0.9458,"2.181e-5",0.03095,0.7111,"2.68e-3"]].map(function(f){return [f[0],{cv_r:f[1],cv_m:f[2],cv_k:f[3],cv_Pr:f[4],cv_b:f[5]}];}).concat([["Custom",{}]]);
TOOLS.push({id:"conv",cat:"heat",name:"Convection coefficient",desc:"The Nusselt number and h for common shapes, with a fan or pump or without one. It picks the formula and warns you when you leave its range.",formula:"<i>h</i> = <span class='frac'><span><i>Nu k</i></span><span><i>L</i></span></span> &emsp; <i>Re</i> = <span class='frac'><span><i>ρVL</i></span><span><i>μ</i></span></span> &emsp; <i>Ra</i> = <span class='frac'><span><i>g β</i> Δ<i>T L</i><sup>3</sup></span><span><i>ν α</i></span></span>",
fields:[["cv_case","Situation","pipe","select",[["pipe","Forced: inside a pipe"],["plate","Forced: along a flat plate"],["cyl","Forced: across a cylinder"],["sph","Forced: around a sphere"],["vplate","Natural: vertical wall"],["hcyl","Natural: horizontal pipe"]]],["cv_fl","Fluid",0,"preset",FILM],["cv_r","Density ρ (kg/m³)","998"],["cv_m","Dynamic viscosity μ (Pa·s)","1.002e-3"],["cv_k","Conductivity k (W/m·K)","0.598"],["cv_Pr","Prandtl number Pr","7.01"],["cv_b","Thermal expansion β (1/K)","2.07e-4"],["cv_V","Velocity V (m/s)","1.5"],["cv_L","Inside diameter D (m)","0.05"],["cv_dT","Surface minus fluid temperature (K)","20"]],
run:function(){var c=s("cv_case"),free=c==="vplate"||c==="hcyl";when(!free,["cv_V"]);when(free,["cv_b"]);label("cv_L",SIZE[c]);
var r=n("cv_r"),m=n("cv_m"),k=n("cv_k"),Pr=n("cv_Pr"),L=n("cv_L"),dT=n("cv_dT"),x=n(free?"cv_b":"cv_V"),X,o;need(r,m,k,Pr,L,dT,x);
if(r<=0||m<=0||k<=0||Pr<=0||L<=0||x<=0)throw new Error("Everything except the temperature difference must be positive.");
if(free){if(dT===0)throw new Error("Without a temperature difference nothing moves, so there is no natural convection.");X=9.81*x*Math.abs(dT)*L*L*L*r*r*Pr/(m*m);o=natural(c,X,Pr);}
else{X=r*x*L/m;o=nusselt(c,X,Pr,false,dT>0);}
var h=o.N*k/L,rows=[row("Nusselt number Nu",fmt(o.N,4)),row(free?"Rayleigh number Ra":"Reynolds number Re",fmt(X)),row("Formula",o.how)];
o.also.forEach(function(q){rows.push(row(q[0],"Nu = "+fmt(q[1],4)+", h = "+fmt(q[1]*k/L,4)));});
rows.push(row("Heat flux q″ = h (T_s − T∞)",fmt(h*dT,4),"W/m²"));
return "<p class='big'>h = <strong>"+fmt(h,4)+" W/(m² K)</strong></p>"+(o.w?"<p class='warn'>"+o.w+"</p>":"")+tbl(rows)+"<p class='note'>Take the fluid properties halfway between the surface and the fluid temperature. For a pipe, take them at the average temperature of the fluid. Formulas like these are good to about ±20 %.</p>";}});

/* ---------- Mass transfer ---------- */
var RU=8.314462618;
function pairs(D,M){return [["Water vapour in air, 25 °C","2.6e-5",18.02],["CO₂ in air, 25 °C","1.6e-5",44.01],["Ammonia in air, 25 °C","2.8e-5",17.03],["Ethanol vapour in air, 25 °C","1.2e-5",46.07],["Oxygen in water, 25 °C","2.4e-9",32]].map(function(p){var o={};o[D]=p[1];o[M]=p[2];return [p[0],o];}).concat([["Custom",{}]]);}
TOOLS.push({id:"diffusion",cat:"mass",name:"Diffusion",desc:"Steady diffusion through a layer: evaporation through still air, two gases that swap places, or something dissolved in a liquid or a solid.",formula:"still gas: <i>N<sub>A</sub></i> = <span class='frac'><span><i>D P</i></span><span><i>R T L</i></span></span> ln <span class='frac'><span><i>P</i> − <i>p</i><sub>A,2</sub></span><span><i>P</i> − <i>p</i><sub>A,1</sub></span></span> &emsp; swap: <i>N<sub>A</sub></i> = <span class='frac'><span><i>D</i> (<i>p</i><sub>A,1</sub> − <i>p</i><sub>A,2</sub>)</span><span><i>R T L</i></span></span>",
fields:[["df_case","Situation","still","select",[["still","Evaporation into still gas"],["swap","Two gases that swap places"],["thin","Dissolved, in liquid or solid"]]],["df_pair","A in B",0,"preset",pairs("df_D","df_M")],["df_D","Diffusivity D (m²/s)","2.6e-5"],["df_L","Thickness of the layer L (m)","0.1"],["df_T","Temperature (°C)","25"],["df_P","Total pressure P (kPa)","101.325"],["df_p1","Partial pressure p_A,1 (kPa)","3.17"],["df_p2","Partial pressure p_A,2 (kPa)","0"],["df_c1","Concentration c_A,1 (mol/m³)","1"],["df_c2","Concentration c_A,2 (mol/m³)","0"],["df_M","Molar mass of A (g/mol)","18.02"],["df_A","Area (m²)","1"]],
run:function(){var sel=el("df_case"),c=sel.value,gas=c!=="thin",was=sel.dataset.now||"still";
if(was!==c){sel.dataset.now=c;if(!gas&&Number(s("df_pair"))<4)pick(this,"df_pair",4);else if(was==="thin"&&s("df_pair")==="4")pick(this,"df_pair",0);}
when(gas,["df_T","df_P","df_p1","df_p2"]);when(!gas,["df_c1","df_c2"]);
var D=n("df_D"),L=n("df_L"),M=n("df_M"),A=n("df_A"),rows=[],N;need(D,L,M,A);if(D<=0||L<=0||M<=0||A<=0)throw new Error("Diffusivity, thickness, molar mass and area must be positive.");
if(gas){if(s("df_pair")==="4")throw new Error("Oxygen in water is not a gas mixture. For the situation, choose “Dissolved, in liquid or solid”.");
  var T=n("df_T")+273.15,P=n("df_P"),p1=n("df_p1"),p2=n("df_p2");need(T,P,p1,p2);if(T<=0||P<=0||p1<0||p2<0)throw new Error("Pressures cannot be negative, and the temperature must be above −273.15 °C.");
  if(p1>=P||p2>=P)throw new Error("A partial pressure must be lower than the total pressure. When they are equal, the liquid boils.");
  N=D*(p1-p2)*1000/(RU*T*L);
  if(c==="still"){var b1=P-p1,b2=P-p2,bm=Math.abs(b2-b1)<1e-9*P?b1:(b2-b1)/Math.log(b2/b1);rows.push(row("Without the drift (equimolar)",fmt(N,4),"mol/(m² s)"),row("The drift makes it larger by P/p_BM",fmt(P/bm,4)));N*=P/bm;}}
else{var c1=n("df_c1"),c2=n("df_c2");need(c1,c2);if(c1<0||c2<0)throw new Error("Concentrations cannot be negative.");N=D*(c1-c2)/L;}
rows.unshift(row("Flux of A",fmt(N,4),"mol/(m² s)"),row("Mass flux",fmt(N*M*3600,4),"g/(m² h)"),row("Through the whole area",fmt(N*M*3600*A,4),"g/h"));
return "<p class='big'>N<sub>A</sub> = <strong>"+fmt(N,4)+" mol/(m² s)</strong></p>"+tbl(rows)+(N<0?"<p class='note'>The minus sign means that A moves from side 2 to side 1.</p>":"")+(c==="still"?"<p class='note'>Side 1 is the surface of the liquid. There, take the vapour pressure at the temperature of the liquid. The vapour also drags the gas along, and that is the drift.</p>":"");}});

TOOLS.push({id:"masscoef",cat:"mass",name:"Mass transfer coefficient",desc:"How fast something leaves a surface into a moving fluid. The formulas are the ones for heat, with Sh in place of Nu and Sc in place of Pr.",formula:"<i>k<sub>c</sub></i> = <span class='frac'><span><i>Sh D</i></span><span><i>L</i></span></span> &emsp; <i>N</i> = <i>k<sub>c</sub></i> ( <i>c<sub>s</sub></i> − <i>c</i><sub>∞</sub> ) &emsp; <span class='frac'><span><i>h</i></span><span><i>k<sub>c</sub></i></span></span> = <i>ρ c<sub>p</sub></i> <i>Le</i><sup> 2/3</sup>",
fields:[["mc_case","Surface","plate","select",[["pipe","Inside of a pipe"],["plate","Flat surface"],["cyl","Cylinder, flow across it"],["sph","Sphere or drop"],["known","I know h (Chilton–Colburn)"]]],["mc_what","What leaves the surface","wet","select",[["wet","Water, into humid air"],["conc","I know the concentrations"]]],["mc_fl","Fluid",0,"preset",[["Air, 20 °C, 1 atm",{mc_r:1.204,mc_m:"1.825e-5",mc_cp:1007,mc_k:0.02514}],["Water, 20 °C",{mc_r:998,mc_m:"1.002e-3",mc_cp:4182,mc_k:0.598}],["Custom",{}]]],["mc_r","Density ρ (kg/m³)","1.204"],["mc_m","Dynamic viscosity μ (Pa·s)","1.825e-5"],["mc_cp","Heat capacity c_p (J/kg·K)","1007"],["mc_k","Conductivity k (W/m·K)","0.02514"],["mc_h","Convection coefficient h (W/m²·K)","20"],["mc_V","Velocity V (m/s)","2"],["mc_L","Length L (m)","0.5"],["mc_pair","A in B",0,"preset",pairs("mc_D","mc_M")],["mc_D","Diffusivity D (m²/s)","2.6e-5"],["mc_Ts","Temperature of the wet surface (°C)","20"],["mc_Ta","Air temperature (°C)","25"],["mc_RH","Relative humidity of the air (%)","50"],["mc_c1","Concentration at the surface (mol/m³)","1"],["mc_c2","Concentration in the fluid (mol/m³)","0"],["mc_M","Molar mass of A (g/mol)","18.02"]],
run:function(){var c=s("mc_case"),known=c==="known",sel=el("mc_what"),wet=sel.value==="wet";
if((sel.dataset.now||"wet")!==sel.value){sel.dataset.now=sel.value;if(wet){pick(this,"mc_fl",0);pick(this,"mc_pair",0);}else if(s("mc_fl")==="1"&&Number(s("mc_pair"))<4)pick(this,"mc_pair",4);}
var fl=el("mc_fl"),pr=el("mc_pair");      // the substance and the fluid belong together: a choice of one also sets the other
if(pr.dataset.now!==pr.value){if(pr.value==="4")pick(this,"mc_fl",1);else if(Number(pr.value)<4&&fl.value==="1")pick(this,"mc_fl",0);}
else if(fl.dataset.now!==fl.value&&!wet){if(fl.value==="1"&&Number(pr.value)<4)pick(this,"mc_pair",4);else if(fl.value==="0"&&pr.value==="4")pick(this,"mc_pair",0);}
pr.dataset.now=pr.value;fl.dataset.now=fl.value;
if(wet&&fl.value==="1")throw new Error("Water evaporates into air, so choose air as the fluid. For something that dissolves in water, choose “I know the concentrations”.");
when(!known,["mc_m","mc_V","mc_L"]);when(known,["mc_h","mc_cp","mc_k"]);when(wet,["mc_Ts","mc_Ta","mc_RH"]);when(!wet,["mc_pair","mc_c1","mc_c2","mc_M"]);if(!known)label("mc_L",SIZE[c]);
var r=n("mc_r"),D=n("mc_D"),kc,rows,o={w:""};need(r,D);if(r<=0||D<=0)throw new Error("Density and diffusivity must be positive.");
if(known){var h=n("mc_h"),cp=n("mc_cp"),k=n("mc_k");need(h,cp,k);if(h<=0||cp<=0||k<=0)throw new Error("h, c_p and k must be positive.");var Le=k/(r*cp*D);kc=h/(r*cp*Math.pow(Le,2/3));rows=[row("Mass transfer coefficient k_c",fmt(kc,4),"m/s"),row("Lewis number Le = α/D",fmt(Le,4))];}
else{var m=n("mc_m"),V=n("mc_V"),L=n("mc_L");need(m,V,L);if(m<=0||V<=0||L<=0)throw new Error("Viscosity, velocity and size must be positive.");var Re=r*V*L/m,Sc=m/(r*D);o=nusselt(c,Re,Sc,true);kc=o.N*D/L;
  rows=[row("Mass transfer coefficient k_c",fmt(kc,4),"m/s"),row("Sherwood number Sh",fmt(o.N,4)),row("Reynolds number Re",fmt(Re)),row("Schmidt number Sc",fmt(Sc,4)),row("Formula",o.how)];o.also.forEach(function(q){rows.push(row(q[0],"Sh = "+fmt(q[1],4)+", k<sub>c</sub> = "+fmt(q[1]*D/L,4)));});}
var c1,c2,M,N,G,big="k<sub>c</sub> = <strong>"+fmt(kc,4)+" m/s</strong>";
if(wet){var Ts=n("mc_Ts"),Ta=n("mc_Ta"),RH=n("mc_RH");need(Ts,Ta,RH);if(Ts<0||Ta<0||Ts>=100||Ta>=100)throw new Error("Both temperatures must be between 0 and 100 °C.");if(RH<0||RH>100)throw new Error("The humidity must be between 0 and 100 %.");
  var vap=function(t){return Steam.psat(t+273.15)*1e6/(RU*(t+273.15));};c1=vap(Ts);c2=RH/100*vap(Ta);M=18.015;}
else{c1=n("mc_c1");c2=n("mc_c2");M=n("mc_M");need(c1,c2,M);if(c1<0||c2<0||M<=0)throw new Error("Concentrations cannot be negative, and the molar mass must be positive.");}
N=kc*(c1-c2);G=N*M*3.6;
if(wet){rows.push(row("Water vapour at the surface",fmt(c1,4),"mol/m³"),row("Water vapour in the air",fmt(c2,4),"mol/m³"));big+=", <strong>"+fmt(Math.abs(G),3)+" kg/(m² h)</strong> "+(N<0?"condenses":"evaporates");}
rows.push(row("Flux N",fmt(N,4),"mol/(m² s)"),row("Mass flux",fmt(G,4),"kg/(m² h)"));
if(wet){var ps=Steam.psat(Math.max(Ts,0.01)+273.15),fg=Steam.px(ps,1).h-Steam.px(ps,0).h;rows.push(row(N<0?"Heat that the condensation gives":"Heat that the evaporation takes",fmt(Math.abs(G)/3.6*fg,4),"W/m²"));}
return "<p class='big'>"+big+"</p>"+(o.w?"<p class='warn'>"+o.w+"</p>":"")+tbl(rows)+"<p class='note'>"+(wet?"One kilogram of water on one square metre is a layer of one millimetre. ":"")+"This holds for low concentrations, and formulas like these are good to about ±20 %.</p>";}});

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
function pick(t,id,i){var map=t.fields.filter(function(x){return x[0]===id;})[0][4][i][1];el(id).value=String(i);Object.keys(map).forEach(function(k){el(k).value=map[k];});}      // a choice like “Water, 20 °C” fills in several fields
function run(t){var r=el("res-"+t.id);try{r.innerHTML=t.run();r.classList.remove("err");if(t.after)t.after();}catch(e){r.textContent=e.message;r.classList.add("err");}look();}

/* While the result is below the screen, a bar at the bottom keeps the main number in view. */
var peek=document.createElement("button");peek.type="button";peek.className="peek";peek.hidden=true;peek.innerHTML="<span></span><b>Full result</b>";document.body.appendChild(peek);
function gist(r){var b=r.classList.contains("err")?r:r.querySelector(".big");if(b)return b.dataset.bar||b.textContent;
  var rows=[].slice.call(r.querySelectorAll("table.res tr")),key=rows.filter(function(x){return /\(solved\)/.test(x.textContent);});
  return (key.length?key:rows.slice(0,3)).map(function(x){return x.cells[0].textContent.replace(" (solved)","").trim()+" "+x.cells[1].textContent;}).join(" · ");}
function look(){if(!now)return;var r=el("res-"+now.id),vv=window.visualViewport,end=vv?vv.offsetTop+vv.height:window.innerHeight,foot;
  peek.hidden=r.getBoundingClientRect().top<end-80;if(peek.hidden)return;
  peek.firstChild.textContent=gist(r);peek.classList.toggle("bad",r.classList.contains("err"));
  peek.style.transform="";foot=peek.getBoundingClientRect().bottom;if(vv&&vv.scale<1.05&&foot>end+1)peek.style.transform="translateY("+(end-foot)+"px)";}      // on a phone, sit above the keyboard and not behind it
peek.addEventListener("click",function(){if(document.activeElement)document.activeElement.blur();el("res-"+now.id).scrollIntoView({block:"start",behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"});});
window.addEventListener("scroll",look,{passive:true});
if(window.visualViewport)["resize","scroll"].forEach(function(k){window.visualViewport.addEventListener(k,look);});

var main=el("tools");
main.addEventListener("pointermove",function(e){var g=e.target.closest("svg.tc"),r;if(g&&curve){r=g.getBoundingClientRect();curve.mark(g,curve.time((e.clientX-r.left)/r.width));}});
main.addEventListener("pointerout",function(e){var g=e.target.closest("svg.tc");if(g&&curve&&!g.contains(e.relatedTarget))curve.mark(g,curve.now);});
TOOLS.forEach(function(t){
  main.insertAdjacentHTML("beforeend","<section class='tool' id='tool-"+t.id+"' hidden><h2>"+t.name+"</h2><p class='desc'>"+t.desc+"</p>"+(t.formula?"<p class='eq'>"+t.formula.split(" &emsp; ").map(function(q){return "<span class='one'>"+q+"</span>";}).join(" ")+"</p>":"")+"<div class='fields'>"+t.fields.map(fieldHTML).join("")+"</div><div class='result' id='res-"+t.id+"'></div></section>");
  var sec=el("tool-"+t.id);
  var h=function(ev){var tg=ev.target;
    if(tg.dataset&&tg.dataset.preset){if(ev.type==="change")pick(t,tg.id,Number(tg.value));}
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
  var side=document.querySelector(".side"),at=list.querySelector("[aria-current]").offsetTop;if(at<side.scrollTop||at>side.scrollTop+side.clientHeight-40)side.scrollTop=at-side.clientHeight/2;      // on a low screen the list scrolls on its own
  if(!shown[now.id]){run(now);shown[now.id]=true;}else look();}
menu.addEventListener("change",function(){location.hash=menu.value;});
window.addEventListener("hashchange",function(){show(location.hash.slice(1));window.scrollTo(0,0);look();});
show(location.hash.slice(1));
var wide=window.innerWidth;window.addEventListener("resize",function(){if(window.innerWidth!==wide){wide=window.innerWidth;if(now.id==="steam"||now.id==="transient")run(now);}look();});
el("year").textContent=new Date().getFullYear();
