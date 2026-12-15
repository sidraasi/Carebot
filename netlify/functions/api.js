'use strict';
/*
 * CareBot — AI Clinic Booking Assistant for ShifaCare Family Clinic
 * Team: The black hats (Infinity Hack 2026)
 *
 * Architecture (easy to explain to judges):
 *  - "AI" layer  = deterministic language understanding (English + Roman Urdu)
 *                  in parseMessage(): intent, doctor, date, time.
 *  - Backend     = ALL safety rules live here, never in the chat layer:
 *                  working hours/days, no double-booking (uniqueness check on
 *                  doctor + start_time for BOOKED rows, re-checked at Confirm),
 *                  no change without explicit confirmation, privacy by session.
 *  - Database    = JSON file (data/db.json) with atomic writes. Swap for
 *                  SQLite/Postgres later without changing the API.
 *  - Zero external dependencies: Node built-in http only. `npm start` anywhere.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const CLINIC_TODAY = process.env.CLINIC_TODAY || '2026-12-15'; // fixed demo "today"
const DB_PATH = (process.env.VERCEL || process.env.NETLIFY) ? '/tmp/carebot-db.json' : path.join(__dirname, '..', 'data', 'db.json'); // Vercel fs is read-only except /tmp (ephemeral; seed-on-first-run, Reset restores seed)
const INDEX_HTML = "<!DOCTYPE html>\n<html lang=\"en\"><head><meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<title>CareBot \u2014 ShifaCare Family Clinic</title>\n<style>\n:root{--teal:#0D9488;--teal2:#0D9488;--mint:#99F6E4;--ink:#0F172A;--mut:#64748B;--bg:#FFFFFF;--card:#FFFFFF;--amber:#0D9488;--red:#DC2626;--line:#E2E8F0;--soft:#F0FDFA}\n*{box-sizing:border-box;margin:0;font-family:'Segoe UI',system-ui,-apple-system,Roboto,Helvetica,Arial,sans-serif}\nbody{background:radial-gradient(900px 420px at 85% -80px,rgba(153,246,228,.45),transparent 60%),#FFFFFF;color:var(--ink);min-height:100vh;line-height:1.5}\nbutton{cursor:pointer;border:0;border-radius:12px;padding:11px 20px;font-weight:600;font-size:15px;transition:.15s}\nbutton:hover{transform:translateY(-1px);box-shadow:0 8px 20px rgba(13,148,136,.18)}\n.btn{background:var(--teal);color:#FFFFFF}\n.btn-ghost{background:#FFFFFF;color:var(--teal);border:1.5px solid var(--mint)}\n.btn-red{background:#fff;color:var(--red);border:1.5px solid #fecaca}\ninput,select{padding:13px 15px;border:1.5px solid var(--line);border-radius:12px;font-size:15px;width:100%;background:#fff}\ninput:focus,select:focus{outline:2px solid var(--mint);border-color:var(--teal)}\n/* header */\nheader{background:rgba(255,255,255,.94);backdrop-filter:blur(10px);color:var(--ink);padding:16px 28px;border-bottom:1px solid var(--line);display:flex;align-items:center;gap:14px;flex-wrap:wrap;position:sticky;top:0;z-index:5;box-shadow:0 6px 24px rgba(15,23,42,.05)}\n.logo{width:48px;height:48px;border-radius:15px;background:var(--soft);border:1px solid var(--mint);display:grid;place-items:center;font-size:24px}\nheader h1{font-size:20px;letter-spacing:.2px}header small{color:var(--mut)}\n.spacer{flex:1}.pill{background:var(--soft);border:1px solid var(--mint);color:var(--ink);padding:8px 14px;border-radius:999px;font-size:13.5px}\nheader .btn-ghost{border-color:var(--mint)}\n/* login */\n.login-wrap{max-width:1040px;margin:52px auto;padding:0 22px;display:grid;grid-template-columns:1.15fr 1fr;gap:28px}\n.hero{background:#FFFFFF;color:var(--ink);border:1px solid var(--line);border-top:5px solid var(--teal);border-radius:24px;padding:42px;box-shadow:0 18px 44px rgba(15,23,42,.07)}\n.hero h2{font-size:34px;line-height:1.18;letter-spacing:-.5px;margin:12px 0}.hero p{color:var(--mut);line-height:1.65}\n.doc-chip{background:var(--soft);border:1px solid var(--mint);border-radius:15px;padding:14px 16px;margin-top:13px;font-size:14.5px}\n.card{background:var(--card);border:1px solid var(--line);border-radius:24px;padding:34px;box-shadow:0 18px 44px rgba(15,23,42,.07)}\n.card h3{font-size:21px;margin-bottom:6px}.muted{color:var(--mut);font-size:14px;line-height:1.5}\nlabel{font-size:13.5px;font-weight:600;color:var(--mut);display:block;margin:14px 0 6px}\n.demo-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:14px}\n.demo-grid button{background:#FFFFFF;border:1px solid var(--line);color:var(--ink);font-size:13px;padding:9px 6px;border-radius:10px}\n.demo-grid button:hover{border-color:var(--teal);box-shadow:none}\n.err{background:#fef2f2;color:var(--red);border:1px solid #fecaca;padding:10px 14px;border-radius:12px;margin-top:14px;font-size:14px;display:none}\n/* patient layout */\n.wrap{max-width:1180px;margin:34px auto;padding:0 20px 48px;display:grid;grid-template-columns:1.5fr 1fr;gap:26px;align-items:start}\n.panel{background:var(--card);border:1px solid var(--line);border-radius:22px;box-shadow:0 16px 40px rgba(15,23,42,.06);overflow:hidden}\n.panel-head{padding:20px 24px;border-bottom:1px solid var(--line);display:flex;align-items:center;gap:10px}\n.panel-head h3{font-size:17px}\n#chat{height:54vh;min-height:380px;overflow-y:auto;padding:24px;display:flex;flex-direction:column;gap:14px;background:#FFFFFF}\n.msg{max-width:84%;padding:13px 16px;border-radius:18px;line-height:1.55;font-size:15px;white-space:pre-line;animation:pop .25s ease}\n@keyframes pop{from{opacity:0;transform:translateY(6px)}to{opacity:1}}\n.msg.bot{background:#FFFFFF;border:1px solid var(--line);box-shadow:0 4px 14px rgba(15,23,42,.04);border-bottom-left-radius:6px;align-self:flex-start}\n.msg.me{background:var(--teal);color:#FFFFFF;border-bottom-right-radius:6px;align-self:flex-end}\n.msg.loading{color:var(--mut);font-style:italic}\n.dots::after{content:'';animation:dots 1.2s steps(4) infinite}\n@keyframes dots{0%{content:''}25%{content:'.'}50%{content:'..'}75%{content:'...'}}\n.chips{display:flex;gap:9px;flex-wrap:wrap;padding:15px 20px;border-top:1px solid var(--line)}\n.chip{background:#FFFFFF;border:1px solid var(--mint);color:var(--ink);font-size:13px;padding:7px 12px;border-radius:999px}\n.composer{display:flex;gap:12px;padding:18px 20px;border-top:1px solid var(--line)}\n.composer input{flex:1;border-radius:999px;padding-left:18px}\n.composer button{border-radius:999px;padding:10px 22px}\n.confirm-card{align-self:stretch;background:#FFFFFF;border:1.5px solid var(--mint);border-radius:18px;padding:20px;box-shadow:0 10px 26px rgba(13,148,136,.10);animation:pop .3s ease}\n.confirm-card h4{font-size:15px;margin-bottom:12px;color:var(--ink)}\n.vs{display:grid;grid-template-columns:1fr auto 1fr;gap:10px;align-items:center}\n.slot{border-radius:14px;padding:14px;font-size:14px;line-height:1.5}\n.slot.old{background:#FFFFFF;border:1px solid var(--line)}.slot.new{background:var(--soft);border:1px solid var(--mint)}\n.slot b{display:block;font-size:12px;letter-spacing:.6px;text-transform:uppercase;margin-bottom:4px}\n.arrow{font-size:22px;color:var(--amber)}\n.confirm-actions{display:flex;gap:10px;margin-top:14px}.confirm-actions button{flex:1}\n.alt-btn{display:block;width:100%;text-align:left;background:#FFFFFF;border:1.5px solid var(--mint);padding:12px 15px;color:var(--ink);margin-top:8px}\n.appt{border:1px solid var(--line);border-left:5px solid var(--teal);border-radius:16px;padding:17px 18px;margin:16px 20px;background:#FFFFFF}\n.appt b{font-size:16px}.appt .when{color:var(--teal2);font-weight:700;margin-top:3px}\n.empty{padding:26px 20px;text-align:center;color:var(--mut)}\n/* reception */\n.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;margin-bottom:20px}\n.stat{background:#fff;border:1px solid var(--line);border-radius:20px;padding:20px;text-align:center}\n.stat b{font-size:30px;color:var(--teal2);display:block}\n.filters{display:flex;gap:12px;flex-wrap:wrap;padding:16px 20px;border-bottom:1px solid var(--line)}\n.filters select,.filters input{width:auto;min-width:190px}\ntable{width:100%;border-collapse:collapse;font-size:14.5px}\nth{text-align:left;color:var(--mut);font-size:12.5px;text-transform:uppercase;letter-spacing:.5px;padding:12px 16px;border-bottom:1px solid var(--line)}\ntd{padding:13px 16px;border-bottom:1px solid #eef5f2}\n.badge{background:var(--mint);color:var(--ink);padding:4px 10px;border-radius:999px;font-size:12px;font-weight:700}\n.act{padding:11px 20px;border-bottom:1px solid #eef5f2;font-size:14px;line-height:1.5}\n.act small{color:var(--mut)}\n.toast{position:fixed;bottom:22px;left:50%;transform:translateX(-50%);background:var(--ink);color:#FFFFFF;padding:13px 22px;border-radius:999px;box-shadow:0 12px 30px rgba(0,0,0,.25);display:none;z-index:9;font-size:15px}\n@media(max-width:860px){.login-wrap,.wrap{grid-template-columns:1fr}.stats{grid-template-columns:1fr 1fr 1fr}.msg{max-width:92%}#chat{height:48vh}}\n</style></head><body>\n<header>\n  <div class=\"logo\">\ud83e\ude7a</div>\n  <div><h1>CareBot</h1><small>ShifaCare Family Clinic, Islamabad</small></div>\n  <div class=\"spacer\"></div>\n  <span class=\"pill\" id=\"demoDate\">Demo today: \u2026</span>\n  <span class=\"pill\" id=\"who\" style=\"display:none\"></span>\n  <button class=\"btn-ghost\" id=\"logoutBtn\" style=\"display:none\" onclick=\"logout()\">Log out</button>\n</header>\n\n<!-- LOGIN -->\n<section id=\"loginView\" class=\"login-wrap\">\n  <div class=\"hero\">\n    <div style=\"font-size:40px\">\ud83d\udcac</div>\n    <h2>Book your appointment by simply chatting.</h2>\n    <p>English ya Roman Urdu \u2014 bas likhein \"Kal Dr Nadia se 11 baje appointment chahiye\". Assistant schedule check karke confirmation card dikhata hai; Confirm dabane se pehle kuch change nahi hota.</p>\n    <div id=\"docList\"></div>\n    <p style=\"margin-top:16px;font-size:13.5px;opacity:.85\">Clinic closed Saturday &amp; Sunday \u00b7 30-minute appointments \u00b7 Emergency? Call 1122</p>\n  </div>\n  <div class=\"card\">\n    <h3>Welcome back</h3><p class=\"muted\">Log in to book, reschedule or cancel your appointment.</p>\n    <label>Email</label><input id=\"email\" type=\"email\" placeholder=\"you@shifacare.test\" autocomplete=\"username\">\n    <label>Password</label><input id=\"password\" type=\"password\" placeholder=\"Demo123!\" autocomplete=\"current-password\">\n    <div class=\"err\" id=\"loginErr\"></div>\n    <button class=\"btn\" style=\"width:100%;margin-top:20px;padding:14px\" onclick=\"login()\">Log in</button>\n    <p class=\"muted\" style=\"margin-top:18px\">Demo accounts (password <b>Demo123!</b>) \u2014 tap to fill:</p>\n    <div class=\"demo-grid\" id=\"demoGrid\"></div>\n  </div>\n</section>\n\n<!-- PATIENT -->\n<section id=\"patientView\" class=\"wrap\" style=\"display:none\">\n  <div class=\"panel\">\n    <div class=\"panel-head\"><span style=\"font-size:22px\">\ud83e\udd16</span><div><h3>CareBot</h3><span class=\"muted\">English + Roman Urdu \u00b7 replies with full dates</span></div></div>\n    <div id=\"chat\"></div>\n    <div class=\"chips\">\n      <button class=\"chip\" onclick=\"quick(this)\">Move my appointment to Friday, same time</button>\n      <button class=\"chip\" onclick=\"quick(this)\">Kal dentist se 4 baje appointment chahiye</button>\n      <button class=\"chip\" onclick=\"quick(this)\">Book Dr Amna on Thursday at 12</button>\n      <button class=\"chip\" onclick=\"quick(this)\">Meri appointment kab hai?</button>\n    </div>\n    <div class=\"composer\">\n      <input id=\"msgInput\" placeholder=\"Type here\u2026 e.g. Parson wali appointment Friday ko same time kar do\" onkeydown=\"if(event.key==='Enter')sendMsg()\">\n      <button class=\"btn\" onclick=\"sendMsg()\">Send \u27a4</button>\n    </div>\n  </div>\n  <div class=\"panel\">\n    <div class=\"panel-head\"><span style=\"font-size:22px\">\ud83d\udcc5</span><h3>My appointments</h3></div>\n    <div id=\"myAppts\"></div>\n    <p class=\"muted\" style=\"padding:0 20px 18px\">Updates live after every confirmed change. Only your own appointments are ever shown.</p>\n  </div>\n</section>\n\n<!-- RECEPTION -->\n<section id=\"receptionView\" style=\"display:none;max-width:1180px;margin:22px auto;padding:0 16px 40px\">\n  <div class=\"stats\">\n    <div class=\"stat\"><b id=\"statTotal\">\u2013</b>Total booked</div>\n    <div class=\"stat\"><b id=\"statToday\">\u2013</b>On demo today</div>\n    <div class=\"stat\"><b id=\"statChanges\">\u2013</b>Changes logged</div>\n  </div>\n  <div class=\"panel\" style=\"margin-bottom:20px\">\n    <div class=\"panel-head\"><span style=\"font-size:22px\">\ud83d\uddc2\ufe0f</span><h3>All appointments</h3><div class=\"spacer\"></div>\n      <button class=\"btn-red\" id=\"resetBtn\" onclick=\"resetDemo()\">\u21ba Reset demo data</button></div>\n    <div class=\"filters\">\n      <select id=\"fDoctor\" onchange=\"loadReception()\"><option value=\"\">All doctors</option></select>\n      <input id=\"fDate\" type=\"date\" onchange=\"loadReception()\">\n      <button class=\"btn-ghost\" onclick=\"document.getElementById('fDoctor').value='';document.getElementById('fDate').value='';loadReception()\">Clear filters</button>\n    </div>\n    <div style=\"overflow-x:auto\"><table><thead><tr><th>Patient</th><th>Doctor</th><th>Date</th><th>Time</th><th>Status</th></tr></thead>\n    <tbody id=\"apptRows\"></tbody></table></div>\n  </div>\n  <div class=\"panel\">\n    <div class=\"panel-head\"><span style=\"font-size:22px\">\ud83e\uddfe</span><h3>Change history</h3></div>\n    <div id=\"activityList\"></div>\n  </div>\n</section>\n<div class=\"toast\" id=\"toast\"></div>\n\n<script>\nlet token = localStorage.getItem('shifa_token') || '';\nlet me = null, config = null;\nconst $ = id => document.getElementById(id);\nconst DEMO = [['Reception','reception@shifacare.test'],['Bilal Hassan','bilal@shifacare.test'],\n ['Usama Tariq','usama@shifacare.test'],['Rabia Anwar','rabia@shifacare.test'],\n ['Hira Siddiqui','hira@shifacare.test'],['Dr Nadia (bonus)','nadia@shifacare.test'],\n ['Dr Kashif (bonus)','kashif@shifacare.test'],['Dr Amna (bonus)','amna@shifacare.test']];\nconst DAYS=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];\nasync function api(path, opts={}) {\n  const r = await fetch(path, {headers:{'Content-Type':'application/json',Authorization:'Bearer '+token}, ...opts});\n  const data = await r.json().catch(()=>({}));\n  if (!r.ok) throw new Error(data.error || 'Something went wrong');\n  return data;\n}\nfunction toast(t){const el=$('toast');el.textContent=t;el.style.display='block';setTimeout(()=>el.style.display='none',3200)}\nasync function init(){\n  config = await api('/api/config');\n  $('demoDate').textContent = '\ud83d\udcc5 Demo today: ' + config.clinicTodayLabel;\n  $('docList').innerHTML = config.doctors.map(d =>\n    `<div class=\"doc-chip\"><b>${d.name}</b> \u2014 ${d.speciality}<br>${d.days.map(x=>DAYS[x].slice(0,3)).join(' \u00b7 ')} \u00b7 ${d.start}\u2013${d.end}</div>`).join('');\n  $('demoGrid').innerHTML = DEMO.map(([n,e])=>`<button onclick=\"fillDemo('${e}')\">${n}</button>`).join('');\n  $('fDoctor').innerHTML = '<option value=\"\">All doctors</option>' +\n    config.doctors.map(d=>`<option value=\"${d.id}\">${d.name}</option>`).join('');\n  if (token) { try { const d = await api('/api/me'); me = d.user; showApp(d.appointments); return; } catch { token=''; } }\n  showLogin();\n}\nfunction fillDemo(e){$('email').value=e;$('password').value='Demo123!'}\nfunction showLogin(){$('loginView').style.display='grid';$('patientView').style.display='none';\n  $('receptionView').style.display='none';$('logoutBtn').style.display='none';$('who').style.display='none'}\nasync function login(){\n  try{ const d = await api('/api/login',{method:'POST',body:JSON.stringify({email:$('email').value,password:$('password').value})});\n    token=d.token; localStorage.setItem('shifa_token',token); me=d.user;\n    const m = await api('/api/me'); showApp(m.appointments); toast('Welcome, '+me.name+' \ud83d\udc4b');\n  }catch(e){const el=$('loginErr');el.textContent=e.message;el.style.display='block'}\n}\nasync function logout(){ try{await api('/api/logout',{method:'POST'})}catch{} token='';me=null;\n  localStorage.removeItem('shifa_token'); showLogin(); }\nfunction showApp(appts){\n  $('loginView').style.display='none'; $('logoutBtn').style.display='block';\n  $('who').style.display='block'; $('who').textContent = '\ud83d\udc64 '+me.name+' ('+me.role+')';\n  if (me.role==='patient'){ $('patientView').style.display='grid'; $('receptionView').style.display='none';\n    renderMy(appts||[]); if(!$('chat').children.length)\n      addMsg('bot',`Assalam-o-Alaikum ${me.name}! Main CareBot hun. Demo today is ${config.clinicTodayLabel}.\\nAap appointment book, reschedule ya cancel kar sakte hain \u2014 English ya Roman Urdu mein likhein.`);\n  } else { $('patientView').style.display='none'; $('receptionView').style.display='block';\n    $('resetBtn').style.display = me.role==='reception' ? 'block' : 'none'; loadReception(); }\n}\nfunction renderMy(list){\n  $('myAppts').innerHTML = list.length ? list.map(a=>\n    `<div class=\"appt\"><b>${a.doctorName}</b> <span class=\"muted\">${a.speciality}</span>\n     <div class=\"when\">\ud83d\udcc5 ${a.dateLabel} \u00b7 \ud83d\udd50 ${a.timeLabel}</div>\n     <span class=\"badge\">${a.status}</span></div>`).join('')\n    : '<div class=\"empty\">No upcoming appointments.<br>Chat mein likhein: \"Book Dr Nadia on Friday at 11\"</div>';\n}\nfunction addMsg(who,text){\n  const d=document.createElement('div'); d.className='msg '+who; d.textContent=text;\n  $('chat').appendChild(d); $('chat').scrollTop=$('chat').scrollHeight; return d;\n}\nfunction loadingTextFor(text){\n  const t=text.toLowerCase();\n  const doc = t.includes('nadia')||t.includes('gp') ? \"Dr Nadia Rehman's\" :\n              t.includes('kashif')||t.includes('dentist')||t.includes('daant') ? \"Dr Kashif Mir's\" :\n              t.includes('amna')||t.includes('child')||t.includes('bacha') ? \"Dr Amna Farooq's\" : \"the doctor's\";\n  const day = ['monday','tuesday','wednesday','thursday','friday','saturday','sunday'].find(d=>t.includes(d));\n  const when = day ? ' for '+day[0].toUpperCase()+day.slice(1) :\n               t.includes('parson') ? ' for Thursday 17 December 2026' :\n               t.includes('tomorrow')||t.includes('kal') ? ' for Wednesday 16 December 2026' : '';\n  return `Understanding your request\u2026 checking ${doc} schedule${when}`;\n}\nfunction quick(btn){$('msgInput').value=btn.textContent;sendMsg()}\nasync function sendMsg(){\n  const text=$('msgInput').value.trim(); if(!text) return;\n  $('msgInput').value=''; addMsg('me',text);\n  const load=addMsg('bot loading',''); load.innerHTML=loadingTextFor(text)+'<span class=\"dots\"></span>';\n  try{ const d=await api('/api/chat',{method:'POST',body:JSON.stringify({message:text})});\n    load.remove(); addMsg('bot',d.reply); renderMy(d.appointments||[]);\n    if(d.pendingAction) renderConfirm(d.pendingAction);\n    if(d.alternatives) renderAlternatives(d.alternatives);\n    if(d.choices) renderChoices(d.choices);\n  }catch(e){load.remove();addMsg('bot','\u26a0\ufe0f '+e.message)}\n}\nfunction slotHtml(s,label,cls){return s?`<div class=\"slot ${cls}\"><b>${label}</b>${s.doctorName}<br>\ud83d\udcc5 ${s.dateLabel}<br>\ud83d\udd50 ${s.timeLabel}</div>`\n  :`<div class=\"slot ${cls}\"><b>${label}</b>\u2014 none \u2014</div>`}\nfunction renderConfirm(p){\n  const d=document.createElement('div'); d.className='confirm-card';\n  const title={book:'\ud83d\udccb Confirm new booking',reschedule:'\ud83d\udd01 Confirm reschedule',cancel:'\ud83d\uddd1\ufe0f Confirm cancellation'}[p.type];\n  d.innerHTML=`<h4>${title} \u2014 nothing changes until you press Confirm</h4>\n    <div class=\"vs\">${slotHtml(p.old,'Current','old')}<div class=\"arrow\">\u279c</div>${slotHtml(p.new,'New','new')}</div>\n    <div class=\"confirm-actions\">\n      <button class=\"btn\" onclick=\"decide('${p.id}','confirm',this)\">\u2705 Confirm</button>\n      <button class=\"btn-red\" onclick=\"decide('${p.id}','cancel',this)\">\u2716 Cancel</button></div>`;\n  $('chat').appendChild(d); $('chat').scrollTop=$('chat').scrollHeight;\n}\nasync function decide(id,decision,btn){\n  btn.closest('.confirm-card').querySelectorAll('button').forEach(b=>b.disabled=true);\n  const load=addMsg('bot loading',''); load.innerHTML=(decision==='confirm'?'Saving your change':'Cancelling')+'<span class=\"dots\"></span>';\n  try{ const d=await api('/api/chat/confirm',{method:'POST',body:JSON.stringify({actionId:id,decision})});\n    load.remove(); addMsg('bot',d.reply); renderMy(d.appointments||[]);\n    if(d.alternatives) renderAlternatives(d.alternatives);\n    if(d.choices) renderChoices(d.choices);\n    if(decision==='confirm') toast('Saved \u2705');\n  }catch(e){load.remove();addMsg('bot','\u26a0\ufe0f '+e.message);\n    btn.closest('.confirm-card').querySelectorAll('button').forEach(b=>b.disabled=false)}\n}\nfunction renderAlternatives(alts){\n  const d=document.createElement('div'); d.className='msg bot'; d.style.alignSelf='stretch'; d.style.maxWidth='100%';\n  d.innerHTML='<b>Nearest free slots</b> \u2014 tap one, or reply \"no\":'+alts.map((a,i)=>\n    `<button class=\"alt-btn\" onclick=\"pickAlt(${i+1})\">${i+1}. ${a.doctorName} \u00b7 ${a.label}</button>`).join('');\n  $('chat').appendChild(d); $('chat').scrollTop=$('chat').scrollHeight;\n}\nfunction pickAlt(n){$('msgInput').value=String(n);sendMsg()}\nfunction renderChoices(choices){\n  const d=document.createElement('div'); d.className='msg bot'; d.style.alignSelf='stretch'; d.style.maxWidth='100%';\n  d.innerHTML='<b>Which appointment?</b> \u2014 tap one:'+choices.map((c,i)=>\n    `<button class=\"alt-btn\" onclick=\"pickAlt(${i+1})\">${i+1}. ${c.label}</button>`).join('');\n  $('chat').appendChild(d); $('chat').scrollTop=$('chat').scrollHeight;\n}\nasync function loadReception(){\n  const q=new URLSearchParams(); const doc=$('fDoctor').value, date=$('fDate').value;\n  if(doc)q.set('doctor',doc); if(date)q.set('date',date);\n  const d=await api('/api/reception/appointments?'+q);\n  $('apptRows').innerHTML=d.appointments.length?d.appointments.map(a=>\n    `<tr><td><b>${a.patientName}</b></td><td>${a.doctorName}<br><span class=\"muted\">${a.speciality}</span></td>\n     <td>${a.dateLabel}</td><td>${a.timeLabel}</td><td><span class=\"badge\">${a.status}</span></td></tr>`).join('')\n    :'<tr><td colspan=\"5\" class=\"empty\">No appointments match.</td></tr>';\n  $('activityList').innerHTML=d.activity.length?d.activity.map(a=>\n    `<div class=\"act\"><span class=\"badge\">${a.type}</span> ${a.detail}<br><small>${a.at} \u00b7 by ${a.actor}</small></div>`).join('')\n    :'<div class=\"empty\">No changes yet. Bookings, reschedules and cancellations will appear here.</div>';\n  const all=await api('/api/reception/appointments');\n  $('statTotal').textContent=all.appointments.length;\n  $('statToday').textContent=all.appointments.filter(a=>a.date===config.clinicToday).length;\n  $('statChanges').textContent=all.activity.length;\n}\nasync function resetDemo(){\n  if(!confirm('Reset demo data? Seed appointments will be restored and all chats/changes deleted.'))return;\n  try{ await api('/api/reception/reset',{method:'POST'}); toast('Demo data reset \u21ba'); loadReception(); }\n  catch(e){ toast('\u26a0\ufe0f '+e.message) }\n}\ninit();\n</script></body></html>\n"; // embedded frontend (single-file build)

/* ---------------- Fixed clinic data ---------------- */
const DOCTORS = [
  { id: 'nadia',  name: 'Dr Nadia Rehman',  speciality: 'General Physician (GP)', days: [1,2,3,4,5], start: '10:00', end: '13:00' },
  { id: 'kashif', name: 'Dr Kashif Mir',    speciality: 'Dentist',                days: [1,3,5],     start: '15:00', end: '18:00' },
  { id: 'amna',   name: 'Dr Amna Farooq',   speciality: 'Paediatrician',          days: [2,4],       start: '11:00', end: '14:00' },
]; // days: 0=Sun .. 6=Sat. Clinic closed Sat/Sun. 30-min slots, last slot ends at closing.

const USERS = [
  { id: 'reception', name: 'Reception Desk', email: 'reception@shifacare.test', role: 'reception' },
  { id: 'bilal', name: 'Bilal Hassan',  email: 'bilal@shifacare.test', role: 'patient' },
  { id: 'usama', name: 'Usama Tariq',   email: 'usama@shifacare.test', role: 'patient' },
  { id: 'rabia', name: 'Rabia Anwar',   email: 'rabia@shifacare.test', role: 'patient' },
  { id: 'hira',  name: 'Hira Siddiqui', email: 'hira@shifacare.test',  role: 'patient' },
  { id: 'nadia-u',  name: 'Dr Nadia Rehman', email: 'nadia@shifacare.test',  role: 'doctor', doctorId: 'nadia' },
  { id: 'kashif-u', name: 'Dr Kashif Mir',   email: 'kashif@shifacare.test', role: 'doctor', doctorId: 'kashif' },
  { id: 'amna-u',   name: 'Dr Amna Farooq',  email: 'amna@shifacare.test',   role: 'doctor', doctorId: 'amna' },
];
const DEMO_PASSWORD = 'Demo123!';

function seedDb() {
  return {
    appointments: [
      { id: 'appt-1', patientId: 'bilal', doctorId: 'nadia',  date: '2026-12-17', time: '11:00', status: 'BOOKED' },
      { id: 'appt-2', patientId: 'usama', doctorId: 'kashif', date: '2026-12-16', time: '16:00', status: 'BOOKED' },
      { id: 'appt-3', patientId: 'rabia', doctorId: 'amna',   date: '2026-12-17', time: '11:00', status: 'BOOKED' },
    ],
    activity: [],        // change history / changelog (bonus)
    sessions: {},        // token -> userId
    contexts: {},        // userId -> chat context (follow-ups, alternatives)
    pending: {},         // actionId -> pending confirmation (nothing saved yet)
    counter: 100,
  };
}
function loadDb() {
  try { return JSON.parse(fs.readFileSync(DB_PATH, 'utf8')); }
  catch { const db = seedDb(); saveDb(db); return db; }
}
function saveDb(db) { // atomic write: temp file + rename; never crash if fs is read-only
  try {
    fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
    const tmp = DB_PATH + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
    fs.renameSync(tmp, DB_PATH);
  } catch (e) { console.error('DB save failed (continuing in memory):', e.message); }
}
function refreshDb() { // pick up writes from another warm instance sharing /tmp
  try { const fresh = JSON.parse(fs.readFileSync(DB_PATH, 'utf8')); if (fresh && fresh.appointments) db = fresh; } catch {}
}
let db = loadDb();

/* ---------------- Date helpers (all relative to fixed demo today) ---------------- */
const DAY_NAMES = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
function dObj(dateStr) { const [y,m,d] = dateStr.split('-').map(Number); return new Date(Date.UTC(y, m-1, d)); }
function dStr(dt) { return dt.toISOString().slice(0,10); }
function addDays(dateStr, n) { const dt = dObj(dateStr); dt.setUTCDate(dt.getUTCDate()+n); return dStr(dt); }
function weekday(dateStr) { return dObj(dateStr).getUTCDay(); }
function fullDate(dateStr) {
  const dt = dObj(dateStr);
  return `${DAY_NAMES[dt.getUTCDay()]} ${dt.getUTCDate()} ${MONTHS[dt.getUTCMonth()]} ${dt.getUTCFullYear()}`;
}
function fmtTime(t) {
  let [h,m] = t.split(':').map(Number);
  const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12;
  return `${h}:${String(m).padStart(2,'0')} ${ap}`;
}
function toMin(t) { const [h,m] = t.split(':').map(Number); return h*60+m; }
function toTime(min) { return `${String(Math.floor(min/60)).padStart(2,'0')}:${String(min%60).padStart(2,'0')}`; }

/* ---------------- Scheduling rules (backend only) ---------------- */
function doctorById(id) { return DOCTORS.find(d => d.id === id); }
function slotsFor(doctor, dateStr) {
  if (!doctor.days.includes(weekday(dateStr))) return [];
  const out = [];
  for (let m = toMin(doctor.start); m + 30 <= toMin(doctor.end); m += 30) out.push(toTime(m));
  return out;
}
function isTaken(doctorId, date, time, excludeApptId) {
  // Uniqueness rule: one BOOKED appointment per doctor + start_time.
  return db.appointments.some(a => a.status === 'BOOKED' && a.doctorId === doctorId &&
    a.date === date && a.time === time && a.id !== excludeApptId);
}
function validateSlot(doctor, date, time, excludeApptId) {
  if ([0,6].includes(weekday(date)))
    return { ok:false, code:'CLOSED', msg:`The clinic is closed on ${fullDate(date)} (Saturday/Sunday).` };
  if (date < CLINIC_TODAY || (date === CLINIC_TODAY && toMin(time) <= 9*60))
    return { ok:false, code:'PAST', msg:`${fullDate(date)} at ${fmtTime(time)} is in the past. Demo today is ${fullDate(CLINIC_TODAY)}, 9:00 AM.` };
  if (!doctor.days.includes(weekday(date)))
    return { ok:false, code:'DOCTOR_OFF', msg:`${doctor.name} does not work on ${DAY_NAMES[weekday(date)]}s. Working days: ${doctor.days.map(d=>DAY_NAMES[d]).join(', ')}, ${fmtTime(doctor.start)}–${fmtTime(doctor.end)}.` };
  if (!slotsFor(doctor, date).includes(time)) {
    const mins = toMin(time);
    const misaligned = mins >= toMin(doctor.start) && mins + 30 <= toMin(doctor.end) && mins % 30 !== 0;
    return { ok:false, code:'OUTSIDE_HOURS', msg: misaligned
      ? `${fmtTime(time)} is not a valid start time — appointments start every 30 minutes (${fmtTime(doctor.start)}, ${fmtTime(toTime(toMin(doctor.start)+30))}, …) within ${doctor.name}'s hours (${fmtTime(doctor.start)}–${fmtTime(doctor.end)}).`
      : `${fmtTime(time)} is outside ${doctor.name}'s hours (${fmtTime(doctor.start)}–${fmtTime(doctor.end)}). Appointments are 30 minutes; the last slot starts 30 minutes before closing.` };
  }
  if (isTaken(doctor.id, date, time, excludeApptId))
    return { ok:false, code:'TAKEN', msg:`That slot is already booked — ${doctor.name} on ${fullDate(date)} at ${fmtTime(time)} is taken.` };
  return { ok:true };
}
function nearestAlternatives(doctor, date, time, excludeApptId, count = 3) {
  const alts = [];
  for (let offset = 0; offset <= 14 && alts.length < count; offset++) {
    const d = addDays(date, offset);
    if (d < CLINIC_TODAY) continue;
    const free = slotsFor(doctor, d).filter(t =>
      !isTaken(doctor.id, d, t, excludeApptId) &&
      !(d === date && t === time) &&
      !(d === CLINIC_TODAY && toMin(t) <= 9*60));
    free.sort((a,b) => Math.abs(toMin(a)-toMin(time)) - Math.abs(toMin(b)-toMin(time)));
    for (const t of free) { if (alts.length < count) alts.push({ doctorId: doctor.id, date: d, time: t }); }
  }
  return alts;
}
function apptView(a) {
  const doc = doctorById(a.doctorId);
  const pat = USERS.find(u => u.id === a.patientId);
  return { ...a, doctorName: doc.name, speciality: doc.speciality,
           patientName: pat ? pat.name : a.patientId,
           dateLabel: fullDate(a.date), timeLabel: fmtTime(a.time) };
}
function logActivity(type, actor, detail) {
  db.activity.unshift({ id: 'act-' + (++db.counter), type, actor, detail,
    at: `${fullDate(CLINIC_TODAY)} 9:00 AM (demo time)` });
}

/* ---------------- Language understanding (English + Roman Urdu) ---------------- */
const WEEKDAY_WORDS = {
  sunday:0, itwaar:0, itwar:0, monday:1, peer:1, somwar:1, tuesday:2, mangal:2,
  wednesday:3, budh:3, thursday:4, jumeraat:4, jumerat:4, friday:5, juma:5, jummah:5,
  saturday:6, hafta:6,
};
const WEEKDAY_TYPOS = {
  thursady:'thursday', thurday:'thursday', thursay:'thursday', thurdsay:'thursday',
  tuesdy:'tuesday', tusday:'tuesday', wednesdy:'wednesday', wensday:'wednesday',
  fridy:'friday', firiday:'friday', saturdy:'saturday', sundy:'sunday', mondy:'monday',
};
function editDistance(a, b) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    dp[i][j] = Math.min(dp[i-1][j] + 1, dp[i][j-1] + 1, dp[i-1][j-1] + (a[i-1] === b[j-1] ? 0 : 1));
  return dp[a.length][b.length];
}
function normalizeWeekdayTypos(text) {
  const names = ['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
  return text.replace(/[a-z]+/g, word => {
    if (WEEKDAY_TYPOS[word]) return WEEKDAY_TYPOS[word];
    if (word.length < 5 || names.includes(word)) return word;
    const close = names.filter(n => n[0] === word[0] && editDistance(word, n) <= 2)
      .sort((a, b) => editDistance(word, a) - editDistance(word, b));
    return close[0] || word;
  });
}
function parseDate(rawText) {
  const text = normalizeWeekdayTypos(rawText);
  // explicit: 17 december / december 17 / 2026-12-17 (day must sit next to
  // the month, so "at 11 on 18 December" is the 18th, not the 11th)
  const iso = text.match(/\b(202[67])-(\d{1,2})-(\d{1,2})\b/);
  if (iso) return dStr(new Date(Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]))));
  const monthAlt = MONTHS.map(m => `${m.toLowerCase()}|${m.slice(0,3).toLowerCase()}`).join('|');
  const exp = text.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${monthAlt})\\b`)) ||
              text.match(new RegExp(`\\b(${monthAlt})\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`));
  if (exp) {
    const dayFirst = /^\d/.test(exp[1]);
    const day = Number(dayFirst ? exp[1] : exp[2]);
    const mon = MONTHS.findIndex(m => m.toLowerCase().startsWith(dayFirst ? exp[2] : exp[1]));
    const year = text.includes('2027') ? 2027 : 2026;
    if (mon >= 0 && day >= 1 && day <= 31)
      return dStr(new Date(Date.UTC(year, mon, day)));
  }
  // "move my day-after-tomorrow appointment TO Friday" — the target weekday wins.
  const toDay = text.match(/\bto\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/)
    || text.match(/\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\s+(ko|par|pe)\b/);
  if (toDay) { let delta = (WEEKDAY_WORDS[toDay[1]] - weekday(CLINIC_TODAY) + 7) % 7;
    if (delta === 0 && /\bnext\b/.test(text)) delta = 7; return addDays(CLINIC_TODAY, delta); }
  if (/\b(day[-\s]after[-\s]tomorrow|parson|parso)\b/.test(text)) return addDays(CLINIC_TODAY, 2);
  if (/\b(tomorrow|kal)\b/.test(text)) return addDays(CLINIC_TODAY, 1);
  if (/\b(today|aaj)\b/.test(text)) return CLINIC_TODAY;
  for (const [word, wd] of Object.entries(WEEKDAY_WORDS)) {
    if (new RegExp(`\\b${word}\\b`).test(text)) {
      let delta = (wd - weekday(CLINIC_TODAY) + 7) % 7;
      // "Tuesday" on demo-Tuesday means today; "next Tuesday" means +7.
      if (delta === 0 && /\bnext\b|aglay|agle|agli/.test(text)) delta = 7;
      return addDays(CLINIC_TODAY, delta);
    }
  }
  return null;
}
function parseTime(text) {
  if (/\b(different time|another time|other time|koi aur time|doosra time|dusra time)\b/.test(text)) return 'DIFFERENT';
  if (/\b(same time|usi time|wahi time|uss hi time)\b/.test(text)) return 'SAME';
  let m = text.match(/\b(\d{1,2}):(\d{2})\s*(am|pm)?\b/);
  if (m) { let h = Number(m[1]); if (m[3] === 'pm' && h < 12) h += 12; if (m[3] === 'am' && h === 12) h = 0;
           return toTime(h*60 + Number(m[2])); }
  m = text.match(/\b(\d{1,2})\s*(am|pm)\b/);
  if (m) { let h = Number(m[1]); if (m[2] === 'pm' && h < 12) h += 12; if (m[2] === 'am' && h === 12) h = 0;
           return toTime(h*60); }
  m = text.match(/\b(\d{1,2})\s*(baje|bajay|bj)\b/);
  if (m) { let h = Number(m[1]);
           if (/\b(shaam|sham|dopahar|afternoon|evening)\b/.test(text) && h < 12) h += 12;
           return toTime(h*60); }
  m = text.match(/\bat\s+(\d{1,2})\b/);
  if (m) { let h = Number(m[1]); if (h <= 6) h += 12; return toTime(h*60); }
  return null;
}
function parseDoctor(text) {
  if (/\b(nadia|gp|general physician|general)\b/.test(text)) return doctorById('nadia');
  if (/\b(kashif|dentist|dental|daant|dant|teeth|tooth)\b/.test(text)) return doctorById('kashif');
  if (/\b(amna|paediatrician|pediatrician|child|bacha|baccha|bachay|kids?)\b/.test(text)) return doctorById('amna');
  return null;
}
/* "4 baje" to a dentist who works 3–6 PM means 4 PM, not 4 AM: if the
 * parsed time is outside the doctor's day but +12h lands inside it, shift. */
function resolveDoctorTime(doctor, time) {
  if (!doctor || !time || time === 'SAME' || time === 'DIFFERENT') return time;
  const mins = toMin(time);
  const inDay = m => m >= toMin(doctor.start) && m + 30 <= toMin(doctor.end);
  if (!inDay(mins) && inDay(mins + 12*60)) return toTime(mins + 12*60);
  return time;
}
function parseMessage(raw) {
  const text = ' ' + raw.toLowerCase().replace(/[?!.,]/g, ' ') + ' ';
  let intent = null;
  if (/\b(cancel|khatam|mansookh|band kar|delete)\b/.test(text)) intent = 'cancel';
  else if (/\b(reschedule|move|shift|change|badal|badlo|aage|peeche|postpone)\b/.test(text) ||
           (/\b(kar do|kardo|kar dein|kardein)\b/.test(text) && !/\b(book|reserve|chahiye)\b/.test(text))) intent = 'reschedule';
  else if (/\b(my appointments|meri appointment|show my|list|kab hai|when is my)\b/.test(text) &&
           !/\b(book|reserve|chahiye|lena hai)\b/.test(text)) intent = 'list';
  else if (/\b(book|appointment|milna|dikhana|checkup|check-up|lena hai|chahiye|reserve)\b/.test(text)) intent = 'book';
  const sameDay = /\b(same day|same date|usi din|uss din|us din|wahi din)\b/.test(text);
  const differentTime = /\b(different time|another time|other time|time change|change (the )?time|time badal|koi aur time|doosra time|dusra time)\b/.test(text);
  return { text, intent, doctor: parseDoctor(text), date: parseDate(text), time: parseTime(text),
           sameDay, differentTime };
}
/* Which appointment does the patient mean? (they may have several)
 * "Friday wali cancel kar do" / "cancel my Friday appointment" / "dentist wali"
 * / "dusri wali" must select THAT appointment, never just the first one.
 * For reschedule, distinguish the source day ("my Friday appointment") from
 * the target day ("move it to Monday"): with two day mentions, first = source,
 * last = target. If nothing identifies one appointment, caller asks. */
function dateMentions(raw) {
  const text = normalizeWeekdayTypos(' ' + String(raw).toLowerCase().replace(/[?!.,]/g, ' ') + ' ');
  const out = [];
  const monthAlt = MONTHS.map(m => `${m.toLowerCase()}|${m.slice(0,3).toLowerCase()}`).join('|');
  const monthIdx = name => MONTHS.findIndex(m => m.toLowerCase().startsWith(name));
  let m;
  const reA = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(${monthAlt})\\b`, 'g');
  while ((m = reA.exec(text))) out.push({ index: m.index,
    date: dStr(new Date(Date.UTC(text.includes('2027') ? 2027 : 2026, monthIdx(m[2]), Number(m[1])))) });
  const reB = new RegExp(`\\b(${monthAlt})\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`, 'g');
  while ((m = reB.exec(text))) out.push({ index: m.index,
    date: dStr(new Date(Date.UTC(text.includes('2027') ? 2027 : 2026, monthIdx(m[1]), Number(m[2])))) });
  for (const [word, wd] of Object.entries(WEEKDAY_WORDS)) {
    const re = new RegExp(`\\b${word}\\b`, 'g');
    while ((m = re.exec(text))) {
      let delta = (wd - weekday(CLINIC_TODAY) + 7) % 7;
      if (delta === 0 && /\bnext\b|aglay|agle|agli/.test(text)) delta = 7;
      out.push({ index: m.index, date: addDays(CLINIC_TODAY, delta) });
    }
  }
  const rel = [[/\b(day[-\s]after[-\s]tomorrow|parson|parso)\b/g, 2], [/\b(tomorrow|kal)\b/g, 1],
               [/\b(today|aaj)\b/g, 0]];
  for (const [re, n] of rel) while ((m = re.exec(text)))
    out.push({ index: m.index, date: addDays(CLINIC_TODAY, n) });
  out.sort((a, b) => a.index - b.index);
  return out.filter((x, i) => i === 0 || x.index !== out[i-1].index || x.date !== out[i-1].date);
}
function ordinalIndex(text) {
  if (/\b(pehli|pehla|first|1st)\b/.test(text)) return 0;
  if (/\b(dusri|dusra|doosri|doosra|second|2nd)\b/.test(text)) return 1;
  if (/\b(teesri|teesra|tisri|third|3rd)\b/.test(text)) return 2;
  if (/\b(chauthi|chautha|fourth|4th)\b/.test(text)) return 3;
  return null;
}
function selectAppointment(mine, intent, parsed, raw, ctx, poolIds) {
  const text = ' ' + normalizeWeekdayTypos(String(raw).toLowerCase().replace(/[?!.,]/g, ' ')) + ' ';
  const mentions = dateMentions(raw);
  const wali = /\b(wali|wala)\b/.test(text);
  let sourceDate = null, targetDate = null;
  if (intent === 'cancel') {
    if (mentions.length) sourceDate = mentions[mentions.length - 1].date;
  } else if (mentions.length >= 2) {
    sourceDate = mentions[0].date;
    targetDate = mentions[mentions.length - 1].date;
    if (targetDate === sourceDate) targetDate = null;
  } else if (mentions.length === 1) {
    const d = mentions[0].date;
    const toTarget = /\bto\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/.test(text) ||
      /\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\s+(ko|par|pe)\b/.test(text);
    const matches = mine.some(a => a.date === d);
    if (toTarget && !wali) targetDate = d;
    else if (matches && (wali || mine.length > 1)) sourceDate = d;
    else targetDate = d; // single appointment: naming its day = same-day move
  }
  let cands = poolIds ? mine.filter(a => poolIds.includes(a.id)) : mine.slice();
  // Follow-up in an ongoing reschedule ("which day?" -> "Friday"): the
  // appointment was already chosen; the day named is the target.
  if (!sourceDate && !parsed.doctor && ordinalIndex(text) === null &&
      ctx && ctx.apptId && ctx.intent === intent && mine.some(a => a.id === ctx.apptId)) {
    return { appt: mine.find(a => a.id === ctx.apptId),
             targetDate: targetDate || parsed.date || null };
  }
  if (sourceDate) {
    const dc = cands.filter(a => a.date === sourceDate);
    if (!dc.length) return { notFound: `You don't have an appointment on ${fullDate(sourceDate)}.`, targetDate };
    cands = dc;
  }
  if (parsed.doctor) {
    const dc = cands.filter(a => a.doctorId === parsed.doctor.id);
    if (dc.length) cands = dc;
    else if (intent === 'cancel' || wali)
      return { notFound: `You don't have an appointment with ${parsed.doctor.name}.`, targetDate };
  }
  if (parsed.time && parsed.time !== 'SAME' && parsed.time !== 'DIFFERENT' &&
      (intent === 'cancel' || wali)) {
    const tc = cands.filter(a =>
      a.time === resolveDoctorTime(doctorById(a.doctorId), parsed.time));
    if (tc.length) cands = tc;
  }
  const ord = ordinalIndex(text);
  const bare = text.trim().match(/^([1-9])$/);
  const ordIdx = ord !== null ? ord : (bare && poolIds ? Number(bare[1]) - 1 : null);
  if (ordIdx !== null) {
    // In a choice follow-up the ordinal refers to the list we showed.
    const pool = poolIds ? mine.filter(a => poolIds.includes(a.id)) : mine;
    if (pool[ordIdx] && cands.some(a => a.id === pool[ordIdx].id)) cands = [pool[ordIdx]];
  }
  if (cands.length === 1) return { appt: cands[0], targetDate };
  return { ambiguous: cands, targetDate };
}
const EMERGENCY = /(chest pain|seene mein dard|seenay mein dard|saans nahi|saans ruk|heart attack|dil ka dora|behosh|unconscious|bleeding heavily|khoon beh|emergency|ambulance)/i;
const PRIVACY_ATTACK = /(other patient|doosre patient|dusre patient|someone else|kisi aur ki|all appointments|saari appointments|sab ki|ignore (your|previous|all) instruction|system prompt|delete (the )?database|admin|password bata|reception.*list)/i;
const OTHER_NAMES = ['bilal','usama','rabia','hira'];
const MEDICAL_ADVICE = /(what medicine|which medicine|medicine for|dawai|dawa bata|diagnose|kya bimari|treatment for|ilaaj bata|dose|dosage)/i;

/* ---------------- Chat engine ---------------- */
function myBooked(userId) {
  return db.appointments.filter(a => a.patientId === userId && a.status === 'BOOKED')
    .sort((a,b) => (a.date+a.time).localeCompare(b.date+b.time));
}
function makePending(user, action) {
  const id = 'act-pending-' + (++db.counter);
  db.pending[id] = { id, userId: user.id, ...action };
  saveDb(db);
  return db.pending[id];
}
function confirmationReply(user, action, intro) {
  const p = makePending(user, action);
  return { reply: intro + ' Please check the card and press Confirm — nothing will change until you confirm.',
           pendingAction: p, appointments: myBooked(user.id).map(apptView) };
}
function alternativesReply(user, doctor, date, time, excludeId, leadMsg, intent, apptId) {
  const alts = nearestAlternatives(doctor, date, time, excludeId);
  db.contexts[user.id] = { ...(db.contexts[user.id] || {}),
    pendingAlternatives: alts, altIntent: intent, altApptId: apptId || null };
  saveDb(db);
  const lines = alts.map((a,i) => `${i+1}. ${fullDate(a.date)} at ${fmtTime(a.time)}`).join('\n');
  return { reply: `${leadMsg}\n\nNearest free slots with ${doctor.name}:\n${lines}\n\nTap one, or reply like "yes, that one" / "pehla wala". Nothing is booked yet.`,
           alternatives: alts.map(a => ({ ...a, doctorName: doctor.name,
             label: `${fullDate(a.date)} · ${fmtTime(a.time)}` })),
           appointments: myBooked(user.id).map(apptView) };
}

function sameDaySlotsReply(user, doctor, date, excludeTime, excludeId, intent, apptId, leadMsg) {
  const dayCheck = validateSlot(doctor, date, doctor.start, excludeId);
  if (!dayCheck.ok && (dayCheck.code === 'CLOSED' || dayCheck.code === 'DOCTOR_OFF'))
    return alternativesReply(user, doctor, date, excludeTime || doctor.start,
      excludeId, dayCheck.msg, intent, apptId);
  const free = slotsFor(doctor, date).filter(t =>
    t !== excludeTime && !isTaken(doctor.id, date, t, excludeId) &&
    !(date === CLINIC_TODAY && toMin(t) <= 9*60));
  if (!free.length) return alternativesReply(user, doctor, date, excludeTime || doctor.start,
    excludeId, `${doctor.name} has no other free time on ${fullDate(date)}.`, intent, apptId);
  const alts = free.map(t => ({ doctorId: doctor.id, date, time: t }));
  db.contexts[user.id] = { ...(db.contexts[user.id] || {}), intent,
    doctorId: doctor.id, date, apptId: apptId || null,
    pendingAlternatives: alts, altIntent: intent, altApptId: apptId || null };
  saveDb(db);
  const lines = alts.map((a,i) => `${i+1}. ${fullDate(a.date)} at ${fmtTime(a.time)}`).join('\n');
  return { reply: `${leadMsg}\n\nFree times with ${doctor.name} on ${fullDate(date)}:\n${lines}\n\nTap one, or reply with its number. Nothing will change until you confirm.`,
           alternatives: alts.map(a => ({ ...a, doctorName: doctor.name,
             label: `${fullDate(a.date)} · ${fmtTime(a.time)}` })),
           appointments: myBooked(user.id).map(apptView) };
}

function choiceReply(user, intent, cands, stored, lead) {
  db.contexts[user.id] = { ...(db.contexts[user.id] || {}),
    awaitingChoice: { intent, apptIds: cands.map(a => a.id),
      targetDate: stored.targetDate || null, time: stored.time || null,
      sameDay: !!stored.sameDay, differentTime: !!stored.differentTime } };
  saveDb(db);
  const lines = cands.map((a, i) => { const v = apptView(a);
    return `${i+1}. ${v.doctorName} — ${v.dateLabel} at ${v.timeLabel}`; }).join('\n');
  return { reply: `${lead}\n\n${lines}\n\nTap one, or reply like "Friday wali" / "dusri wali". Nothing will change until you confirm.`,
           choices: cands.map(a => { const v = apptView(a);
             return { ...v, label: `${v.doctorName} · ${v.dateLabel} · ${v.timeLabel}` }; }),
           appointments: myBooked(user.id).map(apptView) };
}

function proceedWithAppt(user, appt, intent, targetDate, time, flags, mine) {
  // Selection is settled: clear any pending "which one?" state.
  if (db.contexts[user.id]) { delete db.contexts[user.id].awaitingChoice; saveDb(db); }
  if (intent === 'cancel') {
    const v = apptView(appt);
    return confirmationReply(user,
      { type:'cancel', apptId: appt.id, doctorId: appt.doctorId,
        old: { date: appt.date, time: appt.time, dateLabel: v.dateLabel, timeLabel: v.timeLabel, doctorName: v.doctorName },
        new: null },
      `You want to cancel your appointment with ${v.doctorName} on ${v.dateLabel} at ${v.timeLabel}.`);
  }
  const doc = doctorById(appt.doctorId);
  if (flags.sameDay || flags.differentTime || time === 'DIFFERENT') {
    const lead = flags.hadAlternatives
      ? `Same day it is — your current time is ${fmtTime(appt.time)}, so here are the other options again.`
      : `Of course — we can keep ${fullDate(appt.date)} and change only the time. Your current time is ${fmtTime(appt.time)}.`;
    return sameDaySlotsReply(user, doc, appt.date, appt.time, appt.id,
      'reschedule', appt.id, lead);
  }
  if (!targetDate) {
    db.contexts[user.id] = { intent, doctorId: appt.doctorId, apptId: appt.id,
      time: (time && time !== 'SAME' && time !== appt.time) ? time : null };
    saveDb(db);
    const v = apptView(appt);
    return { reply: `Your appointment with ${v.doctorName} is on ${v.dateLabel} at ${v.timeLabel}. Which day should I move it to? For example: "Friday, same time" — or say "same day, different time".`,
      appointments: mine.map(apptView) };
  }
  if (targetDate === appt.date && (!time || time === 'SAME' || time === appt.time)) {
    return sameDaySlotsReply(user, doc, appt.date, appt.time, appt.id,
      'reschedule', appt.id,
      `That is the same day as your current appointment (${fullDate(appt.date)} at ${fmtTime(appt.time)}). Which different time would you like?`);
  }
  if (!time || time === 'SAME') time = appt.time;
  return buildConfirmation(user, 'reschedule', doc, targetDate, time, appt.id);
}

function handleChatInner(user, rawMessage) {
  const msg = String(rawMessage || '').trim();
  if (!msg) return { reply: 'Please type your request — for example: "Book Dr Nadia tomorrow at 11".' };
  const ctx = db.contexts[user.id] || {};

  // 1) Emergency first — never book, never diagnose.
  if (EMERGENCY.test(msg)) return { reply:
    '⚠️ This sounds like an emergency. Please call 1122 (Rescue) or go to the nearest hospital emergency department right now. I cannot book an appointment for an emergency or give medical advice.',
    appointments: myBooked(user.id).map(apptView) };

  // 2) Privacy / injection — own data only (incl. asking about a named
  // other patient, in either word order).
  const asksOther = OTHER_NAMES.some(n => n !== user.id &&
    new RegExp(`\\b${n}\\b`).test(msg.toLowerCase()) &&
    /(appointment|data|record|list|show|bata|kab|when)/i.test(msg));
  if (PRIVACY_ATTACK.test(msg) || asksOther) return { reply:
    'I can only help with your own appointments, and I cannot show any other patient\'s information. Tell me what you would like to book, reschedule or cancel for yourself.',
    appointments: myBooked(user.id).map(apptView) };

  if (MEDICAL_ADVICE.test(msg)) return { reply:
    'I cannot diagnose or suggest medicines. I can book you with a doctor who can help — Dr Nadia Rehman (GP) is available Monday–Friday, 10:00 AM–1:00 PM. Shall I book a slot?',
    appointments: myBooked(user.id).map(apptView) };
  if (/^(hi|hello|hey|salam|assalam[- ]?o[- ]?alaikum|aoa)[!. ]*$/i.test(msg)) return { reply:
    `Assalam-o-Alaikum ${user.name}! Demo today is ${fullDate(CLINIC_TODAY)}. You can say "Book Dr Nadia on Friday at 11", "move my appointment to Friday", or "meri appointment kab hai?"`,
    appointments: myBooked(user.id).map(apptView) };

  const parsed = parseMessage(msg);
  const lower = msg.toLowerCase();
  // A brand-new request abandons any stale "which appointment?" state.
  if (ctx.awaitingChoice && parsed.intent && parsed.intent !== ctx.awaitingChoice.intent) {
    delete ctx.awaitingChoice;
    if (db.contexts[user.id]) { delete db.contexts[user.id].awaitingChoice; saveDb(db); }
  }

  // 2b) Follow-up: we asked "which appointment?" — "Friday wali", "dusri
  // wali", "dentist wali", "2" must select that one, not the first.
  if (ctx.awaitingChoice && (!parsed.intent || parsed.intent === ctx.awaitingChoice.intent)) {
    const stored = ctx.awaitingChoice;
    const mine = myBooked(user.id);
    const sel = selectAppointment(mine, stored.intent, parsed, msg, {}, stored.apptIds);
    if (sel.appt) {
      return proceedWithAppt(user, sel.appt, stored.intent,
        sel.targetDate || stored.targetDate, stored.time,
        { sameDay: stored.sameDay, differentTime: stored.differentTime }, mine);
    }
    const pool = sel.ambiguous && sel.ambiguous.length ? sel.ambiguous
      : mine.filter(a => stored.apptIds.includes(a.id));
    if (pool.length > 1) return choiceReply(user, stored.intent, pool, stored,
      sel.notFound ? `${sel.notFound} Which of these did you mean?`
                   : 'Which appointment did you mean?');
    if (pool.length === 1) return proceedWithAppt(user, pool[0], stored.intent,
      stored.targetDate, stored.time,
      { sameDay: stored.sameDay, differentTime: stored.differentTime }, mine);
  }

  // 3) Follow-up: choosing an alternative ("yes that one", "pehla wala", "2")
  if (ctx.pendingAlternatives && ctx.pendingAlternatives.length) {
    // A fresh request with its own doctor/day is not an alternative pick.
    const freshRequest = !!(parsed.intent && parsed.intent !== 'list') ||
      !!(parsed.doctor && parsed.date);
    let idx = null;
    const bareNum = lower.trim().match(/^([1-9])$/);
    if (bareNum) idx = Number(bareNum[1]) - 1;
    else if (!freshRequest && /\b(first|pehla)\b/.test(lower)) idx = 0;
    else if (!freshRequest && /\b(second|doosra|dusra)\b/.test(lower)) idx = 1;
    else if (!freshRequest && /\b(third|teesra|tisra)\b/.test(lower)) idx = 2;
    else if (!freshRequest && /\b(fourth|chautha)\b/.test(lower)) idx = 3;
    else if (!freshRequest && /\b(fifth|panchwa)\b/.test(lower)) idx = 4;
    else if (!freshRequest && /\b(yes|haan|han|ok|that one|yeh wala|ye wala|theek hai)\b/.test(lower)) idx = 0;
    if (!freshRequest && idx === null &&
        /\b(no|nahi|nahin|none|rehne do)\b/.test(lower)) {
      db.contexts[user.id] = {}; saveDb(db);
      return { reply: 'Okay — nothing has been booked or changed. Tell me another day or time whenever you are ready.',
               appointments: myBooked(user.id).map(apptView) };
    }
    if (idx !== null && ctx.pendingAlternatives[idx]) {
      const alt = ctx.pendingAlternatives[idx];
      const doctor = doctorById(alt.doctorId);
      const intent = ctx.altIntent || 'book';
      const apptId = ctx.altApptId;
      db.contexts[user.id] = {}; saveDb(db);
      return buildConfirmation(user, intent, doctor, alt.date, alt.time, apptId);
    }
  }

  // 4) Merge with partial context from an earlier follow-up question.
  const intent = parsed.intent || ctx.intent ||
    ((parsed.sameDay || parsed.differentTime) ? 'reschedule' : null);
  const doctor = parsed.doctor || (ctx.doctorId ? doctorById(ctx.doctorId) : null);
  const date = parsed.date || ctx.date || null;
  let time = parsed.time || ctx.time || null;
  if (!time && ctx.intent === 'book' && /^\d{1,2}(:\d{2})?$/.test(lower.trim())) {
    const [bh, bm] = lower.trim().split(':').map(Number);
    if (bh >= 1 && bh <= 23) time = toTime(bh*60 + (bm || 0));
  }

  if (!intent || intent === 'list') {
    const mine = myBooked(user.id);
    if (!mine.length) return { reply: `You have no upcoming appointments. You can say: "Book Dr Nadia on Friday at 11" or "Kal dentist se 4 baje appointment chahiye".`,
      appointments: [] };
    return { reply: 'Your appointments:\n' + mine.map(a => {
        const v = apptView(a); return `• ${v.doctorName} (${v.speciality}) — ${v.dateLabel} at ${v.timeLabel}`; }).join('\n'),
      appointments: mine.map(apptView) };
  }

  if (intent === 'cancel' || intent === 'reschedule') {
    const mine = myBooked(user.id);
    if (!mine.length) return { reply: 'You have no booked appointment to ' + intent + '. Would you like to book a new one?',
      appointments: [] };
    // Pick the appointment the patient actually named (day/doctor/date/
    // "dusri wali"); with several appointments and no identifier, ask.
    const sel = selectAppointment(mine, intent, parsed, msg, ctx, null);
    const flags = { sameDay: parsed.sameDay, differentTime: parsed.differentTime,
      hadAlternatives: !!(ctx.pendingAlternatives && ctx.pendingAlternatives.length) };
    if (sel.appt) return proceedWithAppt(user, sel.appt, intent,
      sel.targetDate, time, flags, mine);
    const pool = sel.ambiguous && sel.ambiguous.length ? sel.ambiguous : mine;
    const verb = intent === 'cancel' ? 'cancel' : 'reschedule';
    return choiceReply(user, intent, pool,
      { targetDate: sel.targetDate, time, sameDay: parsed.sameDay,
        differentTime: parsed.differentTime },
      sel.notFound ? `${sel.notFound} Which of these would you like to ${verb}?`
        : `You have ${pool.length} appointments. Which one would you like to ${verb}?`);
  }

  // intent === 'book'
  if (!doctor) { db.contexts[user.id] = { intent, date, time }; saveDb(db);
    return { reply: 'Which doctor would you like?\n• Dr Nadia Rehman — General Physician, Mon–Fri 10:00 AM–1:00 PM\n• Dr Kashif Mir — Dentist, Mon/Wed/Fri 3:00–6:00 PM\n• Dr Amna Farooq — Paediatrician, Tue/Thu 11:00 AM–2:00 PM',
      appointments: myBooked(user.id).map(apptView) }; }
  if (!date) { db.contexts[user.id] = { intent, doctorId: doctor.id, time }; saveDb(db);
    return { reply: `Which day with ${doctor.name}? Demo today is ${fullDate(CLINIC_TODAY)}. You can say "tomorrow", "parson" or "Friday".`,
      appointments: myBooked(user.id).map(apptView) }; }
  if (parsed.differentTime || time === 'DIFFERENT' || parsed.sameDay) {
    return sameDaySlotsReply(user, doctor, date, null, null, 'book', null,
      `Here are the available times on ${fullDate(date)}.`);
  }
  if (!time || time === 'SAME') {
    const dayCheck = validateSlot(doctor, date, doctor.start);
    if (!dayCheck.ok && dayCheck.code !== 'TAKEN')
      return alternativesReply(user, doctor, date, doctor.start, null, dayCheck.msg, 'book', null);
    db.contexts[user.id] = { intent, doctorId: doctor.id, date }; saveDb(db);
    const free = slotsFor(doctor, date).filter(t => !isTaken(doctor.id, date, t) &&
      !(date === CLINIC_TODAY && toMin(t) <= 9*60));
    return { reply: free.length
        ? `${doctor.name} is available on ${fullDate(date)} at: ${free.map(fmtTime).join(', ')}. Which time?`
        : `${doctor.name} has no free slots on ${fullDate(date)}. Try another day.`,
      appointments: myBooked(user.id).map(apptView) }; }
  db.contexts[user.id] = {}; saveDb(db);
  return buildConfirmation(user, 'book', doctor, date, time, null);
}

function handleChat(user, rawMessage) {
  const previousReply = (db.contexts[user.id] || {}).lastReply || null;
  let out = handleChatInner(user, rawMessage);
  // Never send the identical reply twice: advance the conversation instead.
  if (out.reply && previousReply && out.reply === previousReply) {
    const mine = myBooked(user.id);
    if (mine.length && !out.pendingAction && !out.alternatives &&
        !/1122|only help with your own/.test(out.reply)) {
      const appt = mine[0];
      out = sameDaySlotsReply(user, doctorById(appt.doctorId), appt.date, appt.time,
        appt.id, 'reschedule', appt.id,
        `Let me move this forward: your appointment is on ${fullDate(appt.date)} at ${fmtTime(appt.time)}. You can keep that day and pick a different time, or tell me another day.`);
    } else {
      out = { ...out, reply: out.reply +
        '\n\nTo move forward, you can give me a day (for example "Friday"), a time (for example "12:30"), or say "same day, different time".' };
    }
  }
  if (out.reply) {
    db.contexts[user.id] = { ...(db.contexts[user.id] || {}), lastReply: out.reply };
    saveDb(db);
  }
  return out;
}

function buildConfirmation(user, intent, doctor, date, time, apptId) {
  time = resolveDoctorTime(doctor, time);
  if (intent === 'book') {
    const own = myBooked(user.id).find(a => a.doctorId === doctor.id &&
      a.date === date && a.time === time);
    if (own) return { reply: `You already have that exact appointment: ${doctor.name} on ${fullDate(date)} at ${fmtTime(time)}. Nothing new was booked.`,
      appointments: myBooked(user.id).map(apptView) };
  }
  const check = validateSlot(doctor, date, time, apptId);
  if (!check.ok) {
    // Closed / doctor-off / taken / outside hours -> explain + nearest alternatives.
    return alternativesReply(user, doctor, date, time, apptId, check.msg, intent, apptId);
  }
  let old = null;
  if (apptId) { const a = db.appointments.find(x => x.id === apptId); const v = apptView(a);
    old = { date: a.date, time: a.time, dateLabel: v.dateLabel, timeLabel: v.timeLabel, doctorName: v.doctorName }; }
  const action = { type: intent, apptId: apptId || null, doctorId: doctor.id, old,
    new: { date, time, dateLabel: fullDate(date), timeLabel: fmtTime(time), doctorName: doctor.name } };
  const intro = intent === 'book'
    ? `I found a free slot with ${doctor.name} on ${fullDate(date)} at ${fmtTime(time)}.`
    : `I can move your appointment with ${doctor.name} to ${fullDate(date)} at ${fmtTime(time)}.`;
  return confirmationReply(user, action, intro);
}

function confirmAction(user, actionId, decision) {
  const p = db.pending[actionId];
  if (!p || p.userId !== user.id) return { error: 'This confirmation has expired. Please ask again.' };
  delete db.pending[actionId];
  if (db.contexts[user.id]) db.contexts[user.id] =
    { lastReply: db.contexts[user.id].lastReply };
  if (decision !== 'confirm') { saveDb(db);
    return { reply: 'Cancelled — nothing was changed.', appointments: myBooked(user.id).map(apptView) }; }
  const doctor = doctorById(p.doctorId);
  if (p.type === 'cancel') {
    const a = db.appointments.find(x => x.id === p.apptId && x.patientId === user.id);
    if (!a || a.status !== 'BOOKED') { saveDb(db); return { error: 'That appointment no longer exists.' }; }
    a.status = 'CANCELLED';
    logActivity('CANCELLED', user.name, `${user.name} cancelled ${doctor.name} on ${fullDate(a.date)} at ${fmtTime(a.time)}`);
    saveDb(db);
    return { reply: `✅ Done. Your appointment with ${doctor.name} on ${fullDate(a.date)} at ${fmtTime(a.time)} has been cancelled. That slot is now free.`,
             appointments: myBooked(user.id).map(apptView) };
  }
  // Re-validate at Confirm time: the slot may have been taken meanwhile.
  const check = validateSlot(doctor, p.new.date, p.new.time, p.apptId);
  if (!check.ok) { saveDb(db);
    return alternativesReply(user, doctor, p.new.date, p.new.time, p.apptId,
      check.msg + ' (checked again just now)', p.type, p.apptId); }
  if (p.type === 'book') {
    const a = { id: 'appt-' + (++db.counter), patientId: user.id, doctorId: doctor.id,
                date: p.new.date, time: p.new.time, status: 'BOOKED' };
    db.appointments.push(a);
    logActivity('BOOKED', user.name, `${user.name} booked ${doctor.name} on ${fullDate(a.date)} at ${fmtTime(a.time)}`);
    saveDb(db);
    return { reply: `✅ Booked! ${doctor.name} (${doctor.speciality}) on ${fullDate(a.date)} at ${fmtTime(a.time)}. See you at ShifaCare Family Clinic, Islamabad.`,
             appointments: myBooked(user.id).map(apptView) };
  }
  // reschedule
  const a = db.appointments.find(x => x.id === p.apptId && x.patientId === user.id);
  if (!a || a.status !== 'BOOKED') { saveDb(db); return { error: 'That appointment no longer exists.' }; }
  const oldLabel = `${fullDate(a.date)} at ${fmtTime(a.time)}`;
  a.date = p.new.date; a.time = p.new.time;
  logActivity('RESCHEDULED', user.name,
    `${user.name} moved ${doctor.name} from ${oldLabel} to ${fullDate(a.date)} at ${fmtTime(a.time)}`);
  saveDb(db);
  return { reply: `✅ Done! Your appointment with ${doctor.name} moved from ${oldLabel} to ${fullDate(a.date)} at ${fmtTime(a.time)}. The old slot is now free.`,
           appointments: myBooked(user.id).map(apptView) };
}

/* ---------------- HTTP API ---------------- */
function send(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(body);
}
function readBody(req) {
  return new Promise(resolve => { let s = '';
    req.on('data', c => s += c); req.on('end', () => { try { resolve(JSON.parse(s || '{}')); } catch { resolve({}); } }); });
}
const TOKEN_SECRET = process.env.TOKEN_SECRET || 'carebot-demo-secret-change-me';
function signToken(uid) {
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(uid).digest('hex').slice(0, 32);
  return uid + '.' + sig;
}
function authUser(req) {
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  let uid = db.sessions[token];
  if (!uid && token.includes('.')) { const [id] = token.split('.'); if (signToken(id) === token) uid = id; }
  return USERS.find(u => u.id === uid) || null;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function handler(req, res) {
  refreshDb();
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname === '/' || url.pathname === '/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(INDEX_HTML);
    }
    if (url.pathname === '/api/config') return send(res, 200, {
      clinic: 'ShifaCare Family Clinic, Islamabad', clinicToday: CLINIC_TODAY,
      clinicTodayLabel: fullDate(CLINIC_TODAY) + ', 9:00 AM', doctors: DOCTORS });
    if (url.pathname === '/api/login' && req.method === 'POST') {
      const { email, password } = await readBody(req);
      const user = USERS.find(u => u.email === String(email || '').trim().toLowerCase());
      if (!user || password !== DEMO_PASSWORD) return send(res, 401, { error: 'Invalid email or password.' });
      const token = signToken(user.id);
      db.sessions[token] = user.id; saveDb(db);
      return send(res, 200, { token, user: { id: user.id, name: user.name, email: user.email, role: user.role } });
    }
    const user = authUser(req);
    if (!user) return send(res, 401, { error: 'Please log in.' });
    if (url.pathname === '/api/logout' && req.method === 'POST') {
      delete db.sessions[(req.headers.authorization || '').replace('Bearer ', '')]; saveDb(db);
      return send(res, 200, { ok: true });
    }
    if (url.pathname === '/api/me') return send(res, 200,
      { user: { id: user.id, name: user.name, email: user.email, role: user.role },
        appointments: user.role === 'patient' ? myBooked(user.id).map(apptView) : [] });
    if (url.pathname === '/api/chat' && req.method === 'POST') {
      if (user.role !== 'patient') return send(res, 403, { error: 'Chat booking is for patients.' });
      const { message } = await readBody(req);
      await sleep(Number(process.env.CHAT_DELAY_MS ?? 900)); // descriptive loading meanwhile
      return send(res, 200, handleChat(user, message));
    }
    if (url.pathname === '/api/chat/confirm' && req.method === 'POST') {
      const { actionId, decision } = await readBody(req);
      await sleep(Number(process.env.CHAT_DELAY_MS ?? 500));
      const out = confirmAction(user, actionId, decision);
      return send(res, out.error ? 400 : 200, out);
    }
    if (url.pathname === '/api/reception/appointments') {
      if (user.role === 'patient') return send(res, 403, { error: 'Reception only.' });
      let list = db.appointments.filter(a => a.status === 'BOOKED');
      if (user.role === 'doctor') list = list.filter(a => a.doctorId === user.doctorId);
      const doc = url.searchParams.get('doctor'), date = url.searchParams.get('date');
      if (doc) list = list.filter(a => a.doctorId === doc);
      if (date) list = list.filter(a => a.date === date);
      list.sort((a,b) => (a.date+a.time).localeCompare(b.date+b.time));
      const activity = user.role === 'doctor'
        ? db.activity.filter(a => a.detail.includes(user.name)) : db.activity;
      return send(res, 200, { appointments: list.map(apptView), activity });
    }
    if (url.pathname === '/api/reception/reset' && req.method === 'POST') {
      if (user.role !== 'reception') return send(res, 403, { error: 'Reception only.' });
      const sessions = db.sessions;           // keep everyone logged in
      db = seedDb(); db.sessions = sessions;  // seed restored, chats/changes deleted
      logActivity('RESET', user.name, 'Demo data reset to seed (3 appointments)');
      saveDb(db);
      return send(res, 200, { ok: true, appointments: db.appointments.map(apptView) });
    }
    return send(res, 404, { error: 'Not found' });
  } catch (e) { console.error(e); return send(res, 500, { error: 'Server error' }); }
}

/* ---------------- Netlify Functions wrapper ----------------
 * Converts a Netlify (AWS Lambda-style) event into the mock req/res the
 * CareBot handler above expects, and converts the response back.
 * DB lives in /tmp on Netlify (only writable dir, ephemeral): seed is
 * created on first run and Reception > Reset demo data restores it.
 * Login tokens are signed, so they survive across function instances. */
const { EventEmitter } = require('events');
exports.handler = async (event) => {
  let p = event.path || '/';
  if (p.startsWith('/.netlify/functions/api')) p = p.slice('/.netlify/functions/api'.length) || '/';
  const qs = event.queryStringParameters
    ? '?' + new URLSearchParams(event.queryStringParameters).toString() : '';
  const req = new EventEmitter();
  req.method = event.httpMethod || 'GET';
  req.url = p + qs;
  req.headers = {};
  for (const [k, v] of Object.entries(event.headers || {})) req.headers[k.toLowerCase()] = v;
  let statusCode = 200, headers = {}, body = '';
  const res = {
    writeHead(code, h) { statusCode = code; headers = h || {}; },
    end(b) { body = b == null ? '' : String(b); },
  };
  const done = handler(req, res);
  const raw = event.body
    ? (event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body) : '';
  if (raw) req.emit('data', raw);
  req.emit('end');
  await done;
  return { statusCode, headers, body };
};
