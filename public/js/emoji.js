let currentCat="smileys";
const EMOJI_CATS=[
{id:"smileys",icon:"😀",name:"Smileys & people",data:`😀 smile happy
😄 laugh
😁 grin
😅 sweat nervous
😂 joy cry laugh
🤣 rofl
🙂 smile
😉 wink
😊 blush
😇 angel
🥰 adore
😍 love eyes
🤩 wow star
😘 kiss
😋 yum
😜 joke tongue
🤪 crazy
🤗 hug
 quiet shush
 think
😏 smirk
 eye roll
😌 calm
😔 sad
😴 sleep zzz
😷 sick mask
🤢 nauseated
🥵 hot
🥶 cold
🤯 mind blown
🥳 party celebrate
😎 cool
 nerd
😮 surprised
😳 shocked
🥺 please puppy
😢 cry sad
😭 sob loud
😱 scream shock
😞 disappointed
 angry rage
🤬 curse
😈 devil
💀 skull
 poop
🤡 clown
👻 ghost
 alien
🤖 robot`},
{id:"hands",icon:"👋",name:"Gestures & hands",data:`👍 like yes good
👎 no dislike
👌 ok perfect
✌️ peace victory
🤞 luck hope
🤟 love you
🤘 rock metal
🤙 call me
👈 left
👉 right
 up
👇 down
✋ stop hand
👋 wave hello bye
🤝 handshake deal
🙏 pray thanks please
💪 muscle strong
👏 clap applause
🙌 celebrate praise
👀 eyes look see`},
{id:"hearts",icon:"❤️",name:"Hearts & love",data:`❤️ red love heart
🧡 orange heart
💛 yellow heart
💚 green heart
💙 blue heart
💜 purple heart
🖤 black heart
🤍 white heart
💔 broken sad
💕 two hearts love
💞 revolving hearts
💓 beating heart
💖 sparkling heart
💘 cupid arrow
💝 heart gift
💋 kiss lips`},
{id:"nature",icon:"🌿",name:"Animals & nature",data:`🐶 dog puppy
🐱 cat kitten
🐰 rabbit bunny
🦊 fox
 bear
 panda
🐨 koala
🐯 tiger
🦁 lion
 cow
 pig
🐸 frog
🐵 monkey
 penguin
 chick
🦆 duck
🦉 owl
 horse
 unicorn magic
🐝 bee honey
🦋 butterfly
🐞 ladybug
🌸 blossom spring
🌹 rose love
🌻 sunflower
🌷 tulip
🌱 seedling grow
🌴 palm beach
🍀 clover luck
🍁 maple autumn
🌍 earth world
🌙 moon night
⭐ star
🌟 glowing star
✨ sparkles magic
⚡ lightning zap
🔥 fire hot
🌈 rainbow
☀️ sun sunny
⛅ cloud sun
☁️ cloud
❄️ snow cold
💧 water drop
🌊 wave ocean`},
{id:"food",icon:"🍔",name:"Food & drink",data:`🍎 apple fruit
🍊 orange fruit
🍋 lemon sour
🍌 banana
🍉 watermelon
🍇 grapes
🍓 strawberry
🍒 cherry
 peach
 pineapple
 mango
🥝 kiwi
🍅 tomato
🥑 avocado
 corn
️ pepper spicy
🍕 pizza
🍔 burger
 fries
 hotdog
🍿 popcorn
🧁 cupcake
🍰 cake dessert
🎂 birthday cake
🍭 lollipop candy
🍫 chocolate
🍩 donut
🍪 cookie
☕ coffee morning
🍵 tea
🥤 soda drink
🍺 beer
🍻 cheers beers
🥂 toast celebrate`},
{id:"objects",icon:"💡",name:"Activities & objects",data:`⚽ soccer football
🏀 basketball
🎾 tennis
 target goal
🎮 game controller
🎲 dice game
🎤 microphone sing
🎧 headphone music
🎵 music note
🎶 music notes
🎸 guitar
🏆 trophy win champion
🥇 gold medal
🥈 silver medal
🥉 bronze medal
🎭 theater art
🎨 paint palette
🎬 movie film
📷 camera photo
📞 phone
📱 phone mobile
💻 laptop computer
💡 bulb idea
💰 money bag rich
💵 dollar cash
💎 gem diamond
🔧 wrench tool
🔨 hammer tool
⚙️ gear settings
🔒 lock secure
🔑 key
🎁 gift present
🎈 balloon party
🎉 tada celebrate
🎊 confetti
📌 pin
 paperclip
️ pencil write
📝 memo note
📚 books study
🔍 search find`},
{id:"transport",icon:"🚗",name:"Travel & transport",data:`
🚗 car drive
🚕 taxi
🚙 suv
🚌 bus
🚎 trolleybus
🏎️ race car fast
🚓 police car
🚑 ambulance
🚒 fire truck
🚐 van
🚚 truck delivery
🚛 lorry
🚜 tractor
🛵 scooter moped
🏍️ motorcycle bike
🚲 bicycle
🛴 kick scooter
🚏 bus stop
⛽ fuel petrol
🚨 siren alert
🚥 traffic light
🚦 vertical light
🗺️ map
🧭 compass
🏁 checkered flag finish
🚂 train locomotive
🚆 train
🚇 metro subway
🚉 station
🚊 tram
️ airplane flight
🛫 departure
🛬 arrival
 rocket launch
 flying saucer
🚁 helicopter
⛵ sailboat
🚤 speedboat
🛥️ motor boat
🚢 ship
⚓ anchor`},
{id:"symbols",icon:"✅",name:"Symbols & flags",data:`
✅ check yes done
❌ cross no
⭕ circle
❗ exclamation important
❓ question help
💯 hundred perfect
💤 zzz sleep
💢 anger
 boom bang
💦 sweat drops
💨 dash wind fast
⏰ alarm clock
⌛ hourglass wait
📢 loudspeaker
📣 megaphone
🔔 bell notification
🔕 bell mute
♻️ recycle
⚠️ warning caution
🚫 ban no entry
🆓 free
 new
 ok
➕ plus add
➖ minus
✖️ multiply
➗ divide
💲 dollar currency
🇨🇳 china
🇺🇸 usa america
🇯 japan
🇰 korea
🇬🇧 uk britain
🇫🇷 france
🇩🇪 germany
🇮 italy
🇪🇸 spain
🇧 brazil
🇮 india
🇦 australia
🇨🇦 canada
🇾 malaysia
🇬 singapore
🇭 thailand
🇳 vietnam
🇮🇩 indonesia
🇵🇭 philippines`}
];

const EMOJIS=EMOJI_CATS.map(c=>({...c,list:c.data.trim().split("\n").map(l=>{l=l.trim();const i=l.indexOf(" ");return i===-1?{e:l,k:""}:{e:l.slice(0,i),k:l.slice(i+1).toLowerCase()}}).filter(x=>x.e&&!/^[a-z0-9_-]+$/i.test(x.e))}));

const RECENT_MAX=7*24*60*60*1000; // 7 天
function getRecent(){
  let r;try{r=JSON.parse(localStorage.getItem("emojiRecent")||"[]")}catch(e){r=[]}
  const now=Date.now();
  return r.map(x=>typeof x==="string"?{e:x,t:now}:x)      // 兼容旧格式
          .filter(x=>x&&x.e&&now-x.t<=RECENT_MAX)          // 过滤 7 天没用的
          .map(x=>x.e);
}
function addRecent(e){
  let r;try{r=JSON.parse(localStorage.getItem("emojiRecent")||"[]")}catch(err){r=[]}
  const now=Date.now();
  r=r.map(x=>typeof x==="string"?{e:x,t:now}:x)
     .filter(x=>x&&x.e&&x.e!==e&&now-x.t<=RECENT_MAX);
  r.unshift({e:e,t:now});                                  // 记录本次使用时间
  localStorage.setItem("emojiRecent",JSON.stringify(r.slice(0,16)));
}

function toggleEmoji(ev){
  if(ev)ev.stopPropagation();
  const p=document.getElementById("emojiPicker");
  if(!p)return;
  p.classList.toggle("open");
  if(p.classList.contains("open")){renderAll();positionPicker();}
}
function positionPicker(){
  const p=document.getElementById("emojiPicker"),btn=document.getElementById("emojiBtn");
  if(!p||!btn)return;
  const r=btn.getBoundingClientRect();
  const pw=p.offsetWidth||340, ph=p.offsetHeight||330;
  let left, top;
  if(window.innerHeight-r.bottom >= ph+8){
    // 下面放得下 → 往下开，右对齐按钮
    top=r.bottom+6;
    left=r.right-pw;
  }else{
    // 下面放不下 → 往上开，并且整体挪到按钮左边 🌟 按钮保持可见
    top=Math.max(8, r.top-ph-6);
    left=r.left-pw-6;
  }
  if(left<8)left=8;
  if(left+pw>window.innerWidth-8)left=window.innerWidth-pw-8;
  p.style.position="fixed";p.style.right="auto";p.style.left=left+"px";p.style.top=top+"px";
}

function renderAll(){
  const s=document.getElementById("emojiSearch");
  const q=s?(s.value||"").trim().toLowerCase():"";
  const grid=document.getElementById("emojiGrid");
  if(!grid)return;
  grid.style.position="relative";
  let h="";
  if(q){
    const hits=EMOJIS.flatMap(c=>c.list).filter(x=>x.k.includes(q)||x.e===q);
    h=hits.length?hits.map(x=>`<button title='${x.k}' onclick="insertEmoji('${x.e}')">${x.e}</button>`).join(""):"<div class='emoji-sec'>No results</div>";
  }else{
    const recent=getRecent();
    if(recent.length)h+="<div class='emoji-sec' id='sec-recent'>Recently used</div>"+recent.map(e=>`<button onclick="insertEmoji('${e}')">${e}</button>`).join("");
    for(const c of EMOJIS)h+=`<div class='emoji-sec' id='sec-${c.id}'>${c.name}</div>`+c.list.map(x=>`<button title='${x.k}' onclick="insertEmoji('${x.e}')">${x.e}</button>`).join("");
  }
  grid.innerHTML=h;
  grid.scrollTop=0;
  renderCats();
}

function renderCats(){
  const el=document.getElementById("emojiCats");
  if(!el)return;
  el.innerHTML=EMOJI_CATS.map(c=>`<button title='${c.name}' onclick="goCat('${c.id}')">${c.icon}</button>`).join("");
}

function goCat(id){
  const grid=document.getElementById("emojiGrid");
  const sec=document.getElementById("sec-"+id);
  if(grid&&sec)grid.scrollTo({top:Math.max(0,sec.offsetTop-4),behavior:"smooth"});
}

function insertEmoji(e){
    const ed=document.getElementById("editor");
    if(!ed)return;
    ed.focus();
    document.execCommand("insertText",false,e);
    addRecent(e);
    renderAll();
    const p=document.getElementById("emojiPicker");
    if(p){
      p.classList.add("open");
      positionPicker();
    }
}

// 🌟 防空守卫：没有表情按钮的页面（如 history）加载时不会报错崩溃
const _es = document.getElementById("emojiSearch");
if (_es) _es.addEventListener("input", renderAll);

document.addEventListener("click", e => {
  const p = document.getElementById("emojiPicker");
  const b = document.getElementById("emojiBtn");
  if (p && p.classList.contains("open") && !p.contains(e.target) && e.target !== b) p.classList.remove("open");
});

window.addEventListener("resize", () => {
  const p = document.getElementById("emojiPicker");
  if (p && p.classList.contains("open")) positionPicker();
});

window.addEventListener("scroll", () => {
  const p = document.getElementById("emojiPicker");
  if (p && p.classList.contains("open")) positionPicker();
}, true);