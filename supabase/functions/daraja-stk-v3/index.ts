import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
const H={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Content-Type":"application/json"};
const out=(b:unknown,s=200)=>new Response(JSON.stringify(b),{status:s,headers:H});
function normalizePhone(input:string):string|null{const d=input.replace(/\D/g,'');if(d.startsWith('254')&&d.length===12)return d;if(d.startsWith('0')&&d.length===10)return '254'+d.slice(1);if(d.startsWith('7')&&d.length===9)return '254'+d;return null;}
Deno.serve(async(req)=>{if(req.method==='OPTIONS')return new Response('ok',{headers:H});try{
 const auth=req.headers.get('Authorization');if(!auth)return out({error:'Unauthorized'},401);
 const sb=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_ANON_KEY')!,{global:{headers:{Authorization:auth}}});
 const admin=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{autoRefreshToken:false,persistSession:false}});
 const {data:{user},error:ue}=await sb.auth.getUser();if(ue||!user)return out({error:'Unauthorized'},401);
 const b=await req.json();const id=String(b.order_id||'');const phone=normalizePhone(String(b.phone||''));if(!id||!phone)return out({error:'order_id and a valid Safaricom phone number are required'},400);
 const {data:o,error:oe}=await sb.from('orders').select('id,total_amount,status,student_id').eq('id',id).eq('student_id',user.id).single();if(oe||!o)return out({error:'Order not found'},404);if(o.status!=='pending_payment')return out({error:'Order is not awaiting payment'},409);
 const key=Deno.env.get('DARAJA_CONSUMER_KEY');const secret=Deno.env.get('DARAJA_CONSUMER_SECRET');const passkey=Deno.env.get('DARAJA_PASSKEY');const shortcode=Deno.env.get('DARAJA_SHORTCODE')||'174379';const callback=Deno.env.get('DARAJA_CALLBACK_URL')||((Deno.env.get('SUPABASE_URL')||'')+'/functions/v1/mpesa-callback-v3');if(!key||!secret||!passkey)return out({error:'Daraja configuration is incomplete'},503);
 const basic=btoa(key+':'+secret);const token=await fetch('https://sandbox.safaricom.co.ke/oauth/v1/generate?grant_type=client_credentials',{headers:{Authorization:'Basic '+basic}});const td=await token.json();if(!token.ok||!td.access_token){console.error('Daraja auth failed:',td);return out({error:'Daraja authentication failed'},502);}
 const ts=new Date().toISOString().replace(/[-:TZ.]/g,'').slice(0,14);const password=btoa(shortcode+passkey+ts);const amount=Math.max(1,Math.round(Number(o.total_amount)));
 const payload={BusinessShortCode:shortcode,Password:password,Timestamp:ts,TransactionType:'CustomerPayBillOnline',Amount:String(amount),PartyA:phone,PartyB:shortcode,PhoneNumber:phone,CallBackURL:callback,AccountReference:'MENSA-'+o.id.slice(0,8),TransactionDesc:'Mensa food order'};
 const r=await fetch('https://sandbox.safaricom.co.ke/mpesa/stkpush/v1/processrequest',{method:'POST',headers:{Authorization:'Bearer '+td.access_token,'Content-Type':'application/json'},body:JSON.stringify(payload)});const d=await r.json();if(!r.ok||String(d.ResponseCode)!=='0'){console.error('STK push rejected:',d);return out({error:d.errorMessage||d.ResponseDescription||'STK Push failed',details:d},502);}
 const {error:pe}=await admin.from('payments').update({checkout_request_id:d.CheckoutRequestID,merchant_request_id:d.MerchantRequestID,status:'pending'}).eq('order_id',o.id).eq('status','pending');if(pe)throw pe;
 return out({success:true,order_id:o.id,checkout_request_id:d.CheckoutRequestID,customer_message:d.CustomerMessage||'STK Push sent'});
}catch(e){console.error(e);return out({error:'M-Pesa payment initiation failed'},500);}});
