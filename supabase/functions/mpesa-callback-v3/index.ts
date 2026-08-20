import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
const H={"Content-Type":"application/json"};
const out=(b:unknown)=>new Response(JSON.stringify(b),{headers:H});
Deno.serve(async(req)=>{try{
 const p=await req.json(); const c=p?.Body?.stkCallback; if(!c)return out({ResultCode:0,ResultDesc:'Accepted'});
 const checkout=c.CheckoutRequestID; if(!checkout)return out({ResultCode:0,ResultDesc:'Accepted'});
 const sb=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
 const {data:pay,error}=await sb.from('payments').select('id,order_id').eq('checkout_request_id',checkout).maybeSingle(); if(error)throw error; if(!pay)return out({ResultCode:0,ResultDesc:'Accepted'});
 const success=Number(c.ResultCode)===0; const items=Array.isArray(c.CallbackMetadata?.Item)?c.CallbackMetadata.Item:[]; const get=(n:string)=>items.find((x:any)=>x.Name===n)?.Value; const receipt=get('MpesaReceiptNumber');
 await sb.from('payments').update({status:success?'paid':'failed',mpesa_receipt_number:receipt??null,result_code:String(c.ResultCode??''),result_description:String(c.ResultDesc??'')}).eq('id',pay.id);
 if(success){const code=String(Math.floor(10000+Math.random()*90000)); const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(code)); const hash=Array.from(new Uint8Array(digest)).map(x=>x.toString(16).padStart(2,'0')).join(''); const {error:oe}=await sb.from('orders').update({status:'paid',pickup_code:code,pickup_code_hash:hash,pickup_code_expires_at:null}).eq('id',pay.order_id); if(oe)throw oe;}
 else await sb.from('orders').update({status:'cancelled'}).eq('id',pay.order_id);
 return out({ResultCode:0,ResultDesc:'Accepted'});
}catch(e){console.error(e);return out({ResultCode:0,ResultDesc:'Accepted'});}});
