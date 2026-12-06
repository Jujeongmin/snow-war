// What Tinsel says on the radio (English, with the Korean subtitle). The id names the voice file (vo/<id>.mp3).
export interface Line { id: string; en: string; ko: string; dur: number }
const L = (id: string, en: string, ko: string, dur = 0): Line => ({ id, en, ko, dur: dur || Math.max(1.6, en.split(' ').length * 0.36 + 0.6) });

export const LINES = {
  intro: L('m1_intro', "Big Red, Tinsel. You're on the roof of house one. Mina, seven. One present, one stocking. Nobody wakes up.", '빅 레드, 틴슬이다. 첫 번째 집 지붕이야. 미나, 일곱 살. 선물 하나, 양말 하나. 아무도 깨우면 안 돼.'),
  down: L('m1_down', "Chimney's clear. Fire's down to coals. Go.", '굴뚝 확인. 불은 거의 꺼졌어. 내려가.'),
  inside: L('m1_inside', "You're in. The tree's on your left. Stay low, stay out of the light.", '들어왔어. 트리는 왼쪽. 낮게, 불빛은 피해.'),
  dog: L('m1_dog', 'Watch the dog. Biscuit hears everything, and he sees better than he lets on.', '개 조심해. 비스킷은 귀가 밝고, 보기보다 눈도 좋아.'),
  heard: L('m1_heard', 'He heard that. Freeze.', '들었어. 멈춰.'),
  snow: L('m1_snow', 'Toss a snowball the other way. Give him something to chase.', '반대쪽으로 눈덩이 던져. 쫓아갈 거리를 줘.'),
  gift: L('m1_gift', "Present's down. Now the stocking. Upstairs, the door on your left at the top.", '선물 완료. 이제 양말. 위층 계단 끝에서 왼쪽 문이야.'),
  creak: L('m1_creak', 'Loose boards. Keep to the edges.', '바닥이 삐걱거려. 가장자리로 붙어.'),
  squeak: L('m1_squeak', 'What was that? Watch your feet.', '방금 뭐였어? 발밑 조심해.'),
  stir: L('m1_stir', "Easy... she's stirring.", '천천히... 뒤척이고 있어.'),
  awake: L('m1_awake', "She's up. Don't move. Stay out of her eyeline.", '깼어. 움직이지 마. 시선 밖에 있어.'),
  asleep: L('m1_asleep', "She's back under. Breathe.", '다시 잠들었어. 숨 쉬어.'),
  stocking: L('m1_stocking', 'Perfect. Now back to the chimney.', '완벽해. 이제 굴뚝으로 돌아와.'),
  cookies: L('m1_cookies', 'Really? ...Fine. Quietly.', '진심이야? ...알았어. 조용히.'),
  caught: L('m1_caught', 'Abort, abort!', '철수, 철수!', 1.4),
  retry: L('m1_retry', 'Again. From the chimney.', '다시. 굴뚝부터.'),
  done: L('m1_done', 'Clean job, Big Red. One house down. Four hundred million to go.', '깔끔했어, 빅 레드. 한 집 끝. 4억 집 남았다.'),
  // the first night teaches the job one step at a time
  tLook: L('m1_t_look', "You're in. Don't move yet. Look around first.", '들어왔어. 아직 움직이지 마. 먼저 주위를 둘러봐.'),
  tCrouch: L('m1_t_crouch', "That lump by the sofa is Biscuit. Get low. Low is quiet.", '소파 옆에 웅크린 게 비스킷이야. 몸 낮춰. 낮을수록 조용해.'),
  tMove: L('m1_t_move', 'Good. The tree is on your left. Nice and slow.', '좋아. 트리는 왼쪽이야. 천천히 가.'),
  tMap: L('m1_t_map', "If you lose your way, the floor plan's on your laptop. Keep it short, the screen glows.", '길 헷갈리면 노트북에 도면 있어. 화면이 빛나니까 짧게 봐.'),
  tRun: L('m1_t_run', "Nobody's watching. You can hurry, but running is loud.", '보는 눈 없으면 서둘러도 돼. 대신 뛰면 시끄러워.'),
  laptop: L('m1_laptop', "Floor plan's on your laptop. Mind the glow.", '도면은 노트북에 있어. 화면 불빛 조심하고.'),
};
export type LineId = keyof typeof LINES;
