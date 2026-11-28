const $=selector=>document.querySelector(selector);
const money=value=>'S$'+value.toFixed(2);
// Default rates in percent. Change these here if Singapore's GST or the usual service charge changes.
const DEFAULT_GST=9,DEFAULT_SERVICE=10;
// Read a rate box: an empty or invalid box falls back to the default; values are kept between 0 and 100.
function readRate(id,fallback){const raw=$('#'+id).value;if(raw==='')return fallback;const n=Number(raw);return Number.isFinite(n)?Math.min(100,Math.max(0,n)):fallback;}
const percent=rate=>`${Number(rate.toFixed(2))}%`;
let mode='equal',people=2,tipPreset=0,nextPersonId=3;
let personEntries=[{id:1,name:'You',amount:''},{id:2,name:'Friend',amount:''}];
function escapeText(value){return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function renderPeople(){
  $('#personRows').innerHTML=personEntries.map(person=>`<div class="person-row">
    <label><span>NAME</span><input type="text" maxlength="22" value="${escapeText(person.name)}" data-name="${person.id}"></label>
    <label><span>FOOD (S$)</span><input type="number" min="0" step="0.01" inputmode="decimal" placeholder="0.00" value="${person.amount}" data-person-amount="${person.id}"></label>
    <button type="button" class="remove-person" data-remove="${person.id}" aria-label="Remove person">×</button></div>`).join('');
  update();
}
function setMode(next){
  mode=next;
  document.querySelectorAll('[data-mode]').forEach(b=>{const active=b.dataset.mode===mode;b.classList.toggle('active',active);b.setAttribute('aria-selected',String(active));});
  $('#equalControls').hidden=mode!=='equal';$('#individualControls').hidden=mode!=='individual';
  $('#resultCaption').textContent=mode==='equal'?'EACH PERSON PAYS':'PERSONAL TOTALS';update();
}
function update(){
  // Any change makes an old "Copied!" or warning message out of date.
  $('#feedback').textContent='';
  const bill=Math.max(0,Number($('#billAmount').value)||0),nett=$('#nettToggle').checked;
  const gstRate=readRate('gstRate',DEFAULT_GST),serviceRate=readRate('serviceRate',DEFAULT_SERVICE);
  // Work in whole cents and round each charge like a receipt does (half a cent rounds up),
  // so the lines shown always add up to the total.
  const billCents=Math.round(bill*100);
  const serviceCents=!nett&&$('#serviceToggle').checked?Math.round(billCents*serviceRate/100):0;
  // Singapore GST is calculated on the subtotal plus the rounded service charge.
  const gstCents=!nett&&$('#gstToggle').checked?Math.round((billCents+serviceCents)*gstRate/100):0;
  const service=serviceCents/100,gst=gstCents/100;
  // A typed custom tip (even 0) wins; an empty box falls back to the chosen preset.
  const customTip=$('#customTip').value;
  const tip=customTip!==''?Math.max(0,Number(customTip)||0):tipPreset;
  const extras=gst+service+tip,total=bill+extras;
  const entered=mode==='individual'?personEntries.reduce((sum,p)=>sum+(Number(p.amount)||0),0):bill;
  const matches=mode==='equal'||Math.abs(entered-bill)<.005;
  let shares=mode==='equal'
    ?Array.from({length:people},(_,i)=>({name:`Person ${i+1}`,total:total/people}))
    :personEntries.map(p=>({name:p.name.trim()||'Unnamed',total:(Number(p.amount)||0)+(bill>0?extras*(Number(p.amount)||0)/bill:0)}));
  shares=shares.map(x=>({...x,total:Math.round(x.total*100)/100}));
  const roundedTotal=Math.round(total*100)/100;
  if(shares.length&&matches){const diff=Math.round((roundedTotal-shares.reduce((sum,x)=>sum+x.total,0))*100)/100;shares[shares.length-1].total=Math.round((shares[shares.length-1].total+diff)*100)/100;}
  $('#gstToggle').disabled=nett;$('#serviceToggle').disabled=nett;$('#gstRate').disabled=nett;$('#serviceRate').disabled=nett;
  document.querySelectorAll('[data-rate]').forEach(b=>{const r=b.dataset.rate==='gstRate'?gstRate:serviceRate;b.disabled=nett||(Number(b.dataset.step)<0?r<=0:r>=100);});
  $('#gstRateLabel').textContent=percent(gstRate);$('#serviceRateLabel').textContent=percent(serviceRate);
  $('#gstLineLabel').textContent=`GST (${percent(gstRate)})`;$('#serviceLineLabel').textContent=`Service (${percent(serviceRate)})`;
  $('#gstLine').hidden=nett||!$('#gstToggle').checked;$('#serviceLine').hidden=nett||!$('#serviceToggle').checked;
  $('#subtotalLabel').textContent=nett?'Nett total':'Food subtotal';
  $('#subtotal').textContent=money(bill);$('#gstAmount').textContent=money(gst);$('#serviceAmount').textContent=money(service);$('#tipAmount').textContent=money(tip);$('#totalBill').textContent=money(roundedTotal);
  $('#peopleNumber').textContent=people;$('#minusPeople').disabled=people<=1;$('#plusPeople').disabled=people>=30;
  if(mode==='equal'){ $('#perPerson').textContent=money(total/people);$('#resultMeta').textContent=bill>0?`Split between ${people} people`:'Enter the bill total';}
  else{
    $('#assignedTotal').textContent=money(entered);
    const diff=bill-entered;
    $('#remainingHint').textContent=bill===0?'Enter the bill total first':matches?'Amounts match the bill':diff>0?`${money(diff)} left to assign`:`${money(Math.abs(diff))} over the bill`;
    $('#remainingHint').classList.toggle('warning',!matches);
    $('#perPerson').textContent=`${personEntries.length} people`;
    $('#resultMeta').textContent=matches?'Extras are shared by food cost':'Make food amounts match the bill';
  }
  $('#individualBreakdown').hidden=mode!=='individual';
  if(mode==='individual')$('#individualBreakdown').innerHTML=shares.map(x=>`<div class="individual-row"><span>${escapeText(x.name)}</span><b>${money(x.total)}</b></div>`).join('');
  return {bill,gst,service,tip,gstRate,serviceRate,total:roundedTotal,shares,matches};
}
document.querySelectorAll('[data-mode]').forEach(b=>b.addEventListener('click',()=>setMode(b.dataset.mode)));
['billAmount','gstToggle','serviceToggle','nettToggle','customTip','gstRate','serviceRate'].forEach(id=>$('#'+id).addEventListener('input',update));
// − / + buttons beside the GST and service rate boxes move the rate by 1%.
document.querySelectorAll('[data-rate]').forEach(b=>b.addEventListener('click',()=>{const id=b.dataset.rate,current=readRate(id,id==='gstRate'?DEFAULT_GST:DEFAULT_SERVICE);$('#'+id).value=Math.min(100,Math.max(0,Math.round((current+Number(b.dataset.step))*100)/100));update();}));
$('#minusPeople').addEventListener('click',()=>{if(people>1){people--;update();}});
$('#plusPeople').addEventListener('click',()=>{if(people<30){people++;update();}});
document.querySelectorAll('[data-amount]').forEach(b=>b.addEventListener('click',()=>{$('#billAmount').value=((Number($('#billAmount').value)||0)+Number(b.dataset.amount)).toFixed(2);update();}));
$('#clearAmount').addEventListener('click',()=>{$('#billAmount').value='';update();});
document.querySelectorAll('[data-tip]').forEach(b=>b.addEventListener('click',()=>{tipPreset=Number(b.dataset.tip);$('#customTip').value='';document.querySelectorAll('[data-tip]').forEach(x=>x.classList.toggle('selected',x===b));update();}));
$('#customTip').addEventListener('input',()=>{const typing=$('#customTip').value!=='';document.querySelectorAll('[data-tip]').forEach(x=>x.classList.toggle('selected',!typing&&Number(x.dataset.tip)===tipPreset));update();});
$('#addPerson').addEventListener('click',()=>{personEntries.push({id:nextPersonId++,name:`Person ${personEntries.length+1}`,amount:''});renderPeople();});
$('#personRows').addEventListener('input',e=>{const id=Number(e.target.dataset.name||e.target.dataset.personAmount),p=personEntries.find(x=>x.id===id);if(p){if(e.target.dataset.name)p.name=e.target.value;else p.amount=e.target.value;update();}});
$('#personRows').addEventListener('click',e=>{const b=e.target.closest('[data-remove]');if(b&&personEntries.length>1){personEntries=personEntries.filter(x=>x.id!==Number(b.dataset.remove));renderPeople();}});
$('#copyButton').addEventListener('click',async()=>{const r=update();if(r.bill<=0){$('#feedback').textContent='Enter a bill total first';return;}if(!r.matches){$('#feedback').textContent='Check the food amounts';return;}
const text=['BillSplitz',`Total: ${money(r.total)}`,'',...r.shares.map(x=>`${x.name}: ${money(x.total)}`),'',`Food: ${money(r.bill)} | GST (${percent(r.gstRate)}): ${money(r.gst)} | Service (${percent(r.serviceRate)}): ${money(r.service)} | Tip: ${money(r.tip)}`].join('\n');
try{await navigator.clipboard.writeText(text);}catch{const t=document.createElement('textarea');t.value=text;document.body.appendChild(t);t.select();document.execCommand('copy');t.remove();}$('#feedback').textContent='Copied!';});
$('#resetButton').addEventListener('click',()=>{$('#billAmount').value='';$('#gstToggle').checked=false;$('#serviceToggle').checked=false;$('#nettToggle').checked=false;$('#gstRate').value=DEFAULT_GST;$('#serviceRate').value=DEFAULT_SERVICE;$('#customTip').value='';people=2;tipPreset=0;nextPersonId=3;personEntries=[{id:1,name:'You',amount:''},{id:2,name:'Friend',amount:''}];document.querySelectorAll('[data-tip]').forEach(x=>x.classList.toggle('selected',x.dataset.tip==='0'));$('#feedback').textContent='';setMode('equal');renderPeople();});
// Switch between the regular and dark appearance, and remember the choice.
function setTheme(theme){
  document.body.classList.toggle('dark-theme',theme==='dark');
  document.querySelectorAll('[data-theme]').forEach(option=>{
    const selected=option.dataset.theme===theme;
    option.classList.toggle('active',selected);
    option.setAttribute('aria-pressed',String(selected));
  });
}
document.querySelectorAll('[data-theme]').forEach(button=>{
  button.addEventListener('click',()=>{
    setTheme(button.dataset.theme);
    try{localStorage.setItem('billsplitz-theme',button.dataset.theme);}catch{}
  });
});
try{if(localStorage.getItem('billsplitz-theme')==='dark')setTheme('dark');}catch{}
$('#gstRate').value=DEFAULT_GST;$('#serviceRate').value=DEFAULT_SERVICE;
renderPeople();update();
