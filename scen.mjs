const base = 'http://127.0.0.1:8000'
const post = async (path, body) => { const r = await fetch(base + path, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(body) }); const j = await r.json().catch(()=>({})); return { status: r.status, body: j } }
const brief = `We run a small bakery in Pune and we need a website. Customers should be able to see our cakes and pastries, add them to a basket and place an order for pickup. People should be able to make an account and see their past orders. We want a search box that feels fast and modern, though we can decide how it should work later. We also want a page about the bakery and a contact form. Please share a timeline and a price.`
const a = await post('/api/analyze', { brief, client: 'Bakery', project_name: 'Bakery site' })
const analysis = a.body.analysis || a.body
const project = analysis.project
console.log('1 analyse:', a.status, 'reqs', project.requirements.length, 'fingerprint', analysis.fingerprint)
const saved = await post('/api/projects', { action: 'save', analysis, owner_token: 'test-owner-1234' })
console.log('2 save project:', saved.status, JSON.stringify(saved.body).slice(0,200))
const projectId = saved.body.project_id
console.log('   projectId =', projectId)
// simulate two changes
const simA = await post('/api/simulate', { project, change: 'Let customers pay with UPI at checkout.' })
const simB = await post('/api/simulate', { project, change: 'Add customer reviews and star ratings on products.' })
console.log('3 simulate A:', simA.status, 'keys', Object.keys(simA.body))
console.log('   A impact sample:', JSON.stringify(simA.body.impact ? { reqs: simA.body.impact.after && simA.body.impact.after.requirements, effort: simA.body.impact.effort, risk: (simA.body.impact.risks||[]).length } : simA.body).slice(0,300))
const sA = await post('/api/scenarios', { action: 'save', project_id: projectId, name: 'With UPI', change_text: 'Let customers pay with UPI at checkout.', snapshot: simA.body.twin, impact: simA.body.impact, baseline_fingerprint: analysis.fingerprint })
const sB = await post('/api/scenarios', { action: 'save', project_id: projectId, name: 'With reviews', change_text: 'Add customer reviews and star ratings on products.', snapshot: simB.body.twin, impact: simB.body.impact, baseline_fingerprint: analysis.fingerprint })
console.log('4 save A:', sA.status, JSON.stringify(sA.body).slice(0,200))
console.log('  save B:', sB.status, JSON.stringify(sB.body).slice(0,200))
const idA = sA.body.scenario_id, idB = sB.body.scenario_id
const list = await post('/api/scenarios', { action: 'list', project_id: projectId })
console.log('5 list:', list.status, 'count', (list.body.scenarios||[]).length, JSON.stringify((list.body.scenarios||[]).map(s=>({name:s.name, keys:Object.keys(s).slice(0,12)}))))
const cmp = await post('/api/compare', { action: 'compare', scenario_ids: [idA, idB] })
console.log('6 compare:', cmp.status, 'rows', (cmp.body.rows||[]).length)
console.log('   row keys:', JSON.stringify(Object.keys(((cmp.body.rows||[])[0])||{})))
const rows = (cmp.body.rows||[]).map((r) => {
  const imp = r.impact || {}
  const eff = imp.effort || {}
  return { name: r.name, reqs: (r.snapshot && r.snapshot.requirements || []).length,
    effortBefore: eff.before && eff.before.total, effortAfter: eff.after && eff.after.total,
    delta: imp.effort_delta || imp.delta, links: imp.dependencies || imp.links || null,
    risk: (imp.risks || []).length, complexity: imp.complexity || null,
    keys: Object.keys(imp).slice(0, 14) }
})
console.log('   rows:', JSON.stringify(rows).slice(0, 1100))
const pro = await post('/api/scenarios', { action: 'promote', scenario_id: idA })
console.log('7 promote A:', pro.status, JSON.stringify(pro.body).slice(0,300))
const after = await post('/api/projects', { action: 'get', project_id: projectId })
const afterReqs = (after.body.project && after.body.project.analysis && after.body.project.analysis.project && after.body.project.analysis.project.requirements || [])
console.log('8 project after promote: reqs', afterReqs.length, 'titles', afterReqs.map(r=>r.title).slice(0,4).join(' | '))
console.log('   stored fingerprint:', after.body.project && after.body.project.analysis && after.body.project.analysis.fingerprint)
