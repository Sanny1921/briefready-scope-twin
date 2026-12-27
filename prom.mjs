const base='http://127.0.0.1:8000'
const post = async (p,b) => { const r=await fetch(base+p,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)}); return { status:r.status, body: await r.json().catch(()=>({})) } }
const brief = `We run a small bakery in Pune and we need a website. Customers should be able to see our cakes and pastries, add them to a basket and place an order for pickup. People should be able to make an account and see their past orders. We want a search box that feels fast and modern, though we can decide how it should work later. We also want a page about the bakery and a contact form. Please share a timeline and a price.`
const a = await post('/api/analyze',{brief,client:'Bakery',project_name:'Bakery site'})
const analysis=a.body.analysis||a.body, project=analysis.project
const saved=await post('/api/projects',{action:'save',analysis,owner_token:'clean-owner-9911'})
const pid=saved.body.project_id
const sim=await post('/api/simulate',{project,change:'Add customer reviews and star ratings on products.'})
const sc=await post('/api/scenarios',{action:'save',project_id:pid,name:'With reviews',change_text:'Add customer reviews and star ratings on products.',snapshot:sim.body.twin,impact:sim.body.impact,baseline_fingerprint:analysis.fingerprint})
console.log('before: reqs',project.requirements.length,'fingerprint',analysis.fingerprint,'scenario',sc.body.scenario_id)
const before=await post('/api/projects',{action:'get',project_id:pid,owner_token:'clean-owner-9911'})
const b=before.body.project||{}
const bReqs=(b.project&&b.project.requirements)||[]
console.log('project before promote: reqs',bReqs.length,'fingerprint',b.fingerprint)
const pr=await post('/api/scenarios',{action:'promote',scenario_id:sc.body.scenario_id})
console.log('promote:',pr.status,JSON.stringify(pr.body).slice(0,160))
const after=await post('/api/projects',{action:'get',project_id:pid,owner_token:'clean-owner-9911'})
const af=after.body.project||{}
const reqs=(af.project&&af.project.requirements)||[]
console.log('project after promote: reqs',reqs.length,'fingerprint',af.fingerprint)
console.log('titles:',reqs.map(r=>r.title).join(' | '))
console.log('has reviews requirement:', reqs.some(r=>/review|rating/i.test(r.title||'')))
