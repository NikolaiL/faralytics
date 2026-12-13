const assert = require("node:assert/strict");
const {chromium,expect}=require("@playwright/test");
const origin=process.env.TEST_ORIGIN || "http://localhost:3100";
(async()=>{
 const browser=await chromium.launch();
 try{
 const p=await browser.newPage({viewport:{width:390,height:844}});
 const response=await p.request.get(origin+"/api/stats");
 assert.equal(response.status(),200);
 assert.match(response.headers()["cache-control"],/no-store/);
 assert.match(response.headers()["x-robots-tag"],/noindex/);
 const body=await response.json();
 assert.deepEqual(Object.keys(body).sort(),["totals","updatedAt"]);
 assert.deepEqual(Object.keys(body.totals).sort(),["fids","lookups","sessions"]);
 await p.goto(origin+"/stats");
 await expect(p.locator(".stats-overview")).toBeVisible({timeout:20000});
 await expect(p.locator(".stats-tabs")).toHaveCount(0);
 await expect(p.locator('meta[name="robots"]')).toHaveAttribute("content",/noindex/);
 console.log("Public statistics expose totals only");
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
