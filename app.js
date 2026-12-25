"use strict";
const pagesMode = window.MARKET_DEPLOYMENT === "pages";
if(pagesMode) document.querySelector(".top-status span:last-child").textContent="静态快照";
function endpoint(name,force=false) {
  if(pagesMode) return "./data/"+name+".json"+(force?"?v="+Date.now():"");
  return "/api/"+name+(force?"?force=1":"");
}
const state = {
  tab: location.hash === "#funds" ? "funds" : "fx",
  selected: {fx:"CNY=X", funds:"513100.SS"},
  period: {fx:1, funds:1}, filter:"全部",
  valuations:null, valuationBusy:false, valuationAttempt:0, valuationError:"", meta:null,
  data:{fx:[],funds:[]}, busy:{fx:false,funds:false},
  error:{fx:"",funds:""}, attempt:{fx:0,funds:0}
};
const main = document.querySelector("#main");
const icons = {
  refresh:'<path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.5 9A7 7 0 0 1 18 6l2 6M4 12l2 6a7 7 0 0 0 12.5-3"/>',
  chart:'<path d="M3 19h18M5 15l5-5 4 3 6-8"/>'
};
function icon(name) {return '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">'+icons[name]+'</svg>'}
function esc(v) {return String(v ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function fmt(v, digits=4) {return Number.isFinite(v) ? v.toLocaleString("en-US",{minimumFractionDigits:digits,maximumFractionDigits:digits}) : "—"}
function price(v, fund=false) {
  if (!Number.isFinite(v)) return "—";
  return fmt(v, fund ? 3 : v < 0.1 ? 5 : 4);
}
function pct(v) {return Number.isFinite(v) ? (v>0?"+":v<0?"−":"") + Math.abs(v).toFixed(2)+"%" : "—"}
function tone(v) {return v>0?"up":v<0?"down":"flat"}
function beijing(value, short=false) {
  if (!value) return "—";
  const d=new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("zh-CN",{timeZone:"Asia/Shanghai",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",...(short?{}:{second:"2-digit"}),hourCycle:"h23"}).format(d);
}
function quoteLabel(item, short=false) {
  if(pagesMode) return item?.quoteDate ? esc(item.quoteDate)+"（ECB 日期）" : "不可用";
  return beijing(item?.quoteTime,short);
}
function cutoff(date,months) {
  const d=new Date(date+"T00:00:00Z"), day=d.getUTCDate();
  d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth()-months);
  const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();
  d.setUTCDate(Math.min(day,last)); return d.toISOString().slice(0,10);
}
function windowPoints(item,months) {
  if (!item?.points?.length) return [];
  const end=item.points[item.points.length-1].date, start=cutoff(end,months);
  return item.points.filter(p=>p.date>=start);
}
function performance(item,months) {
  const p=windowPoints(item,months);
  return p.length>1 ? (p[p.length-1].value/p[0].value-1)*100 : null;
}
function coverage(item,months) {
  const p=windowPoints(item,months);
  if(!p.length) return {complete:false, label:"暂无历史"};
  const end=p[p.length-1].date, start=p[0].date;
  const target=Date.parse(cutoff(end,months));
  const minimum=months>12 ? months/12*200 : 2;
  const complete=p.length>=minimum && Date.parse(start)<=target+14*86400000;
  return {complete, label:start+" 至 "+end+" · "+p.length+" 个日度点"};
}
function periodCell(item,months) {
  if(item?.status==="unavailable") return '<td class="muted">不可用</td>';
  const c=coverage(item,months), v=performance(item,months);
  if(!c.complete) return '<td class="muted coverage-cell">覆盖不足<small>'+esc(c.label)+'</small></td>';
  return '<td class="num '+tone(v)+'">'+pct(v)+'</td>';
}
function spark(item) {
  const p=windowPoints(item,1);
  if (p.length<2) return '<svg class="spark" viewBox="0 0 100 30"></svg>';
  const min=Math.min(...p.map(x=>x.value)), max=Math.max(...p.map(x=>x.value)), span=max-min||1;
  const pts=p.map((x,i)=>[(i/(p.length-1)*100).toFixed(2),(27-(x.value-min)/span*23).toFixed(2)]);
  const color=p[p.length-1].value>=p[0].value?"#c94c49":"#087d70";
  return '<svg class="spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><path d="M0 30 L'+pts.map(x=>x.join(" ")).join(" L")+' L100 30Z" fill="'+color+'" opacity=".07"/><path d="M'+pts.map(x=>x.join(" ")).join(" L")+'" fill="none" stroke="'+color+'" stroke-width="1.7" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/></svg>';
}
function chartMarkup(item,months,fund) {
  const p=windowPoints(item,months);
  if (p.length<2) return '<div class="loading">暂无足够的历史数据</div>';
  const W=760,H=270,L=70,R=18,T=15,B=37, w=W-L-R,h=H-T-B;
  const values=p.map(x=>x.value), low=Math.min(...values), high=Math.max(...values);
  const pad=(high-low)*.12 || high*.005 || .01, min=low-pad,max=high+pad;
  const start=Date.parse(p[0].date), end=Date.parse(p[p.length-1].date);
  const coords=p.map(x=>[L+(Date.parse(x.date)-start)/(end-start||1)*w,T+(max-x.value)/(max-min)*h]);
  const line=coords.map((c,i)=>(i?"L":"M")+c[0].toFixed(2)+" "+c[1].toFixed(2)).join(" ");
  const area=line+" L"+coords[coords.length-1][0].toFixed(2)+" "+(T+h)+" L"+L+" "+(T+h)+"Z";
  let grid="";
  for (let i=0;i<=4;i++) {
    const y=T+h*i/4, v=max-(max-min)*i/4;
    grid+='<line x1="'+L+'" x2="'+(W-R)+'" y1="'+y+'" y2="'+y+'" stroke="#e5eaf2" stroke-dasharray="3 4"/><text x="'+(L-10)+'" y="'+(y+4)+'" text-anchor="end" fill="#69768a" font-size="11">'+price(v,fund)+'</text>';
  }
  for (let i=0;i<=4;i++) {
    const index=Math.round((p.length-1)*i/4), x=coords[index][0];
    grid+='<text x="'+x+'" y="'+(H-9)+'" text-anchor="'+(i===0?"start":i===4?"end":"middle")+'" fill="#69768a" font-size="11">'+p[index].date.slice(months>12?2:5)+'</text>';
  }
  return '<div class="chart-wrap" id="chart-wrap"><svg id="price-chart" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="所选时段价格走势图"><defs><linearGradient id="area-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="#426bf0" stop-opacity=".23"/><stop offset="100%" stop-color="#426bf0" stop-opacity=".015"/></linearGradient></defs>'+grid+'<path d="'+area+'" fill="url(#area-fill)"/><path d="'+line+'" fill="none" stroke="#315fe4" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/><g id="crosshair" visibility="hidden"><line id="cross-line" y1="'+T+'" y2="'+(T+h)+'" stroke="#7890c7" stroke-dasharray="4 3"/><circle id="cross-dot" r="4.5" fill="#315fe4" stroke="white" stroke-width="2"/></g></svg><div class="tooltip" id="chart-tooltip"></div></div>';
}
function bindChart(item,months,fund) {
  const svg=document.querySelector("#price-chart"), wrap=document.querySelector("#chart-wrap");
  if (!svg || !wrap) return;
  const p=windowPoints(item,months), W=760,H=270,L=70,R=18,T=15,h=218;
  const lo=Math.min(...p.map(x=>x.value)),hi=Math.max(...p.map(x=>x.value)),pad=(hi-lo)*.12||hi*.005||.01;
  const min=lo-pad,max=hi+pad,start=Date.parse(p[0].date),end=Date.parse(p[p.length-1].date);
  const coords=p.map(x=>[L+(Date.parse(x.date)-start)/(end-start||1)*(W-L-R),T+(max-x.value)/(max-min)*h]);
  const cross=svg.querySelector("#crosshair"),line=svg.querySelector("#cross-line"),dot=svg.querySelector("#cross-dot"),tip=wrap.querySelector(".tooltip");
  svg.addEventListener("pointermove",e=>{
    const rect=svg.getBoundingClientRect(), x=(e.clientX-rect.left)/rect.width*W;
    let best=0; for(let i=1;i<coords.length;i++) if(Math.abs(coords[i][0]-x)<Math.abs(coords[best][0]-x)) best=i;
    const [cx,cy]=coords[best];
    cross.setAttribute("visibility","visible"); line.setAttribute("x1",cx);line.setAttribute("x2",cx);
    dot.setAttribute("cx",cx);dot.setAttribute("cy",cy);
    tip.innerHTML=esc(p[best].date)+"<br><b>"+price(p[best].value,fund)+"</b>";
    tip.style.display="block";
    const wr=wrap.getBoundingClientRect();
    tip.style.left=Math.max(0,Math.min(wr.width-tip.offsetWidth,cx/W*rect.width+10))+"px";
    tip.style.top=Math.max(0,cy/H*rect.height-tip.offsetHeight-8)+"px";
  });
  svg.addEventListener("pointerleave",()=>{cross.setAttribute("visibility","hidden");tip.style.display="none"});
}
function hero(fund,items) {
  const times=items.filter(x=>x.fetchedAt).map(x=>x.fetchedAt).sort();
  const last=times.length?times[times.length-1]:null;
  const timing=pagesMode?"计划每小时生成快照<br>快照生成 "+beijing(state.meta?.generatedAt,true):"每 60 秒检查更新<br>最近成功获取 "+beijing(last,true);
  return '<section class="hero"><div><div class="eyebrow">'+(fund?"FUND MONITOR":"CURRENCY MONITOR")+'</div><h1>'+(fund?"核心基金监控":"人民币汇率走势")+'</h1><p class="subtitle">'+(fund?"跟踪纳斯达克 100、恒生科技及中国主要指数的场内 ETF。":"查看人民币对主要货币的走势与区间表现。报价单位为每 1 单位外币折合人民币。")+'</p></div><div class="refresh-area"><div class="refresh-text">'+timing+'（北京）</div><button class="refresh-btn" data-action="refresh" '+(state.busy[state.tab]?"disabled":"")+'>'+icon("refresh")+(state.busy[state.tab]?"获取中":pagesMode?"重读快照":"刷新行情")+'</button></div></section>';
}
function cards(items) {
  const signs={USD:"$",EUR:"€",HKD:"HK$",JPY:"¥",GBP:"£"};
  return '<section class="cards" aria-label="货币对">'+items.map(x=>
    '<button class="quote-card '+(x.symbol===state.selected.fx?"selected":"")+'" data-select="'+esc(x.symbol)+'" aria-pressed="'+(x.symbol===state.selected.fx)+'"><div class="card-head"><span class="currency-icon">'+signs[x.code]+'</span><div><div class="card-name">'+esc(x.name)+'</div><div class="card-code">'+esc(x.code)+' / CNY</div></div></div><div class="quote-price">'+price(x.price)+'</div><div class="change '+tone(x.change)+'">'+pct(x.change)+' <span class="muted">较前日</span></div>'+spark(x)+'</button>'
  ).join("")+'</section>';
}
function chartPanel(item,fund) {
  const months=state.period[state.tab], p=windowPoints(item,months), ret=performance(item,months);
  const title=fund?item.name:item.code+" / CNY";
  const seg=[1,6,12,36,60].map(m=>'<button data-period="'+m+'" class="'+(m===months?"active":"")+'" aria-pressed="'+(m===months)+'">'+({1:"近 1 月",6:"近半年",12:"近 1 年",36:"近 3 年",60:"近 5 年"}[m])+'</button>').join("");
  const high=p.length?Math.max(...p.map(x=>x.value)):null,low=p.length?Math.min(...p.map(x=>x.value)):null;
  const stats=[["区间起点",p.length?p[0].date:"—"],["区间最高",price(high,fund)],["区间最低",price(low,fund)],["区间涨跌",'<span class="'+tone(ret)+'">'+pct(ret)+'</span>']];
  const c=coverage(item,months);
  const source=pagesMode
    ? '<a href="https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html" target="_blank" rel="noopener noreferrer">ECB 日度参考汇率 ↗</a>。人民币/外币 = 同日每欧元人民币 / 每欧元外币。非中国官方中间价，不适用于交易。<br><a href="https://www.ecb.europa.eu/stats/ecb_statistics/governance_and_quality_framework/html/usage_policy.en.html" target="_blank" rel="noopener noreferrer">ECB 数据复用政策 ↗</a>'
    : 'Yahoo Finance 行情接口。'+(fund?"场内价格不等于基金净值，跨境 ETF 可能有溢折价。":"此处为市场参考报价，不是中国官方人民币中间价。")+'<br>每 60 秒检查，可能延迟或暂停更新，不保证实时。<br><a href="https://finance.yahoo.com/quote/'+encodeURIComponent(item.symbol)+'/" target="_blank" rel="noopener noreferrer">查看源行情 ↗</a>';
  return '<div class="content-grid"><section class="panel chart-panel"><div class="panel-top"><div><div class="section-kicker">PRICE TREND</div><h2>'+esc(title)+' 走势</h2></div><div class="seg" aria-label="走势时间范围">'+seg+'</div></div><div class="chart-summary"><span class="big-price">'+price(item.price,fund)+'</span><span class="unit">'+(fund?"元 / 份":"CNY / "+esc(item.code))+'</span><span class="change '+tone(ret)+'">'+pct(ret)+' <span class="muted">'+(c.complete?"区间涨跌":"实际覆盖区间涨跌")+'</span></span></div>'+chartMarkup(item,months,fund)+'<p class="chart-note">'+(c.complete?"实际覆盖 ":"覆盖不足，实际覆盖 ")+esc(c.label)+'<br>行情时点 '+quoteLabel(item)+(pagesMode?'':'（北京）')+(item.status==='stale'?' · 上次成功数据':'')+' · '+(pagesMode?"ECB 日度参考汇率交叉计算，无盘中报价。":fund?"历史为未复权场内收盘价，最新点为最新报价。":"历史为日度行情，最新点为最近报价。")+'</p></section><aside class="panel stats-panel"><div class="section-kicker">PERIOD SUMMARY</div><h2>区间统计</h2><div class="stat-list">'+stats.map(([k,v])=>'<div class="stat-row"><span>'+k+'</span><strong class="num">'+v+'</strong></div>').join("")+'</div><div class="source-box"><b>数据来源与时效</b>'+source+'</div></aside></div>';
}
function performanceTable(items) {
  return '<section class="panel table-panel"><div class="table-head"><div><div class="section-kicker">PERFORMANCE</div><h2>各货币区间统计</h2></div><span class="muted">以各区间首末可用报价计算</span></div><div class="table-scroll"><table><thead><tr><th>货币对</th><th>最新报价</th><th>近 1 月</th><th>近半年</th><th>近 1 年</th><th>近 3 年</th><th>近 5 年</th><th>'+(pagesMode?"ECB 参考日期":"行情时点（北京）")+'</th></tr></thead><tbody>'+items.map(x=>'<tr><td><button class="row-select" data-select="'+esc(x.symbol)+'">'+esc(x.code)+' / CNY</button></td><td class="num">'+price(x.price)+'</td>'+[1,6,12,36,60].map(m=>periodCell(x,m)).join("")+'<td class="muted">'+quoteLabel(x,true)+'</td></tr>').join("")+'</tbody></table></div></section>';
}
const valuationKeys={"纳斯达克 100":"nasdaq","恒生科技":"hstech","创业板指":"chinext","科创 50":"star","沪深 300":"csi300"};
function valuationFor(item) {return state.valuations?.[valuationKeys[item?.group]]}
function peCell(item) {
  const v=valuationFor(item);
  if(!v?.pe) return '<td class="muted">'+(state.valuationBusy?"获取中":"不可用")+'</td>';
  return '<td class="num">'+fmt(v.pe,2)+'×<small class="cell-note">'+esc(v.date)+(v.status==="stale"?" · 缓存":v.snapshot?" · 报道快照":"")+'</small></td>';
}
function peJudgment(item) {
  const v=valuationFor(item);
  if(!v?.pe) return '<td class="muted">'+(state.valuationBusy?"获取中":"不可用")+'</td>';
  const b=(v.baselines||[]).find(x=>x.complete);
  if(b) {
    const d=(v.pe/b.median-1)*100;
    return '<td>'+(Math.abs(d)<0.005?"接近":d>0?"高于":"低于")+'近 '+b.years+' 年中位数<small class="cell-note">'+fmt(Math.abs(d),2)+'%'+(v.status==="stale"?" · 缓存":"")+'</small></td>';
  }
  if(v.reportedComparison) {
    const d=(v.pe/v.reportedComparison.pe-1)*100;
    return '<td>较报道上年同期 '+pct(d)+'<small class="cell-note">单点比较</small></td>';
  }
  return '<td class="muted">历史证据不足</td>';
}
function valuationPanel(item) {
  const v=valuationFor(item);
  let body;
  if(!v?.pe) {
    body='<p class="muted">'+(state.valuationBusy?"正在核实并获取指数估值…":pagesMode?"PE 不可用。公开版尚无许可范围明确的同口径数据源。":"PE 不可用，来源未返回可核实数据。")+'</p>';
  } else {
    let comparisons=(v.baselines||[]).filter(b=>b.complete).map(b=>{
      const diff=(v.pe/b.median-1)*100;
      const relation=Math.abs(diff)<0.005?"接近":diff>0?"高于":"低于";
      return '<div class="comparison"><strong>近 '+b.years+' 年中位数 '+fmt(b.median,2)+'×</strong><span>该时点'+relation+'中位数 '+fmt(Math.abs(diff),2)+'% · '+b.count+' 个日度样本</span><small>'+esc(b.start)+' 至 '+esc(b.end)+'</small></div>';
    }).join("");
    if(v.reportedComparison) {
      const b=v.reportedComparison, diff=(v.pe/b.pe-1)*100;
      comparisons+='<div class="comparison"><strong>'+esc(b.label)+' '+fmt(b.pe,2)+'×</strong><span>较该报道比较值 '+pct(diff)+'</span><small>'+esc(b.note)+'</small></div>';
    }
    if(!comparisons) comparisons='<div class="comparison"><strong>无法判断估值高低</strong><span>缺少足够的同指数、同口径历史数据。</span></div>';
    const incomplete=(v.baselines||[]).filter(b=>!b.complete);
    const coverageNote=incomplete.length?'<p class="chart-note">历史覆盖不足 '+incomplete.map(b=>b.years+' 年（'+b.count+' 个样本，'+esc(b.start||"无")+" 至 "+esc(b.end||"无")+'）').join("、")+'</p>':"";
    body='<div class="valuation-body"><div><div class="pe-number num">'+fmt(v.pe,2)+'×</div><div class="muted">指数 PE · '+esc(v.date)+(v.snapshot?" · 历史报道快照":v.status==="stale"?" · 上次成功数据":"")+'</div></div><div class="comparisons">'+comparisons+'</div></div><p class="valuation-method">来源 <a href="'+esc(v.url)+'" target="_blank" rel="noopener noreferrer">'+esc(v.source)+' ↗</a><br>口径 '+esc(v.method)+'<br>本地检查时间 '+beijing(v.checkedAt)+'（北京）</p>'+coverageNote;
  }
  return '<section class="panel table-panel valuation-panel"><div class="table-head"><div><div class="section-kicker">INDEX VALUATION</div><h2>'+esc(item.group)+' · 估值参考</h2></div><span class="badge">跟踪指数 PE</span></div>'+(state.valuationError?'<p class="error-text">'+esc(state.valuationError)+'</p>':'')+body+'<p class="chart-note">'+(pagesMode?"公开版未接入许可明确的指数 PE，无法作估值判断。":"PE 为跟踪指数参考值。不同指数的盈利口径可能不同，跨指数不直接比较。估值每 6 小时检查一次，报道快照需人工更新。")+'</p></section>';
}
function fundTable(items) {
  const groups=["全部","纳斯达克 100","恒生科技","创业板指","科创 50","沪深 300"];
  const visible=items.filter(x=>state.filter==="全部"||x.group===state.filter);
  return '<section class="panel table-panel"><div class="table-head"><div><div class="section-kicker">WATCHLIST</div><h2>核心 ETF 观察列表</h2></div><div class="filter">'+groups.map(g=>'<button data-filter="'+esc(g)+'" class="'+(g===state.filter?"active":"")+'">'+g+'</button>').join("")+'</div></div><div class="table-scroll"><table><thead><tr><th>基金</th><th>代码</th><th>跟踪指数</th><th>指数 PE</th><th>比较结果</th><th>场内价格</th><th>较前日</th><th>近 1 月</th><th>近半年</th><th>近 1 年</th><th>近 3 年</th><th>近 5 年</th><th>行情时点</th></tr></thead><tbody>'+visible.map(x=>'<tr><td><button class="row-select" data-select="'+esc(x.symbol)+'">'+esc(x.name)+'</button></td><td class="num">'+esc(x.code)+'</td><td><span class="badge">'+esc(x.group)+'</span></td>'+peCell(x)+peJudgment(x)+'<td class="num">'+price(x.price,true)+'</td><td class="num '+tone(x.change)+'">'+pct(x.change)+'</td>'+[1,6,12,36,60].map(m=>periodCell(x,m)).join("")+'<td class="muted">'+quoteLabel(x,true)+'</td></tr>').join("")+'</tbody></table></div><p class="chart-note">点击基金名称查看走势及估值口径。指数 PE 为跟踪指数参考值。所列为代表性场内 ETF，非投资推荐。</p></section>';
}
function render() {
  const fund=state.tab==="funds", items=state.data[state.tab];
  document.querySelectorAll("[data-tab]").forEach(b=>{b.classList.toggle("active",b.dataset.tab===state.tab);b.setAttribute("aria-current",b.dataset.tab===state.tab?"page":"false")});
  const item=items.find(x=>x.symbol===state.selected[state.tab])||items[0];
  let html=hero(fund,items);
  const feed=pagesMode?(fund?"公开版暂无获许可的 ETF 价格及指数 PE，观察名单仅供识别。":"来源 ECB · 日度参考汇率交叉计算，非中国官方人民币中间价。"):("Yahoo Finance · "+(fund?"场内 ETF 报价":"市场参考汇率，非官方人民币中间价"));
  html+='<div class="feed-note"><span class="feed-label"><span class="feed-dot"></span>数据说明</span><span>'+feed+(pagesMode?" · 计划每小时检查，ECB 通常工作日约 16:00 CET 更新，可能延迟或停更":" · 每 60 秒检查，可能延迟或停更")+'</span></div>';
  if(pagesMode && state.meta?.generatedAt && Date.now()-Date.parse(state.meta.generatedAt)>3*3600000) html+='<div class="notice">快照已超过 3 小时未生成，请核对行情时点。</div>';
  if (state.error[state.tab]) html+='<div class="notice">'+esc(state.error[state.tab])+'</div>';
  if (!items.length) html+='<section class="panel loading">'+(state.busy[state.tab]?"正在连接行情服务…":"暂无数据，请点击刷新重试。")+'</section>';
  else {
    const failed=items.filter(x=>x.status!=="ok").length;
    if(failed) html+='<div class="notice">'+(pagesMode?(fund?"公开版暂无许可明确的 ETF 价格数据，价格与走势显示不可用。":"部分 ECB 参考汇率不可用，请核对日期。"):failed+" 项行情未能更新。已有缓存标为上次数据，缺失项目显示为 —。")+'</div>';
    if(!fund) html+=cards(items);
    if(item?.points?.length) html+=chartPanel(item,fund);
    else html+='<section class="panel loading">所选项目暂无可用行情。</section>';
    if(fund && item) html+=valuationPanel(item);
    html+=fund?fundTable(items):performanceTable(items);
  }
  main.innerHTML=html;
  if(item?.points?.length) bindChart(item,state.period[state.tab],fund);
}
async function refresh(tab,force=false) {
  if(state.busy[tab]) return;
  state.busy[tab]=true;state.attempt[tab]=Date.now();
  if(state.tab===tab) render();
  try {
    const res=await fetch(endpoint(tab,force),{cache:"no-store",signal:AbortSignal.timeout(100000)});
    if(!res.ok) throw new Error("HTTP "+res.status);
    const data=await res.json();
    if(!Array.isArray(data)) throw new Error("数据格式异常");
    state.data[tab]=data;state.error[tab]="";
  } catch(e) {
    state.error[tab]=(pagesMode?"静态快照读取失败。":"本地服务或行情请求失败。")+(state.data[tab].length?" 当前显示上次获取的数据。":" 暂无可用数据。");
  } finally {
    state.busy[tab]=false;
    if(state.tab===tab) render();
  }
}
async function refreshValuations(force=false) {
  if(state.valuationBusy || (!force && Date.now()-state.valuationAttempt<(pagesMode?60000:6*3600000) && state.valuations)) return;
  state.valuationBusy=true;state.valuationAttempt=Date.now();state.valuationError="";
  if(state.tab==="funds") render();
  try {
    const res=await fetch(endpoint("valuations",force),{cache:"no-store",signal:AbortSignal.timeout(180000)});
    if(!res.ok) throw new Error("HTTP "+res.status);
    const data=await res.json();
    if(!data || typeof data!=="object" || Array.isArray(data)) throw new Error("数据格式异常");
    state.valuations=data;
  } catch(e) {
    state.valuationError="估值服务请求失败，"+(state.valuations?"显示上次获取的估值。":"PE 暂不可用。");
    state.valuationAttempt=Date.now()-6*3600000+300000;
  } finally {
    state.valuationBusy=false;
    if(state.tab==="funds") render();
  }
}
function switchTab(tab) {
  if(!["fx","funds"].includes(tab)) return;
  state.tab=tab; if(location.hash!=="#"+tab) history.replaceState(null,"","#"+tab);
  render();
  if(!state.data[tab].length || Date.now()-state.attempt[tab]>60000) refresh(tab);
  if(tab==="funds") refreshValuations();
}
document.addEventListener("click",e=>{
  const tab=e.target.closest("[data-tab]"); if(tab){switchTab(tab.dataset.tab);return}
  const b=e.target.closest("button"); if(!b) return;
  if(b.dataset.action==="refresh"){if(pagesMode) loadMeta(true);refresh(state.tab,true);if(state.tab==="funds") refreshValuations(true);return}
  if(b.dataset.select){state.selected[state.tab]=b.dataset.select;render();return}
  if(b.dataset.period){state.period[state.tab]=Number(b.dataset.period);render();return}
  if(b.dataset.filter){
    state.filter=b.dataset.filter;
    const items=state.data.funds.filter(x=>state.filter==="全部"||x.group===state.filter);
    if(items.length&&!items.some(x=>x.symbol===state.selected.funds)) state.selected.funds=items[0].symbol;
    render();
  }
});
window.addEventListener("hashchange",()=>switchTab(location.hash==="#funds"?"funds":"fx"));
async function loadMeta(force=false) {
  if(!pagesMode) return;
  try {
    const r=await fetch(endpoint("meta",force),{cache:"no-store"});
    if(r.ok) {state.meta=await r.json();render()}
  } catch(e) { /* Quote timestamps remain visible if metadata is unavailable. */ }
}
setInterval(()=>{if(!document.hidden){if(pagesMode) loadMeta();refresh(state.tab);if(state.tab==="funds") refreshValuations()}},60000);
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&Date.now()-state.attempt[state.tab]>60000) refresh(state.tab)});
switchTab(state.tab);
if(pagesMode) loadMeta();
