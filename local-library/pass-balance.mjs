// Call only with an authorized active pass and two authoritative counters.
export function dataBalanceView(pass, now=Date.now()){
 if(!pass||pass.paid!==true||pass.active!==true||
  !Number.isSafeInteger(pass.priceTsh)||pass.priceTsh<=5000||
  !Number.isSafeInteger(now)||now<0||!Number.isSafeInteger(pass.expiresAt)||pass.expiresAt<=now)return null;
 const ro=pass.roamingRemainingBytes,st=pass.streamingRemainingBytes;
 if(![ro,st].every(n=>Number.isSafeInteger(n)&&n>=0))return null;
 const f=new Intl.NumberFormat('en-TZ',{maximumFractionDigits:2});
 const show=n=>n===0?'0 GB':n<1e6?'<1 MB':n<1e9?f.format(Math.floor(n/1e4)/100)+' MB':f.format(Math.floor(n/1e7)/100)+' GB';
 return {roaming:show(ro),streaming:show(st)};
}
