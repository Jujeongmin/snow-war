// Words on screen for Real Santa Hunt, in Korean, English and Japanese. The language comes from ?lang=ko|en|ja,
// else the browser's languages, else English. <html lang> is set from it so CSS can pick the right line breaking
// (Korean keeps words whole, Japanese breaks by phrase, English by word). Keys in key() are shown as key caps;
// particles that follow a key (Korean 를/로, Japanese で/を) live in the sentence, never glued on in code.
export type Lang = 'ko' | 'en' | 'ja';
export type MissionKey = 'list' | 'wrap' | 'stocking' | 'chimney' | 'sleigh' | 'reindeer' | 'tree';

function pick(): Lang {
  const q = new URLSearchParams(location.search).get('lang') ?? (() => { try { return localStorage.getItem('hunt-lang'); } catch { return null; } })();
  if (q === 'ko' || q === 'en' || q === 'ja') return q;
  for (const l of navigator.languages ?? [navigator.language]) {
    const p = l.slice(0, 2).toLowerCase();
    if (p === 'ko' || p === 'en' || p === 'ja') return p;
  }
  return 'en';
}
/** live bindings: setLang() changes them in place, so every module reading them sees the new language at once */
export let LANG: Lang = pick();
/** the game's hand-lettered faces (self-hosted, /fonts/game.css): crayon Gaegu for Korean, Chewy for English, Yusei Magic
 *  for Japanese. The page's language goes first (English letters in a Korean line stay in the Korean face); the system
 *  faces only catch what none of them has */
const FACE: Record<Lang, string> = { ko: '"Gaegu"', en: '"Chewy"', ja: '"Yusei Magic"' };
const SYS = '"Malgun Gothic", "Apple SD Gothic Neo", "Hiragino Sans", "Yu Gothic UI", Meiryo, system-ui, sans-serif';
const faces = (m: Record<Lang, string>) => [m[LANG], ...Object.values(m).filter((f) => f !== m[LANG]), SYS].join(', ');
export let FONT = faces(FACE);
/** the reading face for sentences (the coach tag, the end card's line): rounder and heavier, easy to read small, still
 *  soft (fonts/read.css). The crayon faces above stay for titles, numbers and buttons */
const READ: Record<Lang, string> = { ko: '"Jua"', en: '"Fredoka"', ja: '"Kiwi Maru"' };
export let FONT_READ = faces(READ);

type K = (k: string) => string;
interface Words {
  title: string;
  mission: Record<MissionKey, string>;
  loud: [string, string, string];
  hud: (min: number, sec: string, meter: number) => string;
  btn: { jump: string; act: string; again: string };
  /** the kid's speech bubble as it blows the freeze whistle */
  whistleSay: string; missed: string; found: string; wasBot: string;
  /** the big line in the middle: the last kid */
  alert: { last: string; lastMe: string; lastOther: string };
  doing: (name: string, loud: string) => string;
  star: string;
  meterFull: (act: string) => string;
  /** the task list's title, and its last line once every task is done */
  tasks: string; starTask: string;
  near: (act: string, name: string) => string;
  meta: (loud: string, pts: number) => string;
  act: (touch: boolean, key: K) => string;
  tip: { freeze: string; goal: string; move: (touch: boolean, key: K) => string; find: string; loud: string; kid: string; run: (touch: boolean, key: K) => string; jump: (touch: boolean, key: K) => string };
  /** the end card: [banner title, line under the picture] */
  end: { win: [string, string]; caught: (sec: number) => [string, string]; timeout: [string, string]; out: [string, string] };
  click: string;
  /** the mission window's close button, read aloud only */
  close: string;
  /** the settings card: title, language, music, sound effects, done; the gear's spoken name */
  set: { title: string; lang: string; music: string; sfx: string; done: string; open: string; sens: string; keys: string; quit: string };
  /** the controls card (settings, and the lobby's button): [key, what it does] rows, one list for a keyboard, one for a phone */
  keys: { title: string; pc: [string, string][]; touch: [string, string][] };
  /** the first card: play alone (with AI kids) or with people online */
  menu: { play: string; playSub: string; friend: string; friendSub: string; make: string; join: string; codeHint: string; back: string; noRoom: string; offline: string };
  /** waiting for people: how many are here, seconds to the start */
  lobby: { title: string; count: (n: number) => string; sec: (s: number) => string; leave: string; now: string; alone: string; friendTitle: string; code: (c: string) => string; tell: string; waitHost: string; start: string };
  /** chat with the people in the room: the box's placeholder, the button, the tag on a message from someone who is out */
  chat: { ph: string; btn: string; send: string; out: string };
  /** the lobby everyone walks in: its buttons, my name, the wave, the weekly board, the end card's way back */
  /** the loading screen: what is being made now, and tips that turn over while it loads */
  boot: { santas: string; kids: string; light: string; gifts: string; pics: string; ready: string; tips: string[] };
  hub: { start: string; friend: string; solo: string; rank: string; wave: string; follow: string; here: (n: number) => string; name: string; defName: string; rename: string;
    rankTitle: string; rankSub: string; rankEmpty: string; rankOff: string; wins: (n: number) => string; close: string; lobby: string };
  /** the role card at the start of an online round: [title, line] */
  role: { santa: [string, string]; santaTeam: (n: number) => string; kid: [string, string] };
  /** a kid's buttons, its panel and its first tips */
  kid: { throw: string; whistle: string; balls: string; ready: string; wait: (s: number) => string; pile: string; stunned: string;
    tipGoal: string; tipThrow: (touch: boolean, key: K) => string; tipWhistle: (touch: boolean, key: K) => string };
  /** a caught santa in the snowman jail, and a teammate who can free them */
  jail: { in: string; free: (act: string) => string; freeing: string };
  /** the end card seen by a kid, and the one when every santa left */
  endKid: { win: [string, string]; caught: (sec: number) => [string, string]; timeout: [string, string]; out: [string, string] }; fled: [string, string];
  /** over the real santas when the round ends, and over a fellow santa during it */
  reveal: string; mate: string;
  /** the head count at the top centre: real santas still free (and how many are caught) and kids */
  count: { santa: (n: number, caught: number) => string; kid: (n: number) => string };
  /** the kid's skill bar: names, what each does, and the states (out of snowballs, dazed) */
  sk: { throw: string; throwDesc: string; whistle: string; whistleDesc: string; refill: string; stun: (s: number) => string };
  /** the santa's urge to dance: the button, the gauge's label, the hint by it, the line when it can't be held in */
  dance: { btn: string; bar: string; hint: (touch: boolean, key: K) => string; forced: string; tip: string };
  /** the mouse lock hint (desktop): K is a key cap */
  lockOn: (k: K) => string; lockOff: (k: K) => string;
}

const ko: Words = {
  title: 'Too Many Santas: 진짜 산타를 찾아라',
  mission: { list: '착한 아이 명단 확인', wrap: '선물 포장', stocking: '양말 채우기', chimney: '굴뚝 점검', sleigh: '썰매 정비', reindeer: '순록 돌보기', tree: '트리 장식' },
  loud: ['작음', '중간', '큼'],
  hud: (m, s, g) => `남은 시간 ${m}:${s}\n선물 게이지 ${g}/100`,
  btn: { jump: '점프', act: '임무', again: '다시' },
  dance: { btn: '춤', bar: '춤 참기', hint: (t, k) => t ? '꼬마가 안 볼 때 <b>춤</b>' : `꼬마가 안 볼 때 ${k('G')} 춤`, forced: '못 참겠다! 춤이 터졌어요', tip: '<b>춤 게이지</b>가 차면 저절로 춤이 터져요. 꼬마가 안 볼 때 몰래 춰서 비워요.' },
  whistleSay: '얼음!', missed: '빗나갔다!', found: '찾았다!', wasBot: '앗, 봇이었네…',
  alert: { last: '마지막 꼬마!', lastMe: '눈덩이 +1개. 혼자 남았어요', lastOther: '꼬마가 한 명 남았어요' },
  doing: (n, l) => `<b>${n}</b> 하는 중… 소리 ${l}`,
  star: '별을 다는 중… 끝까지 버텨요!',
  tasks: '할 일', starTask: '광장 트리에 별 달기',
  meterFull: (a) => `선물 게이지 가득! <b>광장 트리</b>에서 ${a} 눌러 별을 달아요.`,
  near: (a, n) => `${a} 눌러 <b>${n}</b>`,
  meta: (l, p) => `소리 ${l} · +${p}`,
  act: (t, k) => t ? '<b class="tk">임무</b> 버튼을' : `${k('E')}를`,
  tip: {
    freeze: '얼음! 땡 소리가 날 때까지 가만히 있어요.',
    goal: '나는 <b>진짜 산타</b>! 봇 산타들 틈에 섞여서 선물 임무를 하세요. 꼬마에게 들키면 끝이에요.',
    move: (t, k) => t ? '화면 왼쪽을 끌어서 걸어요. 오른쪽을 끌면 둘러봐요.' : `${k('W')}${k('A')}${k('S')}${k('D')}로 걸어요. 마우스를 끌어서 둘러봐요. ${k('Tab')}을 누르면 마우스가 잠겨요.`,
    find: '땅에 빛나는 <b>노란 고리</b>가 임무 자리예요. 다른 산타들처럼 천천히 가 보세요.',
    loud: '임무마다 소리가 나요. <b>큰 소리</b>는 멀리 들리니 봇 산타가 많은 곳에서 하세요.',
    kid: '<b>꼬마</b>가 가까이 있어요! 임무 소리와 뛰는 소리는 꼬마에게 들려요. 지나갈 때까지 뛰지 말고 <b>걷기만</b> 해요.',
    run: (t, k) => (t ? '스틱을 끝까지 밀면 뛰어요.' : `${k('Shift')}를 누르면 뛰어요.`) + ' 빠르지만 <b>봇은 뛰지 않아서</b> 눈에 띄어요.',
    jump: (t, k) => (t ? '<b class="tk">점프</b> 버튼으로' : `${k('Space')}로`) + ' 점프해서 지붕 위 굴뚝 임무도 할 수 있어요.',
  },
  end: { win: ['산타 승리!', '별을 달았어요. 아무도 진짜 산타를 몰랐어요.'], caught: (s) => ['꼬마 승리!', `${s}초 만에 진짜 산타가 들켰어요.`], timeout: ['꼬마 승리!', '시간이 다 됐어요. 선물을 다 못 돌렸어요.'], out: ['산타 승리!', '꼬마들이 눈덩이를 다 써 버렸어요.'] },
  click: '클릭',
  close: '닫기',
  set: { title: '설정', lang: '언어', music: '음악', sfx: '효과음', done: '확인', open: '설정 열기', sens: '마우스 감도', keys: '조작법', quit: '로비로 나가기' },
  keys: { title: '조작법',
    pc: [['W A S D', '걷기'], ['Shift', '달리기'], ['Space', '점프'], ['마우스', '둘러보기 (드래그, 또는 Tab으로 잠그고)'], ['Tab', '마우스 잠그기 / 풀기'], ['Enter', '채팅'], ['F', '로비에서 손 흔들기'],
      ['E', '산타: 가까운 선물 일 하기'], ['G', '산타: 몰래 춤추기 (춤 게이지 비우기)'], ['클릭 / F', '꼬마: 조준점으로 눈덩이 던지기'], ['Q', '꼬마: 호루라기 (모두 얼음)'], ['R', '끝난 뒤 다시 하기'], ['Esc', '창 닫기']],
    touch: [['왼쪽 끌기', '걷기 (끝까지 밀면 달리기)'], ['오른쪽 끌기', '둘러보기'], ['점프', '점프'], ['손 흔들기', '로비에서 인사'], ['큰 버튼', '산타: 선물 일 / 꼬마: 눈덩이'], ['춤', '산타: 몰래 춤추기'], ['호루라기', '꼬마: 모두 얼음'], ['채팅', '채팅 열기']] },
  menu: { play: '시작하기', playSub: '마을을 돌아다니며 같이 할 사람을 기다려요', friend: '친구랑 하기', friendSub: '방 코드로 친구와 같이 해요', make: '방 만들기', join: '들어가기', codeHint: '코드 4자리', back: '뒤로', noRoom: '그 코드의 방을 찾을 수 없어요.', offline: '지금은 연결할 수 없어요. 잠시 뒤에 다시 해 주세요.' },
  lobby: { title: '같이 할 사람 찾는 중', count: (n) => `${n}명`, sec: (s) => `${s}초`, leave: '나가기', now: '지금 시작', alone: '아무도 안 오면 혼자 시작해요', friendTitle: '친구 방', code: (c) => `코드 ${c}`, tell: '친구에게 코드를 알려 주세요', waitHost: '방장이 시작하면 시작해요', start: '시작' },
  chat: { ph: '할 말을 쓰세요', btn: '채팅', send: '보내기', out: '탈락' },
  boot: { santas: '산타 꿰매는 중', kids: '꼬마들 깨우는 중', light: '마을에 불 켜는 중', gifts: '선물 포장하는 중', pics: '거의 다 됐어요', ready: '준비 완료!',
    tips: ['똑같은 산타들 중 <b>진짜 산타</b>는 사람이 움직여요. 봇처럼 천천히 걸어야 안 들켜요.', '꼬마가 <b>호루라기</b>를 불면 모두 멈춰야 해요. 움직이면 눈 밟는 소리가 나요.', '선물 일을 다 해서 <b>트리에 별</b>을 달면 산타 승리!', '꼬마는 <b>3초마다</b> 눈덩이를 던져요. 봇을 맞히면 5초 동안 멍해져요.', '설정(톱니바퀴)에서 <b>조작법</b>과 마우스 감도를 볼 수 있어요.'] },
  hub: { start: '시작하기', friend: '친구랑 하기', solo: '혼자 하기', rank: '랭킹', wave: '손 흔들기', follow: '제작자 팔로우', here: (n) => `로비에 ${n}명`, name: '내 이름', defName: '산타', rename: '이름 바꾸기',
    rankTitle: '이번 주 랭킹', rankSub: '산타로든 꼬마로든 이긴 판 수', rankEmpty: '아직 아무도 없어요. 첫 승리를 노려 봐요!', rankOff: '서버에 연결할 수 없어요', wins: (n) => `${n}승`, close: '닫기', lobby: '로비' },
  role: { santa: ['당신은 진짜 산타!', '봇 산타들 사이에 숨어 선물 임무를 해요. 꼬마들에게 들키면 안 돼요.'], santaTeam: (n) => `진짜 산타는 ${n}명. 동료 머리 위에 표시가 보여요.`, kid: ['당신은 꼬마!', '산타들 속에 진짜 산타가 숨어 있어요. 소리를 듣고 찾아 눈덩이를 던져요.'] },
  kid: { throw: '던지기', whistle: '호루라기', balls: '눈덩이', ready: '호루라기 준비', wait: (s) => `호루라기 ${s}초`, pile: '<b>탈락!</b> 자유 시점으로 지켜봐요. 금색 표시가 진짜 산타예요. 스페이스 위, C 아래', stunned: '봇을 맞혔어요! 잠깐 멍해요',
    tipGoal: '수상한 소리를 내는 산타를 찾아요. 진짜 산타를 맞히면 이겨요.',
    tipThrow: (t, k) => t ? '화면 가운데 <b>조준점</b>을 산타에 맞추고 <b>던지기</b>. 눈덩이가 날아가는 동안 산타도 움직이니 가는 쪽 앞을 겨눠요.' : `화면 가운데 <b>조준점</b>을 산타에 맞추고 ${k('클릭')}이나 ${k('F')}. 날아가는 동안 산타도 움직이니 가는 쪽 앞을 겨눠요.`,
    tipWhistle: (t, k) => t ? '<b>호루라기</b>를 불면 근처 산타가 모두 멈춰요. 움직이는 산타가 진짜예요.' : `${k('Q')} 호루라기를 불면 근처 산타가 모두 멈춰요. 움직이는 산타가 진짜예요.` },
  jail: { in: '잡혔어요! 눈사람 감옥에서 동료를 기다려요.', free: (a) => `감옥 옆에서 ${a} 꾹 눌러 동료를 꺼내요.`, freeing: '동료를 꺼내는 중…' },
  endKid: { win: ['산타 승리!', '별이 달렸어요. 진짜 산타를 끝내 못 찾았어요.'], caught: (s) => ['꼬마 승리!', `${s}초 만에 진짜 산타를 찾았어요!`], timeout: ['꼬마 승리!', '시간 끝! 산타가 선물을 다 못 돌렸어요.'], out: ['산타 승리!', '눈덩이를 다 썼는데 진짜 산타를 못 맞혔어요.'] },
  fled: ['꼬마 승리!', '진짜 산타가 모두 떠났어요.'],
  reveal: '진짜 산타', mate: '동료', sk: { throw: '눈덩이', throwDesc: '조준점으로 던져요 · 3초마다', whistle: '호루라기', whistleDesc: '10m 안 산타가 모두 멈춰요', refill: '다 썼어요 · 탈락', stun: (s) => `봇을 맞혀 멍 ${s}초` }, count: { santa: (n, c) => `진짜 산타 ${n}명${c ? ` (${c}명 갇힘)` : ''}`, kid: (n) => `꼬마 ${n}명` }, lockOn: (k) => `드래그로 둘러보기 · ${k('Tab')} 마우스 잠그기`, lockOff: (k) => `${k('Tab')} 마우스 풀기`,
};

const en: Words = {
  title: 'Too Many Santas: Find the Real Santa',
  mission: { list: 'Check the Nice List', wrap: 'Wrap a Gift', stocking: 'Fill a Stocking', chimney: 'Check the Chimney', sleigh: 'Fix the Sleigh', reindeer: 'Tend the Reindeer', tree: 'Trim the Tree' },
  loud: ['quiet', 'medium', 'loud'],
  hud: (m, s, g) => `Time left ${m}:${s}\nGift meter ${g}/100`,
  btn: { jump: 'Jump', act: 'Do it', again: 'Again' },
  dance: { btn: 'Dance', bar: 'Dance urge', hint: (t, k) => t ? '<b>Dance</b> when no kid is looking' : `${k('G')} dance when no kid is looking`, forced: "Can't hold it! You burst into a dance", tip: 'When the <b>dance gauge</b> fills you dance on the spot. Sneak a dance when no kid is looking to empty it.' },
  whistleSay: 'Freeze!', missed: 'Missed!', found: 'Got you!', wasBot: 'Oops, just a bot…',
  alert: { last: 'Last kid!', lastMe: '+1 snowball. You are the last one', lastOther: 'One kid left' },
  doing: (n, l) => `<b>${n}</b>… sound: ${l}`,
  star: 'Hanging the star… hold on!',
  tasks: 'To do', starTask: 'Hang the star on the town tree',
  meterFull: (a) => `Gift meter full! Press ${a} at the <b>town tree</b> to hang the star.`,
  near: (a, n) => `Press ${a}: <b>${n}</b>`,
  meta: (l, p) => `sound: ${l} · +${p}`,
  act: (t, k) => t ? 'the <b class="tk">Do it</b> button' : k('E'),
  tip: {
    freeze: 'Freeze! Stay still until the double whistle.',
    goal: 'You are the <b>real Santa</b>! Blend in with the bot Santas and do gift jobs. If a kid spots you, it’s over.',
    move: (t, k) => t ? 'Drag the left side of the screen to walk. Drag the right side to look around.' : `Walk with ${k('W')}${k('A')}${k('S')}${k('D')}. Drag the mouse to look around. ${k('Tab')} locks the mouse.`,
    find: 'The glowing <b>yellow rings</b> on the ground are gift jobs. Stroll over like the other Santas.',
    loud: 'Every job makes a sound. <b>Loud</b> ones carry far, so do them where lots of bot Santas are.',
    kid: 'A <b>kid</b> is close! Kids hear mission sounds and running. <b>Just walk</b> until they pass.',
    run: (t, k) => (t ? 'Push the stick all the way to run.' : `Hold ${k('Shift')} to run.`) + ' It’s fast, but <b>bots never run</b>, so you stand out.',
    jump: (t, k) => (t ? 'Tap <b class="tk">Jump</b>' : `Press ${k('Space')}`) + ' to jump up onto roofs for the chimney jobs.',
  },
  end: { win: ['Santa Wins!', 'The star is up. Nobody spotted the real Santa.'], caught: (s) => ['Kids Win!', `The real Santa was spotted after ${s} s.`], timeout: ['Kids Win!', "Time's up. Not every present went out."], out: ['Santa Wins!', 'The kids ran out of snowballs.'] },
  click: 'Click',
  close: 'Close',
  set: { title: 'Settings', lang: 'Language', music: 'Music', sfx: 'Sound effects', done: 'Done', open: 'Open settings', sens: 'Mouse sensitivity', keys: 'Controls', quit: 'Leave to the lobby' },
  keys: { title: 'Controls',
    pc: [['W A S D', 'Walk'], ['Shift', 'Run'], ['Space', 'Jump'], ['Mouse', 'Look around (drag, or lock it with Tab)'], ['Tab', 'Lock / free the mouse'], ['Enter', 'Chat'], ['F', 'Wave in the lobby'],
      ['E', 'Santa: do the nearby present job'], ['G', 'Santa: sneak a dance (empties the dance gauge)'], ['Click / F', 'Kid: throw a snowball at the crosshair'], ['Q', 'Kid: whistle (everyone freezes)'], ['R', 'Play again after a round'], ['Esc', 'Close a window']],
    touch: [['Drag left', 'Walk (push all the way to run)'], ['Drag right', 'Look around'], ['Jump', 'Jump'], ['Wave', 'Say hi in the lobby'], ['Big button', 'Santa: present job / Kid: snowball'], ['Dance', 'Santa: sneak a dance'], ['Whistle', 'Kid: everyone freezes'], ['Chat', 'Open the chat']] },
  menu: { play: 'Start', playSub: 'Walk around town while others join', friend: 'Play with Friends', friendSub: 'Share a room code with friends', make: 'Make a Room', join: 'Join', codeHint: '4-letter code', back: 'Back', noRoom: 'No room with that code.', offline: "Can't connect right now. Try again soon." },
  lobby: { title: 'Finding players', count: (n) => `${n} here`, sec: (s) => `${s}s`, leave: 'Leave', now: 'Start now', alone: "If nobody comes, you'll play alone", friendTitle: 'Friends room', code: (c) => `Code ${c}`, tell: 'Tell your friends the code', waitHost: 'Starts when the host is ready', start: 'Start' },
  chat: { ph: 'Say something', btn: 'Chat', send: 'Send', out: 'out' },
  boot: { santas: 'Stitching santas', kids: 'Waking the kids', light: 'Lighting the town', gifts: 'Wrapping presents', pics: 'Almost there', ready: 'Ready!',
    tips: ['Among all the santas, the <b>real ones</b> are played by people. Walk slowly like a bot to stay hidden.', 'When a kid blows the <b>whistle</b>, everyone must freeze. Moving crunches the snow.', 'Finish the present jobs and <b>hang the star</b> on the tree to win as a santa!', 'Kids can throw a snowball <b>every 3 s</b>. Hitting a bot leaves you dazed for 5 s.', 'The gear has the <b>controls</b> and mouse sensitivity.'] },
  hub: { start: 'Play', friend: 'With friends', solo: 'Solo', rank: 'Ranking', wave: 'Wave', follow: 'Follow the maker', here: (n) => `${n} in the lobby`, name: 'My name', defName: 'Santa', rename: 'Change name',
    rankTitle: "This week's ranking", rankSub: 'Rounds won, as a santa or a kid', rankEmpty: 'Nobody yet. Go get the first win!', rankOff: 'Cannot reach the server', wins: (n) => `${n} ${n === 1 ? 'win' : 'wins'}`, close: 'Close', lobby: 'Lobby' },
  role: { santa: ["You're the real Santa!", 'Hide among the bot Santas and do the present jobs. Don\'t let the kids find you.'], santaTeam: (n) => `${n} real Santas. A mark shows over your teammates.`, kid: ["You're a kid!", 'The real Santa is hiding among the Santas. Listen, find them and throw a snowball.'] },
  kid: { throw: 'Throw', whistle: 'Whistle', balls: 'Snowballs', ready: 'Whistle ready', wait: (s) => `Whistle ${s}s`, pile: '<b>You\'re out!</b> Fly around and watch. Gold marks the real Santa. Space up, C down', stunned: 'That was a bot! Dazed for a bit',
    tipGoal: 'Find the Santa making the odd sounds. Hit the real one to win.',
    tipThrow: (t, k) => t ? 'Put the <b>crosshair</b> in the middle on a Santa and <b>Throw</b>. Santas keep moving while it flies, so aim a little ahead.' : `Put the <b>crosshair</b> in the middle on a Santa, then ${k('Click')} or ${k('F')}. Santas keep moving while it flies, so aim a little ahead.`,
    tipWhistle: (t, k) => t ? 'Blow the <b>Whistle</b>: every Santa nearby stops. The one still moving is real.' : `Press ${k('Q')} to whistle: every Santa nearby stops. The one still moving is real.` },
  jail: { in: 'Caught! Wait in the snowman jail for a teammate.', free: (a) => `Hold ${a} by the jail to free your teammates.`, freeing: 'Freeing your teammates…' },
  endKid: { win: ['Santa Wins!', 'The star went up. You never found the real Santa.'], caught: (s) => ['Kids Win!', `You found the real Santa in ${s} s!`], timeout: ['Kids Win!', "Time's up! Santa didn't get the presents out."], out: ['Santa Wins!', 'All snowballs gone, and no real Santa hit.'] },
  fled: ['Kids Win!', 'Every real Santa left.'],
  reveal: 'Real Santa', mate: 'Teammate', sk: { throw: 'Snowball', throwDesc: 'Throws at the crosshair · every 3 s', whistle: 'Whistle', whistleDesc: 'Santas within 10 m freeze', refill: 'All gone · out', stun: (s) => `Hit a bot: dazed ${s}s` }, count: { santa: (n, c) => `${n} real Santa${n === 1 ? '' : 's'}${c ? ` (${c} caught)` : ''}`, kid: (n) => `${n} kid${n === 1 ? '' : 's'}` }, lockOn: (k) => `Drag to look · ${k('Tab')} lock mouse`, lockOff: (k) => `${k('Tab')} free mouse`,
};

const ja: Words = {
  title: 'Too Many Santas: 本物のサンタをさがせ',
  mission: { list: 'よい子リストの確認', wrap: 'プレゼント包み', stocking: '靴下につめる', chimney: 'えんとつ点検', sleigh: 'ソリの整備', reindeer: 'トナカイのお世話', tree: 'ツリーの飾りつけ' },
  loud: ['小', '中', '大'],
  hud: (m, s, g) => `残り時間 ${m}:${s}\nプレゼントゲージ ${g}/100`,
  btn: { jump: 'ジャンプ', act: 'お仕事', again: 'もう一度' },
  dance: { btn: 'ダンス', bar: 'ダンスがまん', hint: (t, k) => t ? '子どもが見ていない時に<b>ダンス</b>' : `子どもが見ていない時に ${k('G')} ダンス`, forced: 'がまんできない！踊りだした', tip: '<b>ダンスゲージ</b>が満タンになると勝手に踊りだす。子どもが見ていない時にこっそり踊って減らそう。' },
  whistleSay: 'こおり！', missed: 'はずれた！', found: 'みつけた！', wasBot: 'あっ、ボットだった…',
  alert: { last: '最後の子ども！', lastMe: '雪玉+1。きみが最後の一人', lastOther: '子どもは残り一人' },
  doing: (n, l) => `<b>${n}</b>中… 音：${l}`,
  star: '星をかざっています… がんばって！',
  tasks: 'やること', starTask: '広場のツリーに星をかざる',
  meterFull: (a) => `ゲージ満タン！<b>広場のツリー</b>で${a}押して星をかざろう。`,
  near: (a, n) => `${a}押して<b>${n}</b>`,
  meta: (l, p) => `音：${l} · +${p}`,
  act: (t, k) => t ? '<b class="tk">お仕事</b>ボタンを' : `${k('E')}を`,
  tip: {
    freeze: 'こおり！ピピッと鳴るまで動かないで。',
    goal: 'あなたは<b>本物のサンタ</b>！ボットのサンタにまぎれてプレゼントのお仕事をしよう。子どもに見つかったらおしまい。',
    move: (t, k) => t ? '画面の左側をドラッグして歩こう。右側をドラッグすると見回せるよ。' : `${k('W')}${k('A')}${k('S')}${k('D')}で歩こう。マウスをドラッグして見回そう。${k('Tab')}でマウスを固定できるよ。`,
    find: '地面に光る<b>黄色い輪</b>がお仕事の場所。ほかのサンタのようにゆっくり行ってみよう。',
    loud: 'お仕事には音がするよ。<b>大きな音</b>は遠くまで聞こえるので、ボットのサンタが多い場所でやろう。',
    kid: '<b>子ども</b>が近くにいるよ！任務の音や走る音は聞こえちゃう。通り過ぎるまで走らずに<b>歩くだけ</b>にしよう。',
    run: (t, k) => (t ? 'スティックを端まで倒すと走れるよ。' : `${k('Shift')}を押すと走れるよ。`) + '速いけど、<b>ボットは走らない</b>ので目立つよ。',
    jump: (t, k) => (t ? '<b class="tk">ジャンプ</b>ボタンで' : `${k('Space')}で`) + 'ジャンプして、屋根の上のえんとつのお仕事もできるよ。',
  },
  end: { win: ['サンタの勝ち！', '星をかざったよ。だれも本物のサンタに気づかなかった。'], caught: (s) => ['子どもの勝ち！', `${s}秒で本物のサンタが見つかった。`], timeout: ['子どもの勝ち！', '時間切れ。プレゼントを配りきれなかった。'], out: ['サンタの勝ち！', '子どもたちが雪玉を使い切った。'] },
  click: 'クリック',
  close: '閉じる',
  set: { title: '設定', lang: '言語', music: '音楽', sfx: '効果音', done: 'OK', open: '設定を開く', sens: 'マウス感度', keys: '操作方法', quit: 'ロビーにもどる' },
  keys: { title: '操作方法',
    pc: [['W A S D', '歩く'], ['Shift', '走る'], ['Space', 'ジャンプ'], ['マウス', '見回す（ドラッグ、またはTabで固定）'], ['Tab', 'マウス固定 / 解除'], ['Enter', 'チャット'], ['F', 'ロビーで手をふる'],
      ['E', 'サンタ：近くのプレゼントの仕事'], ['G', 'サンタ：こっそりダンス（ダンスゲージを空に）'], ['クリック / F', '子ども：照準に雪玉を投げる'], ['Q', '子ども：笛（みんなストップ）'], ['R', '終わったらもう一回'], ['Esc', 'ウィンドウを閉じる']],
    touch: [['左をドラッグ', '歩く（いっぱいで走る）'], ['右をドラッグ', '見回す'], ['ジャンプ', 'ジャンプ'], ['手をふる', 'ロビーであいさつ'], ['大きいボタン', 'サンタ：仕事 / 子ども：雪玉'], ['ダンス', 'サンタ：こっそりダンス'], ['笛', '子ども：みんなストップ'], ['チャット', 'チャットを開く']] },
  menu: { play: 'はじめる', playSub: '町を歩きながら仲間を待とう', friend: '友だちと遊ぶ', friendSub: 'ルームコードで友だちと遊ぼう', make: 'ルームを作る', join: '入る', codeHint: '4文字のコード', back: 'もどる', noRoom: 'そのコードのルームが見つかりません。', offline: '今はつながりません。少しあとでもう一度どうぞ。' },
  lobby: { title: '仲間をさがしています', count: (n) => `${n}人`, sec: (s) => `${s}秒`, leave: 'ぬける', now: '今すぐ開始', alone: 'だれも来なければひとりで始まるよ', friendTitle: '友だちルーム', code: (c) => `コード ${c}`, tell: '友だちにコードを教えよう', waitHost: 'ホストが始めたらスタート', start: 'スタート' },
  chat: { ph: 'メッセージを書いてね', btn: 'チャット', send: '送信', out: '脱落' },
  boot: { santas: 'サンタをぬっています', kids: '子どもたちを起こしています', light: '町に明かりをつけています', gifts: 'プレゼントを包んでいます', pics: 'もうすぐです', ready: '準備OK！',
    tips: ['たくさんのサンタのうち<b>本物</b>は人が動かしています。ボットのようにゆっくり歩こう。', '子どもが<b>笛</b>をふいたらみんなストップ。動くと雪の音がするよ。', 'プレゼントの仕事を終えて<b>ツリーに星</b>をかざればサンタの勝ち！', '子どもは<b>3秒ごと</b>に雪玉を投げられる。ボットに当てると5秒ぼーっとするよ。', '歯車の設定で<b>操作方法</b>とマウス感度を見られるよ。'] },
  hub: { start: 'スタート', friend: '友だちと', solo: 'ひとりで', rank: 'ランキング', wave: '手をふる', follow: '作者をフォロー', here: (n) => `ロビーに${n}人`, name: 'なまえ', defName: 'サンタ', rename: 'なまえを変える',
    rankTitle: '今週のランキング', rankSub: 'サンタでも子どもでも勝った回数', rankEmpty: 'まだだれもいません。最初の1勝をめざそう！', rankOff: 'サーバーにつながりません', wins: (n) => `${n}勝`, close: 'とじる', lobby: 'ロビー' },
  role: { santa: ['あなたは本物のサンタ！', 'ボットのサンタにまぎれてお仕事しよう。子どもに見つかっちゃだめ。'], santaTeam: (n) => `本物のサンタは${n}人。仲間の頭の上に印が見えるよ。`, kid: ['あなたは子ども！', 'サンタの中に本物がかくれているよ。音を聞いて見つけ、雪玉を投げよう。'] },
  kid: { throw: '投げる', whistle: '笛', balls: '雪玉', ready: '笛OK', wait: (s) => `笛 ${s}秒`, pile: '<b>脱落！</b>自由視点で見守ろう。金色が本物のサンタ。スペースで上、Cで下', stunned: 'ボットだった！ちょっとぼんやり',
    tipGoal: 'あやしい音を出すサンタをさがそう。本物に当てたら勝ち。',
    tipThrow: (t, k) => t ? '画面の真ん中の<b>照準</b>をサンタに合わせて<b>投げる</b>。飛んでいる間もサンタは動くから、少し先をねらおう。' : `画面の真ん中の<b>照準</b>をサンタに合わせて${k('クリック')}か${k('F')}。飛んでいる間もサンタは動くから、少し先をねらおう。`,
    tipWhistle: (t, k) => t ? '<b>笛</b>を吹くと近くのサンタがみんな止まる。動いたら本物だよ。' : `${k('Q')}で笛を吹くと近くのサンタがみんな止まる。動いたら本物だよ。` },
  jail: { in: 'つかまった！雪だるまの牢屋で仲間を待とう。', free: (a) => `牢屋のそばで${a}長押しして仲間を出そう。`, freeing: '仲間を出しています…' },
  endKid: { win: ['サンタの勝ち！', '星がかざられた。本物のサンタは見つからなかった。'], caught: (s) => ['子どもの勝ち！', `${s}秒で本物のサンタを見つけた！`], timeout: ['子どもの勝ち！', '時間切れ！サンタはプレゼントを配りきれなかった。'], out: ['サンタの勝ち！', '雪玉を使い切って、本物のサンタに当てられなかった。'] },
  fled: ['子どもの勝ち！', '本物のサンタがみんな帰っちゃった。'],
  reveal: '本物のサンタ', mate: '仲間', sk: { throw: '雪玉', throwDesc: '照準に投げる · 3秒ごと', whistle: 'ホイッスル', whistleDesc: '10m以内のサンタが止まる', refill: '使い切った · 脱落', stun: (s) => `ボットに当てた ぼーっ${s}秒` }, count: { santa: (n, c) => `本物のサンタ ${n}人${c ? `（${c}人つかまった）` : ''}`, kid: (n) => `子ども ${n}人` }, lockOn: (k) => `ドラッグで見回す · ${k('Tab')} マウスを固定`, lockOff: (k) => `${k('Tab')} マウスを解除`,
};

export let T: Words = { ko, en, ja }[LANG];
/** switch the language now (kept in this browser): the page then re-labels what it wrote once */
export function setLang(l: Lang) {
  LANG = l; T = { ko, en, ja }[l]; FONT = faces(FACE); FONT_READ = faces(READ);
  try { localStorage.setItem('hunt-lang', l); } catch { /* private mode */ }
  applyLang();
}
/** how loud, in words */
export const loudWord = (l: number) => T.loud[l < 0.3 ? 0 : l < 0.6 ? 1 : 2];
/** set <html lang> and the title so CSS line breaking and the tab match the language */
export function applyLang() {
  document.documentElement.lang = LANG; document.title = T.title; document.documentElement.style.setProperty('--font', FONT); document.documentElement.style.setProperty('--font-read', FONT_READ);
  // fetch the face's pieces now (it is split by unicode range): a canvas that draws before they arrive, or a line shown
  // the moment a round ends, would otherwise come out blank or in the system face
  const words = [T.dance.forced, T.dance.bar, T.dance.btn, T.title, ...T.end.win, ...T.end.timeout, ...T.end.caught(1234567890), T.btn.again, T.whistleSay, T.found, T.missed, T.wasBot, T.tasks, T.starTask, ...Object.values(T.mission), T.menu.play, T.menu.playSub, T.menu.friend, T.menu.friendSub, T.menu.make, T.menu.join, T.menu.codeHint, T.menu.back, T.lobby.title, T.lobby.leave, T.lockOn((x) => x), T.lockOff((x) => x), T.lobby.now, T.lobby.alone, T.lobby.friendTitle, T.lobby.code('ABCDEFGHJKMNPQRSTUVWXYZ'), T.lobby.tell, T.lobby.waitHost, T.lobby.start, T.count.santa(8, 8), T.count.kid(8), ...Object.values(T.sk).filter((v) => typeof v === 'string') as string[], T.sk.stun(5), T.lobby.count(8), T.lobby.sec(20), T.kid.throw, T.kid.whistle, T.reveal, T.mate, '0123456789'].join('');
  document.fonts?.load(`700 20px ${FACE[LANG]}`, words).catch(() => {});
  document.fonts?.load(`16px ${READ[LANG]}`, words).catch(() => {});
}
