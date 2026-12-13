const assert=require("node:assert/strict");
const {parse,endpoint}=require("../Quota");
const api=require("../Bridge-API");
const meter=require("../Service-Usage");
assert.equal(parse("deepseek",{balance_infos:[{currency:"CNY",total_balance:"0.00"}]}),"可用余额 CNY 0");
assert.equal(parse("grs",{data:{credits:42}}),"可用积分 42");
assert.equal(parse("token",{data:{total_granted:100,total_available:70}}),"平台剩余 70 / 总量 100");
assert.throws(()=>parse("token",{}));
assert(!endpoint("deepseek","https://invalid.example",{}));
assert(!endpoint("openai","https://api.openai.com/v1",{serviceDisplay:{openai:{tokenQuota:true}}}));
assert.equal(endpoint("custom","https://example.org/v1",{serviceDisplay:{custom:{tokenQuota:true}}})[1],"https://example.org/api/usage/token/");
const services=api.serviceList({});
for(const id of ["aji","jimeng","jimengProxy","jimengWeb"])assert(services.some(s=>s.id===id&&s.image));
(async()=>{
 const config={serviceDisplay:{fixture:{cap:50,totalCap:250}}};
 const row=(await meter.summary([{id:"fixture"}],config,()=>"",{},true)).pop();
 assert.equal(row.totalLeft,250);assert.equal(row.left,50);
 console.log("PASS");
})().catch(e=>{console.error(e);process.exitCode=1});
