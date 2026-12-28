// 그림과 조작감 설정. 그림을 바꾸거나 속도, 난이도를 조절할 때는 이 파일만 고치면 된다.
globalThis.Ovo = globalThis.Ovo || {};

Ovo.config = {
  // 그림 파일은 프레임을 가로로 한 줄로 이어 붙인 PNG(투명 배경)이고, 모두 오른쪽을 본다.
  //   frames : 프레임 수 (한 칸의 폭 = 그림 폭 ÷ frames)
  //   fps    : 초당 프레임 수 (반복 동작만)
  //   origin : 한 칸 안에서 땅을 딛는 점 [x, y]
  //   phases : 동작의 단계마다 보여 줄 프레임 번호 (0부터). 장수가 다른 그림으로 바꾸면 여기만 맞춘다.
  sprites: {
    idle: { src: "assets/hero_idle.png", frames: 4, fps: 5, origin: [40, 49] },
    run: { src: "assets/hero_run.png", frames: 8, fps: 14, origin: [40, 49] },
    slash: {
      src: "assets/hero_slash.png", frames: 9, origin: [40, 49],
      phases: { windup: [0, 1, 2], dash: [3, 4], cut: [5, 6], sheath: [7, 8] },
    },
    chain: {
      src: "assets/hero_chain.png", frames: 8, origin: [40, 49],
      phases: { ready: [0, 1], hop: [2, 3, 4], land: [5], sheath: [6, 7] },
    },
    hurt: { src: "assets/hero_hurt.png", frames: 2, origin: [40, 49], phases: { hurt: [0], dead: [1] } },
    ure: { src: "assets/ure.png", frames: 2, fps: 2, origin: [40, 49] },

    straw: { src: "assets/foe_straw.png", frames: 1, origin: [24, 45], phases: { idle: [0] } },
    walker: {
      src: "assets/foe_walker.png", frames: 8, fps: 9, origin: [26, 49],
      phases: { idle: [0], walk: [0, 1, 2, 3], windup: [4, 5], attack: [6], recover: [7] },
    },
    archer: { src: "assets/foe_archer.png", frames: 4, fps: 6, origin: [26, 49], phases: { idle: [0], windup: [1, 2], attack: [3], recover: [0] } },
    heavy: {
      src: "assets/foe_heavy.png", frames: 5, fps: 5, origin: [40, 69],
      phases: { idle: [0], walk: [1, 0, 2, 0], windup: [3], attack: [4], recover: [4] },
    },
    lantern: { src: "assets/foe_lantern.png", frames: 2, fps: 3, origin: [14, 18], phases: { idle: [0, 1] } },
    boss: {
      src: "assets/foe_boss.png", frames: 6, fps: 2, origin: [60, 104],
      phases: { idle: [0, 1], raise: [2], slam: [3], cast: [4], stun: [5] },
    },
    props: { src: "assets/props.png", frames: 2, origin: [20, 57] },   // 0 금줄 말뚝 / 1 벼락나무
  },

  // 길이는 도트 칸, 시간은 초
  hero: { hp: 5, runSpeed: 135, accel: 1100, friction: 1500, safe: 1.2 },   // safe: 맞은 뒤 무적 시간
  buffer: 0.22,        // 조금 일찍 누른 입력을 기억해 두는 시간
  slash: {
    distance: 150,
    time: { windup: 0.24, dash: 0.085, cut: 0.17, sheath: 0.34 },
    clickAt: 0.5,      // 납도 단계의 어느 지점에서 "찰칵" 하고 벤 것이 갈라지는가 (0~1)
    freeze: 0.1,       // 갈라지는 순간 화면이 멈추는 시간
    grace: 18,         // 틈 건너편에 이만큼 모자라게 떨어지면 건넌 것으로 친다
  },
  chain: {
    cost: 3,           // 필요한 번개 칸 수. 돌진 베기로 하나 벨 때마다 한 칸 찬다
    reach: 150,        // 다음 상대를 찾는 거리
    hops: 7,           // 최대로 옮겨 다니는 횟수
    time: { ready: 0.28, hop: 0.07, pause: 0.04, land: 0.1, sheath: 0.4 },
    landing: 110,      // 마지막 상대에서 이만큼 안에 땅이 있으면 내려선다
    popGap: 0.055,     // 하나씩 차례로 갈라지는 간격
  },

  foes: {
    straw: { hp: 1 },
    walker: { hp: 1, speed: 36, sight: 190, reach: 25, hit: 31, windup: 0.55, attack: 0.14, recover: 0.7 },
    archer: { hp: 1, sight: 240, windup: 0.95, attack: 0.12, recover: 1.4, arrow: 210 },
    heavy: { hp: 3, speed: 22, sight: 190, reach: 34, hit: 44, windup: 0.8, attack: 0.16, recover: 1.2 },
    lantern: { hp: 1, y: -18, respawn: 2.6 },
    boss: { hp: 44, speed: 26, rest: 0.55, raise: 0.7, slam: 0.45, cast: 0.9, stun: 1.6, stunAt: 5, wave: 165, bolt: 0.8 },
  },
};
