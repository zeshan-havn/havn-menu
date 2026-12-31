// Deliberately independent of the weekly menu application, routing, OS,
// accounts and drafts. Only the illustrated example uses this fixed fixture.
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
const sample = {
  city: 'Harbor Point',
  deliveryLabel: 'This Sunday',
  minimumMeals: 4,
  meals: [
    {name:'Lemon herb chicken',unitCents:2500,pictureSlot:'chicken'},
    {name:'Steak and rice',unitCents:2500,pictureSlot:'beef'},
    {name:'Roasted vegetable bowl',unitCents:2500,pictureSlot:'vegetarian'},
    {name:'Tomato basil pasta',unitCents:2500,pictureSlot:'pasta'},
    {name:'Honey garlic chicken',unitCents:2500,pictureSlot:'chicken'},
  ],
  feeCents:0,
}
// Keep the example photos stable across regular weekly publications.
const album='/assets/releases/sha256-06cbaffc7906f933354ba77c191da17481d8535f365ab077a49fc979f4c637b8/'
function scrub() {
  function clean() {
    try { history.replaceState(null, '', location.pathname) }
    catch { location.replace('/review/') }
  }
  clean()
  window.addEventListener('hashchange',clean)
}
function exercise(example) {
  const by=id=>document.getElementById(id)
  const qty=example.meals.map(()=>0)
  const money=cents=>'$'+(cents/100).toFixed(cents%100 ? 2 : 0)
  const count=()=>qty.reduce((sum,n)=>sum+n,0)
  const totals=()=>{
    const n=count()
    const subtotal=example.meals.reduce((sum,item,index)=>sum+item.unitCents*qty[index],0)
    const total=100+Math.max(0,n-7)*1250+example.feeCents
    return {subtotal,total,n}
  }
  function display() {
    const {n,total}=totals()
    const needed=example.minimumMeals-n
    const ready=needed<=0
    by('count').textContent=n+' '+(n===1?'meal':'meals')
    by('amount').textContent=ready?money(total)+' example total':'Add '+needed+' more'
    by('review').disabled=!ready
    by('bar').classList.toggle('m-bar-ready',ready)
  }
  document.querySelectorAll('.m-card').forEach((card,index)=>{
    const add=card.querySelector('.m-add')
    const counter=card.querySelector('.m-counter')
    const less=counter.querySelector('.m-dec')
    const more=counter.querySelector('.m-inc')
    const update=(delta)=>{
      const next=qty[index]+delta
      if(next<0 || next>50)return
      qty[index]=next
      const added=next>0
      card.classList.toggle('m-picked',added)
      add.hidden=added
      counter.hidden=!added
      more.disabled=next===50
      counter.querySelector('.m-qty').textContent=next
      if(!added)add.focus({preventScroll:true})
      else if(next===50)less.focus({preventScroll:true})
      else if(delta>0 && next===1)more.focus({preventScroll:true})
      display()
    }
    add.onclick=()=>update(1)
    less.onclick=()=>update(-1)
    more.onclick=()=>update(1)
  })
  function step(name) {
    if(name==='preview' && count()<example.minimumMeals)name='pick'
    for(const id of ['pick','preview','finished'])by(id).hidden=id!==name
    by('bar').hidden=name!=='pick'
    if(name==='preview') {
      const {subtotal,total,n}=totals()
      const lines=example.meals.flatMap((item,i)=>qty[i]?[qty[i]+' '+item.name]:[])
      by('body').textContent="Hi Chef, here's my example order.\n\n"+lines.join('\n')+'\n\n'+example.deliveryLabel+' · '+example.city
      by('items').textContent=n+' meals'
      by('subtotal').textContent=money(subtotal)
      by('saving').textContent='−'+money(subtotal-total)
      by('total').textContent=money(total)
    }
    window.scrollTo(0,0)
    by(name+'-title').focus({preventScroll:true})
  }
  by('review').onclick=()=>step('preview')
  by('edit').onclick=()=>step('pick')
  by('finish').onclick=()=>step('finished')
  by('again').onclick=()=>step('pick')
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape' && by('pick').hidden)step('pick')
  })
  display()
}
const script=(fn,args='')=>'('+String(fn)+')('+args+')'
const hash=text=>"'sha256-"+createHash('sha256').update(text).digest('base64')+"'"
export function storeReview() {
  const early=script(scrub)
  const app=script(exercise,JSON.stringify(sample))
  const policy="default-src 'none'; connect-src 'none'; img-src 'self' data:; font-src 'self'; style-src 'self' 'unsafe-inline'; base-uri 'none'; form-action 'none'; script-src "+hash(early)+' '+hash(app)
  const cards=sample.meals.map((meal,i)=>{
    const picture=album+meal.pictureSlot+'.jpg'
    if(!existsSync(new URL('../..'+picture,import.meta.url))) throw new Error('Example photo missing')
    return `<article class="m-card">
      <img class="m-card-img" src="${picture}" loading="${i<2?'eager':'lazy'}" width="300" height="255" decoding="async" alt="">
      <h3 class="m-card-name">${meal.name}</h3>
      <p class="m-card-macros">$25 regular price</p>
      <div class="m-stepper">
        <button class="m-add" aria-label="Add ${meal.name}">Add <i aria-hidden="true">+</i></button>
        <div class="m-counter" hidden>
          <button class="m-dec" aria-label="Remove one ${meal.name}">−</button>
          <b class="m-qty" aria-live="polite">0</b>
          <button class="m-inc" aria-label="Add one ${meal.name}">+</button>
        </div>
      </div>
    </article>`
  }).join('')
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<script>${early}</script>
<meta name="robots" content="noindex,nofollow">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Example menu · Havn Club</title>
<link rel="icon" href="data:,">
<link rel="stylesheet" href="/assets/fonts/store-review.css" referrerpolicy="no-referrer">
<link rel="stylesheet" href="/style.css">
<link rel="stylesheet" href="/menu.css">
<style>
[hidden] {display:none!important}
html {scroll-padding-block:72px 106px}
body {color:var(--charcoal);min-height:100dvh}
.topbar {color:var(--cream)}
.badge {margin-left:auto;font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:var(--brass);font-weight:700}
.m-head {padding:82px 22px 25px}
.m-head-title {font-size:clamp(44px,12vw,56px)}
.m-head p {font-size:14px;line-height:1.53;margin-top:14px}
.m-head .area {color:var(--brass);margin:0 0 12px;font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase}
#m-menu {padding:24px 18px 0}
.m-grid {grid-template-columns:repeat(2,minmax(0,1fr))}
.m-card {min-width:0}
.m-card-img {height:auto}
.m-card-name {margin-top:10px;font-size:19px;line-height:1.08}
.m-card-macros {font-size:12px;margin-top:4px}
.m-add,.m-counter button {min-height:44px}
.m-bar-total {font-size:12px}
.m-bar-review:disabled {opacity:.74;cursor:default}
.m-bar {bottom:max(16px,env(safe-area-inset-bottom))}
.back {padding:18px 20px 112px;text-align:center;font-size:13px;line-height:1.5;color:var(--ink-soft)}
.back a,.return,.adjust {display:inline-flex;align-items:center;justify-content:center;min-height:46px;color:inherit;text-decoration:underline;text-underline-offset:4px;font-weight:600}
.m-compose {margin-top:20px}
.m-receipt {margin-top:16px}
.m-send {width:100%;font-family:inherit;padding:10px 18px}
.m-head .quiet {font-size:13px;color:var(--cream-dim)}
.adjust,.return {width:100%;margin-top:5px;font-size:14px}
button:focus-visible,a:focus-visible {outline:3px solid var(--brass-2);outline-offset:3px}
.m-counter button:focus-visible {outline-offset:-3px;border-radius:10px}
h1:focus {outline:none}
@media(max-height:720px){
  .m-head {padding:70px 18px 16px}
  .m-head-title {font-size:clamp(32px,10vw,42px)}
  .m-head-title br {display:none}
  .m-head .area {margin-bottom:8px}
  .m-head p {margin-top:9px}
  #m-menu {padding-top:16px}
  .m-grid {padding-top:10px}
  .m-compose {margin-top:14px;padding:10px}
  .m-compose-bubble {font-size:13px;line-height:1.38}
  .m-receipt li {padding-block:6px}
}
noscript {display:block;padding:90px 20px 0}
</style>
</head>
<body class="menu-page">
<div id="root">
<header class="topbar solid"><span class="topbar-mark">H</span><span class="topbar-name">Havn Club</span><span class="badge">Example only</span></header>
<noscript>Enable JavaScript to try this example. Nothing will be ordered.</noscript>
<main>
<section id="pick">
  <div class="m-head">
    <p class="area">${sample.city} · ${sample.deliveryLabel}</p>
    <h1 id="pick-title" tabindex="-1" class="m-head-title">Choose your <br><em>meals</em></h1>
    <p>Try Partner pricing. Four to seven meals cost $1 total. Each extra meal is $12.50.</p>
    <p class="quiet">Preview only. No texts, orders or charges.</p>
  </div>
  <div id="m-menu">
    <h2 class="m-sec-label">Example menu</h2>
    <div class="m-grid">${cards}</div>
  </div>
  <div class="back"><a href="https://havnclub.com/app">Return to Havn Club</a><p>Close this page to go back to Havn Club.</p></div>
</section>
<section class="m-head" id="preview" hidden>
  <p class="area">${sample.city} · Partner</p>
  <h1 id="preview-title" tabindex="-1" class="m-head-title">Preview your <br><em>text</em></h1>
  <div class="m-compose"><div class="m-compose-to">To <b>Havn Club</b></div><div class="m-compose-bubble" id="body"></div></div>
  <ul class="m-receipt">
    <li><span id="items"></span><i></i><span id="subtotal"></span></li>
    <li class="m-r-offer"><span>Creator price</span><i></i><span id="saving"></span></li>
    <li class="m-r-total"><span>Example total</span><i></i><span id="total"></span></li>
  </ul>
  <p class="quiet">This preview stays on this page. Nothing will be sent or charged.</p>
  <button class="m-send" id="finish">Finish preview</button>
  <button class="adjust" id="edit">Edit meals</button>
</section>
<section class="m-head" id="finished" hidden>
  <p class="area">${sample.city} · Partner</p>
  <h1 id="finished-title" tabindex="-1" class="m-head-title">Preview <br><em>complete</em></h1>
  <p>No text was sent. No order was placed or payment taken.</p>
  <a class="m-send" href="https://havnclub.com/app">Return to Havn Club</a>
  <p class="quiet">Close this page to go back to Havn Club.</p>
  <button class="adjust" id="again">Back to example menu</button>
</section>
</main>
<div class="m-bar" id="bar">
  <div class="m-bar-live-row">
    <div class="m-bar-info" role="status"><span class="m-bar-count" id="count">0 meals</span><span class="m-bar-total" id="amount">Add ${sample.minimumMeals} more</span></div>
    <button class="m-bar-review" id="review" disabled>Review meals</button>
  </div>
</div>
</div>
<script>${app}</script>
</body>
</html>\n`
}
